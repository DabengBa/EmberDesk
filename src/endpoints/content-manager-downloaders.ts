import fs from 'node:fs';
import path from 'node:path';
import { Buffer } from 'node:buffer';

import sanitize from '../util-filename.ts';

import { write } from '../character-card-parser.ts';
import { serverDirectory } from '../server-directory.ts';
import { DEFAULT_AVATAR_PATH } from '../constants.ts';
import { fetchExternalResource } from './external-content-import-service.ts';
import type { FetchResource } from './external-content-import-service.ts';
import { USER_AGENT, fetchProviderResource, fetchChubMetadata, reportProviderError, type DownloadDependencies } from './content-manager-downloaders-shared.ts';
import { downloadPerchanceCharacter } from './content-manager-downloaders-perchance.ts';
import {
    CHUB_API_ENDPOINT,
    CHUB_PROJECT_RAW_FILE_ENDPOINT,
    PYGMALION_CHARACTER_DOWNLOAD_ENDPOINT,
    JANNY_DOWNLOAD_ENDPOINT,
    AICC_CHARACTER_DOWNLOAD_ENDPOINT,
    RISU_CHARACTER_DOWNLOAD_ENDPOINT,
} from './content-manager-provider-urls.ts';

async function downloadChubLorebook(id: string, dependencies: DownloadDependencies = {}) {
    const fetchResource = dependencies.fetchExternalResource ?? fetchExternalResource;
    const [lorebooks, creatorName, projectName] = id.split('/');
    const result = await fetchChubMetadata(
        `${CHUB_API_ENDPOINT}${lorebooks}/${creatorName}/${projectName}`,
        'chub_lorebook',
        fetchResource,
        'Failed to fetch lorebook metadata',
    );

    /** @type {any} */
    const metadata = await result.json() as { node?: { id?: string } };
    const projectId = metadata.node?.id;

    if (!projectId) {
        throw new Error('Project ID not found in lorebook metadata');
    }

    const downloadUrl = `${CHUB_PROJECT_RAW_FILE_ENDPOINT.replace('projects/', `projects/${projectId}/`)}repository/files/raw%252Fsillytavern_raw.json/raw`;
    const downloadResult = await fetchProviderResource({
        url: downloadUrl,
        options: {
            method: 'GET',
            headers: { 'Accept': 'application/json', 'User-Agent': USER_AGENT },
        },
        source: 'chub_lorebook',
        stage: 'artifact',
        requireOk: true,
        fetchResource,
    });

    if (!downloadResult.ok) {
        reportProviderError(downloadResult, await downloadResult.text(), 'Failed to download lorebook');
    }

    const name = projectName;
    const buffer = Buffer.from(await downloadResult.arrayBuffer());
    const fileName = `${sanitize(name)}.json`;
    const fileType = downloadResult.headers.get('content-type');

    return { buffer, fileName, fileType };
}

async function downloadChubCharacter(id: string, dependencies: DownloadDependencies = {}) {
    const fetchResource = dependencies.fetchExternalResource ?? fetchExternalResource;
    const [creatorName, projectName] = id.split('/');
    const result = await fetchChubMetadata(
        `${CHUB_API_ENDPOINT}characters/${creatorName}/${projectName}?full=true`,
        'chub_character',
        fetchResource,
        'Failed to fetch character metadata',
    );

    /** @type {any} */
    const metadata = await result.json() as { node: { definition: { name: string; personality: string; scenario: string; first_message: string; example_dialogs: string; description: string; system_prompt: string; post_history_instructions: string; alternate_greetings: string[]; embedded_lorebook: unknown; extensions: unknown }; topics: string[]; max_res_url?: string } };
    const { definition, topics } = metadata.node;

    /** @type {TavernCardV2} */
    const characterCard = {
        data: {
            name: definition.name,
            description: definition.personality,
            scenario: definition.scenario,
            first_mes: definition.first_message,
            mes_example: definition.example_dialogs,
            creator_notes: definition.description,
            system_prompt: definition.system_prompt,
            post_history_instructions: definition.post_history_instructions,
            alternate_greetings: definition.alternate_greetings,
            tags: topics,
            creator: creatorName,
            character_version: '',
            character_book: definition.embedded_lorebook,
            extensions: definition.extensions,
        },
        spec: 'chara_card_v2',
        spec_version: '2.0',
    };

    const defaultAvatarPath = path.join(serverDirectory, DEFAULT_AVATAR_PATH);
    const defaultAvatarBuffer = fs.readFileSync(defaultAvatarPath);

    let imageBuffer = defaultAvatarBuffer;

    const imageUrl = metadata.node?.max_res_url;

    if (imageUrl) {
        const imageResource = await fetchResource({
            url: imageUrl,
            source: 'chub_character',
            stage: 'avatar',
        });
        if (!imageResource.ok) {
            throw new Error(imageResource.failure?.kind ?? 'Failed to download avatar');
        }
        const downloadResult = imageResource.response;
        if (downloadResult.ok) {
            imageBuffer = Buffer.from(await downloadResult.arrayBuffer());
        }
    }

    const buffer = write(imageBuffer, JSON.stringify(characterCard));
    const fileName = `${sanitize(characterCard.data.name)}.png`;
    const fileType = 'image/png';

    return { buffer, fileName, fileType };
}

