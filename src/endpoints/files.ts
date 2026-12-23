import { record } from '../runtime-log.ts';
import path from 'node:path';
import fs from 'node:fs';

import express from 'express';
import sanitize from '../util-filename.ts';

import { validateAssetFileName } from './assets.ts';
import { clientRelativePath } from '../util.ts';
import {
    deleteCanonicalManagedMediaReference,
    writeCanonicalManagedMedia,
} from './canonical-managed-media-write-service.ts';
import { getCanonicalManagedMediaReadState } from './canonical-managed-media-read-service.ts';
import { getCanonicalManagedMediaReference } from './canonical-managed-media-store.ts';
import { ensureCanonicalSliceBackend } from '../canonical-backend.ts';

export const router = express.Router();

function getRequestHandle(request: import('express').Request) {
    return request.user?.profile?.handle ?? (request.user as typeof request.user & { handle?: string })?.handle ?? 'default-user';
}


router.post('/sanitize-filename', async (request, response) => {
    try {
        const fileName = String(request.body.fileName);
        if (!fileName) {
            return response.status(400).send('No fileName specified');
        }

        const sanitizedFilename = sanitize(fileName);
        return response.send({ fileName: sanitizedFilename });
    } catch (error) {
        console.error(error);
        return response.sendStatus(500);
    }
});

router.post('/upload', async (request, response) => {
    try {
        if (!request.body.name) {
            return response.status(400).send('No upload name specified');
        }

        if (!request.body.data) {
            return response.status(400).send('No upload data specified');
        }

        // Validate filename
        const validation = validateAssetFileName(request.body.name);
        if (validation.error)
            return response.status(400).send(validation.message);

        const pathToUpload = path.join(request.user.directories.files, request.body.name);
        const url = clientRelativePath(request.user.directories.root, pathToUpload);
        await ensureCanonicalSliceBackend('managed_media', request.user.directories, getRequestHandle(request));
        const canonicalResult = await writeCanonicalManagedMedia({
            handle: getRequestHandle(request),
            directories: request.user.directories,
            compatibilityPath: path.relative(request.user.directories.root, pathToUpload).split(path.sep).join(path.posix.sep),
            ownerType: 'attachment',
            ownerId: url,
            role: 'attachment',
            displayName: request.body.name,
            contents: Buffer.from(request.body.data, 'base64'),
        }) as Awaited<ReturnType<typeof writeCanonicalManagedMedia>> & { authorityCommitted?: boolean };
        if (canonicalResult.authorityCommitted && !canonicalResult.ok) {
            return response.status(500).send('File upload committed but compatibility projection failed');
        }
        if (!canonicalResult.authorityCommitted) {
            return response.status(503).send({
                error: 'canonical_storage_unavailable',
                reason: canonicalResult.reason ?? 'canonical_storage_unavailable',
            });
        }
        record('files', `Uploaded file: ${url} from ${request.user.profile.handle}`);
        return response.send({ path: url });
    } catch (error) {
        console.error(error);
        return response.sendStatus(500);
    }
});

router.post('/delete', async (request, response) => {
    try {
        if (!request.body.path) {
            return response.status(400).send('No path specified');
        }

        const pathToDelete = path.join(request.user.directories.root, request.body.path);
        if (!pathToDelete.startsWith(request.user.directories.files)) {
            return response.status(400).send('Invalid path');
        }

        // Under projection 'off' the compatibility file may not exist while the
        // canonical reference does — let the canonical delete decide.
        const fileExists = fs.existsSync(pathToDelete);
        const compatibilityPath = clientRelativePath(request.user.directories.root, pathToDelete).split(path.sep).join(path.posix.sep);
        await ensureCanonicalSliceBackend('managed_media', request.user.directories, getRequestHandle(request));
        const canonicalResult = await deleteCanonicalManagedMediaReference({
            handle: getRequestHandle(request),
            directories: request.user.directories,
            compatibilityPath,
        }) as Awaited<ReturnType<typeof deleteCanonicalManagedMediaReference>> & { authorityCommitted?: boolean };
        if (canonicalResult.authorityCommitted) {
            if (!canonicalResult.ok) {
                return response.status(500).send('File deletion committed but compatibility projection failed');
            }
            record('files', `Deleted file: ${request.body.path} from ${request.user.profile.handle}`);
            return response.sendStatus(200);
        }
        if (!fileExists) {
            return response.status(404).send('File not found');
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

router.post('/verify', async (request, response) => {
    try {
        if (!Array.isArray(request.body.urls)) {
            return response.status(400).send('No URLs specified');
        }

        const verified: Record<string, boolean> = {};

        const canonicalReadState = getCanonicalManagedMediaReadState({
            handle: getRequestHandle(request),
            directories: request.user.directories,
        });
        for (const url of request.body.urls) {
            const pathToVerify = path.join(request.user.directories.root, url);
            if (!pathToVerify.startsWith(request.user.directories.files)) {
                console.warn(`File verification: Invalid path: ${pathToVerify}`);
                continue;
            }
            if (fs.existsSync(pathToVerify)) {
                verified[url] = true;
                continue;
            }
            // Under projection 'off' the file may only exist as a canonical blob.
            if (canonicalReadState.ok) {
                const compatibilityPath = clientRelativePath(request.user.directories.root, pathToVerify)
                    .split(path.sep).join(path.posix.sep);
                const reference = getCanonicalManagedMediaReference(canonicalReadState.db, compatibilityPath);
                verified[url] = !!reference && reference.deletedAtMs == null;
            } else {
                verified[url] = false;
            }
        }

        return response.send(verified);
    } catch (error) {
        console.error(error);
        return response.sendStatus(500);
    }
});
