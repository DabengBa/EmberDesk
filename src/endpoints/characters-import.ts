import fs, { promises as fsPromises } from 'node:fs';
import path from 'node:path';

import yaml from 'yaml';
import sanitize from 'sanitize-filename';

import { DEFAULT_AVATAR_PATH } from '../constants.ts';
import { humanizedDateTime, getUniqueName, clientRelativePath, sanitizeSafeCharacterReplacements } from '../util.ts';
import { unsetPrivateFields } from './character-card-helpers.ts';
import { convertToV2, readFromV2 } from './character-card-v2.ts';
import { createCharacterImportCoordinator, type CharacterImportHandler, type CharacterImportResult } from './character-import-service.ts';
import { persistCharXAssets, CharXParser } from '../charx.ts';
import { ByafParser } from '../byaf.ts';
import { getPngName, persistImportedCharacter } from './characters-import-persist.ts';
import { notice } from '../runtime-log.ts';
import { sync as writeFileAtomicSync } from 'write-file-atomic';
import { writeCanonicalChatSafe, writeCanonicalManagedMediaSafe } from './characters-backend.ts';
import { readCharacterData } from './characters-cache.ts';
import type { UserDirectoryList } from '../user-types.ts';

/**
 * Import a character from a YAML file.
 * @param {string} uploadPath Path to the uploaded file
 * @param {{ request: import('express').Request, response: import('express').Response }} context Express request and response objects
 * @param {string|undefined} preservedFileName Preserved file name
 * @returns {Promise<string>} Internal name of the character
 */
export async function importFromYaml(uploadPath: string, context: Parameters<CharacterImportHandler>[1], preservedFileName: string|undefined) {
    const fileText = fs.readFileSync(uploadPath, 'utf8');
    fs.unlinkSync(uploadPath);
    const yamlData = yaml.parse(fileText);
    yamlData.name = sanitize(yamlData.name);
    const fileName = preservedFileName || getPngName(yamlData.name, context.request.user.directories);
    let char = convertToV2({
        'name': yamlData.name,
        'description': yamlData.context ?? '',
        'first_mes': yamlData.greeting ?? '',
        'create_date': new Date().toISOString(),
        'chat': `${yamlData.name} - ${humanizedDateTime()}`,
        'creatorcomment': '',
        'avatar': 'none',
        'mes_example': '',
        'scenario': '',
        'talkativeness': 0.5,
        'creator': '',
        'tags': '',
    }, context.request.user.directories);
    return persistImportedCharacter({
        request: context.request,
        fileName,
        characterData: JSON.stringify(char),
        sourceImage: DEFAULT_AVATAR_PATH,
    });
}

/**
 * Imports a character card from CharX (ZIP) file.
 * @param {string} uploadPath
 * @param {object} params
 * @param {import('express').Request} params.request
 * @param {string|undefined} preservedFileName Preserved file name
 * @returns {Promise<import('./character-import-service.ts').CharacterImportResult>}
 */

/**
 * Imports a character card from CharX (ZIP) file.
 * @param {string} uploadPath
 * @param {object} params
 * @param {import('express').Request} params.request
 * @param {string|undefined} preservedFileName Preserved file name
 * @returns {Promise<import('./character-import-service.ts').CharacterImportResult>}
 */