/**
 * Downloads a character card from the Pygsite.
 * @param {string} id UUID of the character
 * @returns {Promise<{buffer: Buffer, fileName: string, fileType: string}>}
 */
async function downloadPygmalionCharacter(id: string, dependencies: DownloadDependencies = {}) {
    const fetchResource = dependencies.fetchExternalResource ?? fetchExternalResource;
    const result = await fetchProviderResource({
        url: `${PYGMALION_CHARACTER_DOWNLOAD_ENDPOINT}/${id}/v2`,
        source: 'pygmalion_character',
        stage: 'metadata',
        requireOk: true,
        fetchResource,
    });

    if (!result.ok) {
        const text = await result.text();
        console.error('Pygsite returned error', result.status, text);
        throw new Error('Failed to download character');
    }

    /** @type {any} */
    const jsonData = await result.json() as { character?: { data?: { avatar?: string } } } | null;
    const characterData = jsonData?.character;

    if (!characterData || typeof characterData !== 'object') {
        console.error('Pygsite returned invalid character data', jsonData);
        throw new Error('Failed to download character');
    }

    try {
        const avatarUrl = characterData?.data?.avatar;

        if (!avatarUrl) {
            console.error('Pygsite character does not have an avatar', characterData);
            throw new Error('Failed to download avatar');
        }

        const avatarResource = await fetchResource({
            url: avatarUrl,
            source: 'pygmalion_character',
            stage: 'avatar',
        });
        if (!avatarResource.ok) {
            throw new Error(avatarResource.failure?.kind ?? 'Failed to download avatar');
        }
        const avatarResult = avatarResource.response;
        const avatarBuffer = Buffer.from(await avatarResult.arrayBuffer());

        const cardBuffer = write(avatarBuffer, JSON.stringify(characterData));

        return {
            buffer: cardBuffer,
            fileName: `${sanitize(id)}.png`,
            fileType: 'image/png',
        };
    } catch (e) {
        console.error('Failed to download avatar, using JSON instead', e);
        return {
            buffer: Buffer.from(JSON.stringify(jsonData)),
            fileName: `${sanitize(id)}.json`,
            fileType: 'application/json',
        };
    }
}

// Warning: Some characters might not exist in JannyAI.me
async function downloadJannyCharacter(uuid: string, dependencies: DownloadDependencies = {}) {
    const fetchResource = dependencies.fetchExternalResource ?? fetchExternalResource;
    // This endpoint is being guarded behind Bot Fight Mode of Cloudflare
    // So hosted ST on Azure/AWS/GCP/Collab might get blocked by IP
    // Should work normally on self-host PC/Android
    const result = await fetchProviderResource({
        url: JANNY_DOWNLOAD_ENDPOINT,
        options: {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                'characterId': uuid,
            }),
        },
        source: 'janitor_character',
        stage: 'metadata',
        fetchResource,
    });

    if (result.ok) {
        /** @type {any} */
        const downloadResult = await result.json() as { status?: string; downloadUrl?: string };
        if (downloadResult.status === 'ok') {
            const imageResource = await fetchResource({
                url: downloadResult.downloadUrl,
                source: 'janitor_character',
                stage: 'artifact',
            });
            if (!imageResource.ok) {
                throw new Error(imageResource.failure?.kind ?? 'Failed to download character');
            }
            const imageResult = imageResource.response;
            const buffer = Buffer.from(await imageResult.arrayBuffer());
            const fileName = `${sanitize(uuid)}.png`;
            const fileType = imageResult.headers.get('content-type');

            return { buffer, fileName, fileType };
        } else {
            console.error('Janny failed to download', downloadResult);
        }
    } else {
        console.error('Janny returned error', result.statusText, await result.text());
    }

    throw new Error('Failed to download character');
}

