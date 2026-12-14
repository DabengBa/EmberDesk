import path from 'node:path';
import fs from 'node:fs';
import { finished } from 'node:stream/promises';

import mime from 'mime-types';
import express from 'express';
import sanitize from 'sanitize-filename';

import { clientRelativePath, isValidUrl } from '../util.ts';
import { getImportDomainAllowlist } from './content-manager.ts';
import { downloadExternalAsset, validateExternalAssetUrl } from './external-content-import-service.ts';
import {
    getCanonicalManagedMediaReadState,
    listCanonicalAssetPayload,
} from './canonical-managed-media-read-service.ts';
import {
    deleteCanonicalManagedMediaReference,
    writeCanonicalManagedMedia,
} from './canonical-managed-media-write-service.ts';
import { ensureFoldersExist, getFiles } from './assets-folders.ts';
import { VALID_CATEGORIES, validateAssetFileName } from './assets-validation.ts';
import { ensureCanonicalSliceBackend } from '../canonical-backend.ts';

export { VALID_CATEGORIES, validateAssetFileName };

export const router = express.Router();

function getRequestHandle(request: import('express').Request) {
    return request.user?.profile?.handle ?? (request.user as typeof request.user & { handle?: string })?.handle ?? 'default-user';
}


/**
 * HTTP POST handler function to retrieve name of all files of a given folder path.
 *
 * @param {Object} request - HTTP Request object. Require folder path in query
 * @param {Object} response - HTTP Response object will contain a list of file path.
 *
 * @returns {void}
 */
router.post('/get', async (request, response) => {
    const folderPath = path.join(request.user.directories.assets);
    let output = {} as Record<string, string[] | { model: string[]; animation: string[] }> & { live2d: string[]; vrm: { model: string[]; animation: string[] } };

    try {
        await ensureCanonicalSliceBackend('managed_media', request.user.directories, getRequestHandle(request));
        const canonicalReadState = getCanonicalManagedMediaReadState({
            handle: getRequestHandle(request),
            directories: request.user.directories,
        });
        if (canonicalReadState.ok) {
            return response.send(listCanonicalAssetPayload(canonicalReadState.db));
        }

        if (fs.existsSync(folderPath) && fs.statSync(folderPath).isDirectory()) {
            ensureFoldersExist(request.user.directories);

            const folders = fs.readdirSync(folderPath, { withFileTypes: true })
                .filter(file => file.isDirectory());

            for (const { name: folder } of folders) {
                if (folder == 'temp')
                    continue;

                // Live2d assets
                if (folder == 'live2d') {
                    output[folder] = [];
                    const live2d_folder = path.normalize(path.join(folderPath, folder));
                    const files = getFiles(live2d_folder);
                    //console.debug("FILE FOUND:",files)
                    for (let file of files) {
                        if (file.includes('model') && file.endsWith('.json')) {
                            //console.debug("Asset live2d model found:",file)
                            output[folder].push(clientRelativePath(request.user.directories.root, file));
                        }
                    }
                    continue;
                }

                // VRM assets
                if (folder == 'vrm') {
                    output[folder] = { 'model': [], 'animation': [] };
                    const vrm_model_folder = path.normalize(path.join(folderPath, 'vrm', 'model'));
                    let files = getFiles(vrm_model_folder);
                    //console.debug("FILE FOUND:",files)
                    for (let file of files) {
                        if (!file.endsWith('.placeholder')) {
                            //console.debug("Asset VRM model found:",file)
                            output.vrm.model.push(clientRelativePath(request.user.directories.root, file));
                        }
                    }

                    const vrm_animation_folder = path.normalize(path.join(folderPath, 'vrm', 'animation'));
                    files = getFiles(vrm_animation_folder);
                    //console.debug("FILE FOUND:",files)
                    for (let file of files) {
                        if (!file.endsWith('.placeholder')) {
                            //console.debug("Asset VRM animation found:",file)
                            output.vrm.animation.push(clientRelativePath(request.user.directories.root, file));
                        }
                    }
                    continue;
                }

                // Other assets (bgm/ambient/blip)
                const files = fs.readdirSync(path.join(folderPath, folder))
                    .filter(filename => {
                        return filename != '.placeholder';
                    });
                output[folder] = [];
                for (const file of files) {
                    (output[folder] as string[]).push(`assets/${folder}/${file}`);
                }
            }
        }
    } catch (err) {
        console.error(err);
        return response.status(500).send({ error: 'Failed to fetch managed assets' });
    }
    return response.send(output);
});