export async function importFromCharX(uploadPath: string, { request }: Parameters<CharacterImportHandler>[1], preservedFileName: string|undefined) {
    const fileBuffer = fs.readFileSync(uploadPath);
    // Create a properly-sized ArrayBuffer (Node's buffer pool can cause oversized .buffer)
    const data = fileBuffer.buffer.slice(fileBuffer.byteOffset, fileBuffer.byteOffset + fileBuffer.byteLength);
    fs.unlinkSync(uploadPath);

    const parser = new CharXParser(data);
    const { card, avatar, auxiliaryAssets, extractedBuffers, skippedExpressions } = await parser.parse();

    // Apply standard character transformations
    if (card.data?.name) {
        card.data.name = sanitize(card.data.name);
    }
    card.name = sanitize(card.data?.name || card.name);
    let processedCard = readFromV2(card);
    unsetPrivateFields(processedCard);
    processedCard.create_date = new Date().toISOString();

    const fileName = preservedFileName || getPngName(processedCard.name, request.user.directories);
    // Use the actual character name for asset folders, not the unique filename
    // Character-specific backgrounds and miscellaneous CharX assets use this folder.
    const characterFolder = processedCard.name;

    /** @type {import('./character-import-service.ts').CharacterImportResult['auxiliaryMedia']} */
    let auxiliaryMedia: CharacterImportResult['auxiliaryMedia'] = skippedExpressions > 0 ? { imported: 0, skipped: skippedExpressions, failed: 0 } : undefined;
    if (auxiliaryAssets.length > 0) {
        try {
            const summary = await persistCharXAssets(auxiliaryAssets, extractedBuffers, request.user.directories, characterFolder, {
                handle: request.user?.profile?.handle ?? (request.user as typeof request.user & { handle?: string })?.handle ?? null,
            });
            auxiliaryMedia = { imported: summary.backgrounds + summary.misc, skipped: skippedExpressions + summary.skipped, failed: summary.failed };
            if (summary.backgrounds || summary.misc) {
                notice(`CharX: Imported ${summary.backgrounds} background(s), ${summary.misc} misc asset(s) for ${characterFolder}`);
            }
        } catch (error) {
            console.warn(`CharX: Failed to persist auxiliary assets for ${characterFolder}`, error);
            auxiliaryMedia = { unconfirmed: true };
        }
    }

    const result = await persistImportedCharacter({
        request,
        fileName,
        characterData: JSON.stringify(processedCard),
        sourceImage: avatar,
    });
    return result.ok && auxiliaryMedia ? { ...result, auxiliaryMedia } : result;
}

type ByafData = Awaited<ReturnType<ByafParser['parse']>>;

export async function importByafBackgrounds(request: Parameters<CharacterImportHandler>[1]['request'], fileName: string, images: ByafData['chatBackgrounds']) {
    const failed: NonNullable<CharacterImportResult['backgrounds']>['failed'] = [];
    for (const bg of images) {
        if (!Buffer.isBuffer(bg.data)) continue;
        const sourcePath = bg.paths?.[0] ?? '';
        const name = path.posix.basename(sourcePath) || bg.name;
        try {
            const extension = path.extname(sourcePath) || '.png';
            const baseName = `${path.basename(fileName)}_bg`;
            const filePath = path.join(request.user.directories.userImages, fileName);
            if (!fs.existsSync(filePath)) fs.mkdirSync(filePath, { recursive: true });
            const file = getUniqueName(baseName, (name) => fs.existsSync(path.join(filePath, `${name}${extension}`)));
            const newFile = `${file}${extension}`;
            const newFilePath = path.join(filePath, newFile);
            // user/images/* is a managed-media domain: commit through the
            // canonical service so the asset stays listable under 'off'.
            const canonicalResult = await writeCanonicalManagedMediaSafe(
                request,
                `user/images/${fileName}/${newFile}`,
                bg.data,
                { displayName: newFile },
            );
            if (canonicalResult) {
                bg.name = clientRelativePath(request.user.directories.root, newFilePath); // Update background name to the new file
                continue;
            }
            console.warn(`Skipped ${newFile} background from BYAF import: canonical managed media unavailable`);
        } catch (error) {
            console.warn(`Skipped ${name} background from BYAF import: could not prepare destination`, error);
        }
        failed.push({ name, reason: 'write_failed' });
    }
    return { failed };
}

export function saveByafAlternateIcons(characterName: string, directories: UserDirectoryList, images: ByafData['images']) {
    for (const icon of images.slice(1)) {
        // BYAF does not support character expressions, so using the same structure will not result in conflicts,
        // even if the expression system did not tolerate additional icons that are not mapped to expressions.
        // This will not yet allow changing icons within the UI but at least the icons will be available for manual selection, rather than being lost.
        const altImagesFolder = path.join(directories.characters, sanitize(characterName));
        if (!fs.existsSync(altImagesFolder)) fs.mkdirSync(altImagesFolder, { recursive: true });
        const extension = path.extname(icon.filename) || '.png';
        const file = getUniqueName(`${sanitize(icon.label, { replacement: sanitizeSafeCharacterReplacements }) || 'alt'}`, (name) => fs.existsSync(path.join(altImagesFolder, `${name}${extension}`)));
        if (Buffer.isBuffer(icon.image)) {
            writeFileAtomicSync(path.join(altImagesFolder, `${file}${extension}`), icon.image);
        }
    }
}