//Download Character Cards from AICharactersCards.com (AICC) API.
async function downloadAICCCharacter(id: string, dependencies: DownloadDependencies = {}) {
    const fetchResource = dependencies.fetchExternalResource ?? fetchExternalResource;
    const apiURL = `${AICC_CHARACTER_DOWNLOAD_ENDPOINT}/${id}`;
    try {
        const response = await fetchProviderResource({
            url: apiURL,
            source: 'aicc_character',
            stage: 'artifact',
            fetchResource,
        });
        if (!response.ok) {
            throw new Error(`Failed to download character: ${response.statusText}`);
        }

        const contentType = response.headers.get('content-type') || 'image/png'; // Default to 'image/png' if header is missing
        const buffer = Buffer.from(await response.arrayBuffer());
        const fileName = `${sanitize(id)}.png`; // Assuming PNG, but adjust based on actual content or headers

        return {
            buffer: buffer,
            fileName: fileName,
            fileType: contentType,
        };
    } catch (error) {
        console.error('Error downloading character:', error);
        throw error;
    }
}

/**
 * Download character card from generic url.
 * @param {String} url
 */
async function downloadGenericPng(url: string, dependencies: DownloadDependencies = {}) {
    const fetchResource = dependencies.fetchExternalResource ?? fetchExternalResource;
    try {
        const result = await fetchProviderResource({
            url,
            source: 'generic_png',
            stage: 'artifact',
            fetchResource,
        });

        if (result.ok) {
            const buffer = Buffer.from(await result.arrayBuffer());
            let fileName = sanitize(result.url.split('?')[0].split('/').reverse()[0]);
            const contentType = result.headers.get('content-type') || 'image/png'; //yoink it from AICC function lol

            // The `importCharacter()` function detects the MIME (content-type) of the file
            // using its file extension. The problem is that not all third-party APIs serve
            // their cards with a `.png` extension. To support more third-party sites,
            // dynamically append the `.png` extension to the filename if it doesn't
            // already have a file extension.
            if (contentType === 'image/png') {
                const ext = fileName.match(/\.(\w+)$/); // Same regex used by `importCharacter()`
                if (!ext) {
                    fileName += '.png';
                }
            }

            return {
                buffer: buffer,
                fileName: fileName,
                fileType: contentType,
            };
        }
    } catch (error) {
        console.error('Error downloading file: ', error);
        throw error;
    }
    return null;
}

/**
 * Download RisuAI character card
 * @param {string} uuid UUID of the character
 * @returns {Promise<{buffer: Buffer, fileName: string, fileType: string}>}
 */
async function downloadRisuCharacter(uuid: string, dependencies: DownloadDependencies = {}) {
    const fetchResource = dependencies.fetchExternalResource ?? fetchExternalResource;
    const result = await fetchProviderResource({
        url: `${RISU_CHARACTER_DOWNLOAD_ENDPOINT}/${uuid}?non_commercial=true`,
        source: 'risu_character',
        stage: 'artifact',
        fetchResource,
    });

    if (!result.ok) {
        const text = await result.text();
        console.error('RisuAI returned error', result.statusText, text);
        throw new Error('Failed to download character');
    }

    const buffer = Buffer.from(await result.arrayBuffer());
    const fileName = `${sanitize(uuid)}.png`;
    const fileType = 'image/png';

    return { buffer, fileName, fileType };
}

type Downloader = (descriptor: { id: string }, dependencies: { fetchExternalResource: FetchResource }) => Promise<{ buffer: Buffer; fileName: string; fileType?: string | null } | null | undefined>;

export function createExternalContentDownloaders(): Record<string, Downloader> {
    return {
        chub_character: (descriptor, dependencies) => downloadChubCharacter(descriptor.id, dependencies),
        chub_lorebook: (descriptor, dependencies) => downloadChubLorebook(descriptor.id, dependencies),
        pygmalion_character: (descriptor, dependencies) => downloadPygmalionCharacter(descriptor.id, dependencies),
        janitor_character: (descriptor, dependencies) => downloadJannyCharacter(descriptor.id, dependencies),
        aicc_character: (descriptor, dependencies) => downloadAICCCharacter(descriptor.id, dependencies),
        risu_character: (descriptor, dependencies) => downloadRisuCharacter(descriptor.id, dependencies),
        perchance_character: (descriptor, dependencies) => downloadPerchanceCharacter(descriptor.id, dependencies),
        generic_png: (descriptor, dependencies) => downloadGenericPng(descriptor.id, dependencies),
    };
}