/**
 * HTTP POST handler function to download the requested asset.
 *
 * @param {Object} request - HTTP Request object, expects a url, a category and a filename.
 * @param {Object} response - HTTP Response only gives status.
 *
 * @returns {void}
 */
router.post('/download', async (request, response) => {
    try {
        if (!isValidUrl(request.body.url)) {
            console.warn('Asset download failed: Must be a valid URL');
            return response.sendStatus(400);
        }

        const url = String(request.body.url);
        const inputCategory = request.body.category;

        const assetValidation = validateExternalAssetUrl({
            url,
            allowlist: getImportDomainAllowlist(),
        });

        if (!assetValidation.ok) {
            if (assetValidation.failure?.kind === 'unsupported_host') {
                console.error(`Received an import for "${assetValidation.failure.host}", but site is not whitelisted. This domain must be added to the config key "whitelistImportDomains" to allow import from this source.`);
                return response.sendStatus(404);
            }
            throw new Error(`Unexpected response ${assetValidation.failure?.kind ?? 'external asset validation failed'}`);
        }

        let category = null;
        for (let i of VALID_CATEGORIES)
            if (i == inputCategory)
                category = i;

        if (category === null) {
            console.error('Bad request: unsupported asset category.');
            return response.sendStatus(400);
        }

        ensureFoldersExist(request.user.directories);
        const validation = validateAssetFileName(request.body.filename);
        if (validation.error)
            return response.status(400).send(validation.message);

        const temp_path = path.join(request.user.directories.assets, 'temp', request.body.filename);

        const assetDownload = await downloadExternalAsset({
            url,
            allowlist: getImportDomainAllowlist(),
        });

        if (!assetDownload.ok) {
            if (assetDownload.failure?.kind === 'unsupported_host') {
                console.error(`Received an import for "${assetDownload.failure.host}", but site is not whitelisted. This domain must be added to the config key "whitelistImportDomains" to allow import from this source.`);
                return response.sendStatus(404);
            }
            throw new Error(`Unexpected response ${(assetDownload.failure as { statusText?: string } | undefined)?.statusText ?? assetDownload.failure?.kind ?? 'external asset download failed'}`);
        }
        const res = assetDownload.response;
        const destination = path.resolve(temp_path);
        // Delete if previous download failed
        if (fs.existsSync(temp_path)) {
            await fs.promises.unlink(temp_path);
        }
        const fileStream = fs.createWriteStream(destination, { flags: 'wx' });
        await finished((res.body as import('node:stream').Readable).pipe(fileStream));

        if (category === 'character') {
            const fileContent = fs.readFileSync(temp_path);
            const contentType = mime.lookup(temp_path) || 'application/octet-stream';
            response.setHeader('Content-Type', contentType);
            response.send(fileContent);
            fs.unlinkSync(temp_path);
            return;
        }

        // Move into asset place
        const compatibilityPath = path.posix.join('assets', category, request.body.filename);
        await ensureCanonicalSliceBackend('managed_media', request.user.directories, getRequestHandle(request));
        const canonicalResult = await writeCanonicalManagedMedia({
            handle: getRequestHandle(request),
            directories: request.user.directories,
            compatibilityPath,
            ownerType: 'asset',
            ownerId: compatibilityPath,
            role: 'asset',
            displayName: request.body.filename,
            contents: temp_path,
        }) as Awaited<ReturnType<typeof writeCanonicalManagedMedia>> & { authorityCommitted?: boolean };
        if (canonicalResult.authorityCommitted && !canonicalResult.ok) {
            fs.unlinkSync(temp_path);
            return response.status(500).send({ error: 'Asset download committed but compatibility projection failed' });
        }
        if (!canonicalResult.authorityCommitted) {
            fs.unlinkSync(temp_path);
            return response.status(503).send({
                error: 'canonical_storage_unavailable',
                reason: canonicalResult.reason ?? 'canonical_storage_unavailable',
            });
        }
        fs.unlinkSync(temp_path);
        response.sendStatus(200);
    } catch (error) {
        console.error(error);
        response.sendStatus(500);
    }
});