export async function importFromByaf(uploadPath: string, { request }: Parameters<CharacterImportHandler>[1], preservedFileName: string | undefined) {
    const data = (await fsPromises.readFile(uploadPath)).buffer;
    await fsPromises.unlink(uploadPath);

    const byafData = await new ByafParser(data).parse();
    const card = readFromV2(byafData.card as typeof byafData.card & { name: string });
    const fileName = preservedFileName || getPngName(sanitize(byafData.character.displayName || card.name, { replacement: sanitizeSafeCharacterReplacements }), request.user.directories);
    const scenarios: NonNullable<CharacterImportResult['scenarios']> = { conflicts: 0, failed: [] };
    let backgrounds: NonNullable<CharacterImportResult['backgrounds']> = { failed: [] };

    // Don't import chats and images if the character is being replaced or updated, instead of newly imported.
    if (!preservedFileName) {
        backgrounds = await importByafBackgrounds(request, fileName, byafData.chatBackgrounds);

        const createChatAsCurrentPersona = async (scenario: Parameters<typeof ByafParser.getChatFromScenario>[0]) => {
            const name = String(scenario.title || card.name);
            const chatName = sanitize(`${name} - ${humanizedDateTime()} imported.jsonl`, { replacement: sanitizeSafeCharacterReplacements });
            const filePath = path.join(request.user.directories.chats, path.basename(fileName), chatName);
            const jsonlData = ByafParser.getChatFromScenario(scenario, request.body.user_name, card.name, byafData.chatBackgrounds);
            try {
                const canonicalResult = await writeCanonicalChatSafe(request, path.basename(fileName), filePath, jsonlData);
                if (canonicalResult?.authorityCommitted) {
                    return chatName;
                }
                // No file-only fallback: an uncommitted session would be invisible.
                const conflict = canonicalResult?.reason === 'conflict';
                if (conflict) scenarios.conflicts++;
                scenarios.failed.push({ name, reason: conflict ? 'conflict' : 'write_failed' });
                console.warn(`Skipped ${chatName} chat from BYAF import: canonical create was not committed (${canonicalResult?.reason ?? 'chats unavailable'})`);
            } catch (error) {
                scenarios.failed.push({ name, reason: 'write_failed' });
                console.warn(`Skipped ${chatName} chat from BYAF import: canonical create failed`, error);
            }
            return null;
        };

        const chats = [];
        // Create chats for each scenario
        if (Array.isArray(byafData.scenarios)) {
            for (const scenario of byafData.scenarios) {
                const chatName = await createChatAsCurrentPersona(scenario);
                if (chatName) {
                    chats.push(chatName);
                }
            }
        }

        // Update the default chat if there are any so we open to an existing chat instead of creating a new one and opening that.
        if (chats.length > 0) {
            card.chat = path.basename(chats[0], path.extname(chats[0]));
        }

        saveByafAlternateIcons(card.name, request.user.directories, byafData.images);
    }

    const result = await persistImportedCharacter({
        request,
        fileName,
        characterData: JSON.stringify(card),
        sourceImage: byafData.images[0].image,
    });
    return result.ok ? {
        ...result,
        ...(scenarios.failed.length && { scenarios }),
        ...(backgrounds.failed.length && { backgrounds }),
    } : result;
}

export function serializeLegacyCard(jsonData: Parameters<typeof convertToV2>[0], directories: UserDirectoryList, chatName: string) {
    const card = convertToV2({
        'name': jsonData.name,
        'description': jsonData.description ?? '',
        'creatorcomment': jsonData.creatorcomment ?? jsonData.creator_notes ?? '',
        'first_mes': jsonData.first_mes ?? '',
        'avatar': 'none',
        'chat': chatName + ' - ' + humanizedDateTime(),
        'mes_example': jsonData.mes_example ?? '',
        'scenario': jsonData.scenario ?? '',
        'create_date': new Date().toISOString(),
        'talkativeness': jsonData.talkativeness ?? 0.5,
        'creator': jsonData.creator ?? '',
        'tags': jsonData.tags ?? '',
    }, directories);
    return JSON.stringify(card);
}

/**
 * Import a character from a JSON file.
 * @param {string} uploadPath Path to the uploaded file
 * @param {{ request: import('express').Request, response: import('express').Response }} context Express request and response objects
 * @param {string|undefined} preservedFileName Preserved file name
 * @returns {Promise<string>} Internal name of the character
 */

/**
 * Import a character from a JSON file.
 * @param {string} uploadPath Path to the uploaded file
 * @param {{ request: import('express').Request, response: import('express').Response }} context Express request and response objects
 * @param {string|undefined} preservedFileName Preserved file name
 * @returns {Promise<string>} Internal name of the character
 */