/**
 * HTTP POST handler function to delete the requested asset.
 *
 * @param {Object} request - HTTP Request object, expects a category and a filename
 * @param {Object} response - HTTP Response only gives stats.
 *
 * @returns {void}
 */
router.post('/delete', async (request, response) => {
    const inputCategory = request.body.category;

    let category = null;
    for (let i of VALID_CATEGORIES)
        if (i == inputCategory)
            category = i;

    if (category === null) {
        console.error('Bad request: unsupported asset category.');
        return response.sendStatus(400);
    }

    const validation = validateAssetFileName(request.body.filename);
    if (validation.error)
        return response.status(400).send(validation.message);

    const file_path = path.join(request.user.directories.assets, category, request.body.filename);

    try {
        // Under projection 'off' the compatibility file may not exist while the
        // canonical reference does — let the canonical delete decide.
        const fileExists = fs.existsSync(file_path);
        const compatibilityPath = path.posix.join('assets', category, request.body.filename);
        await ensureCanonicalSliceBackend('managed_media', request.user.directories, getRequestHandle(request));
        const canonicalResult = await deleteCanonicalManagedMediaReference({
            handle: getRequestHandle(request),
            directories: request.user.directories,
            compatibilityPath,
        }) as Awaited<ReturnType<typeof deleteCanonicalManagedMediaReference>> & { authorityCommitted?: boolean };
        if (canonicalResult.authorityCommitted) {
            if (!canonicalResult.ok) {
                return response.status(500).send({ error: 'Asset deletion committed but compatibility projection failed' });
            }
            return response.sendStatus(200);
        }
        if (!fileExists) {
            console.error('Asset not found.');
            return response.sendStatus(400);
        }

        return response.status(503).send({
            error: 'canonical_storage_unavailable',
            reason: canonicalResult.reason ?? 'canonical_storage_unavailable',
        });
    } catch (error) {
        console.error(error);
        return response.sendStatus(500);
    }
});

///////////////////////////////
/**
 * HTTP POST handler function to retrieve a character background music list.
 *
 * @param {Object} request - HTTP Request object, expects a character name in the query.
 * @param {Object} response - HTTP Response object will contain a list of audio file path.
 *
 * @returns {void}
 */
router.post('/character', async (request, response) => {
    if (request.query.name === undefined) return response.sendStatus(400);

    // For backwards compatibility, don't reject invalid character names, just sanitize them
    const name = sanitize(request.query.name.toString());
    const inputCategory = request.query.category;

    let category = null;
    for (let i of VALID_CATEGORIES)
        if (i == inputCategory)
            category = i;

    if (category === null) {
        console.error('Bad request: unsupported asset category.');
        return response.sendStatus(400);
    }

    const folderPath = path.join(request.user.directories.characters, name, category);

    let output = [];
    try {
        if (fs.existsSync(folderPath) && fs.statSync(folderPath).isDirectory()) {
            // Live2d assets
            if (category == 'live2d') {
                const folders = fs.readdirSync(folderPath, { withFileTypes: true });
                for (const folderInfo of folders) {
                    if (!folderInfo.isDirectory()) continue;

                    const modelFolder = folderInfo.name;
                    const live2dModelPath = path.join(folderPath, modelFolder);
                    for (let file of fs.readdirSync(live2dModelPath)) {
                        //console.debug("Character live2d model found:", file)
                        if (file.includes('model') && file.endsWith('.json'))
                            output.push(path.join('characters', name, category, modelFolder, file));
                    }
                }
                return response.send(output);
            }

            // Other assets
            const files = fs.readdirSync(folderPath)
                .filter(filename => {
                    return filename != '.placeholder';
                });

            for (let i of files)
                output.push(`/characters/${name}/${category}/${i}`);
        }
        return response.send(output);
    } catch (err) {
        console.error(err);
        return response.sendStatus(500);
    }
});