export async function importFromJson(uploadPath: string, { request }: Parameters<CharacterImportHandler>[1], preservedFileName: string|undefined) {
    const data = fs.readFileSync(uploadPath, 'utf8');
    fs.unlinkSync(uploadPath);

    let jsonData = JSON.parse(data);

    if (jsonData.spec !== undefined) {
        unsetPrivateFields(jsonData);
        if (jsonData.data?.name) {
            jsonData.data.name = sanitize(jsonData.data.name);
        }
        jsonData.name = sanitize(jsonData.data?.name || jsonData.name);
        jsonData = readFromV2(jsonData);
        jsonData.create_date = new Date().toISOString();
        const pngName = preservedFileName || getPngName(jsonData.name, request.user.directories);
        return persistImportedCharacter({
            request,
            fileName: pngName,
            characterData: JSON.stringify(jsonData),
            sourceImage: DEFAULT_AVATAR_PATH,
        });
    } else if (jsonData.name !== undefined) {
        jsonData.name = sanitize(jsonData.name);
        if (jsonData.creator_notes) {
            jsonData.creator_notes = jsonData.creator_notes.replace('Creator\'s notes go here.', '');
        }
        const pngName = preservedFileName || getPngName(jsonData.name, request.user.directories);
        const charJSON = serializeLegacyCard(jsonData, request.user.directories, jsonData.name);
        return persistImportedCharacter({
            request,
            fileName: pngName,
            characterData: charJSON,
            sourceImage: DEFAULT_AVATAR_PATH,
        });
    } else if (jsonData.char_name !== undefined) {
        //json Pygmalion notepad
        jsonData.char_name = sanitize(jsonData.char_name);
        if (jsonData.creator_notes) {
            jsonData.creator_notes = jsonData.creator_notes.replace('Creator\'s notes go here.', '');
        }
        const pngName = preservedFileName || getPngName(jsonData.char_name, request.user.directories);
        const charJSON = serializeLegacyCard({
            ...jsonData,
            name: jsonData.char_name,
            description: jsonData.char_persona,
            first_mes: jsonData.char_greeting,
            mes_example: jsonData.example_dialogue,
            scenario: jsonData.world_scenario,
        }, request.user.directories, jsonData.name);
        return persistImportedCharacter({
            request,
            fileName: pngName,
            characterData: charJSON,
            sourceImage: DEFAULT_AVATAR_PATH,
        });
    }

    return '';
}

/**
 * Import a character from a PNG file.
 * @param {string} uploadPath Path to the uploaded file
 * @param {{ request: import('express').Request, response: import('express').Response }} context Express request and response objects
 * @param {string|undefined} preservedFileName Preserved file name
 * @returns {Promise<string|object>} Internal name of the character or normalized import result
 */

/**
 * Import a character from a PNG file.
 * @param {string} uploadPath Path to the uploaded file
 * @param {{ request: import('express').Request, response: import('express').Response }} context Express request and response objects
 * @param {string|undefined} preservedFileName Preserved file name
 * @returns {Promise<string|object>} Internal name of the character or normalized import result
 */
export async function importFromPng(uploadPath: string, { request }: Parameters<CharacterImportHandler>[1], preservedFileName: string|undefined) {
    const imgData = await readCharacterData(uploadPath);
    if (imgData === undefined) throw new Error('Failed to read character data');

    let jsonData = JSON.parse(imgData);

    if (jsonData.data?.name) {
        jsonData.data.name = sanitize(jsonData.data.name);
    }
    jsonData.name = sanitize(jsonData.data?.name || jsonData.name);
    const pngName = preservedFileName || getPngName(jsonData.name, request.user.directories);

    if (jsonData.spec !== undefined) {
        unsetPrivateFields(jsonData);
        jsonData = readFromV2(jsonData);
        jsonData.create_date = new Date().toISOString();
        return persistImportedCharacter({
            request,
            fileName: pngName,
            characterData: JSON.stringify(jsonData),
            file: {
                destination: path.dirname(uploadPath),
                filename: path.basename(uploadPath),
            },
        });
    } else if (jsonData.name !== undefined) {
        if (jsonData.creator_notes) {
            jsonData.creator_notes = jsonData.creator_notes.replace('Creator\'s notes go here.', '');
        }

        const charJSON = serializeLegacyCard(jsonData, request.user.directories, jsonData.name);
        return persistImportedCharacter({
            request,
            fileName: pngName,
            characterData: charJSON,
            file: {
                destination: path.dirname(uploadPath),
                filename: path.basename(uploadPath),
            },
        });
    }

    return '';
}
export const importCharacterUpload = createCharacterImportCoordinator({
    importFromYaml,
    importFromJson,
    importFromPng,
    importFromCharX,
    importFromByaf,
});
