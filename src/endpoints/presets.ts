import express from 'express';
import type { Response } from 'express';
import sanitize from '../util-filename.ts';

import { getDefaultPresetFile, getDefaultPresets } from './content-manager.ts';
import type { ContentItem } from './content-manager.ts';
import { getCanonicalPresetsReadState, getCanonicalPresetsWriteState } from './presets-state.ts';
import type { PresetBody } from './presets-state.ts';
import {
    deleteCanonicalPreset,
    PRESETS_OPENAI_API_ID,
    upsertCanonicalPreset,
} from './presets-store.ts';

function sendCanonicalUnavailable(response: Response, state: { reason?: string | null }) {
    return response.status(503).send({
        error: 'canonical_storage_unavailable',
        reason: state.reason ?? 'canonical_storage_unavailable',
    });
}

export const router = express.Router();

router.post<Record<string, string>, unknown, PresetBody>('/save', async function (request, response) {
    const name = sanitize(request.body.name);
    if (!request.body.preset || !name) {
        return response.sendStatus(400);
    }
    if (request.body.apiId !== PRESETS_OPENAI_API_ID) {
        return response.sendStatus(400);
    }

    try {
        const writeState = await getCanonicalPresetsWriteState(request);
        if (!writeState.ok) {
            return sendCanonicalUnavailable(response, writeState);
        }

        const result = upsertCanonicalPreset(writeState.db, {
            apiId: PRESETS_OPENAI_API_ID,
            name,
            payload: request.body.preset,
            source: 'user',
            expectedRevision: request.body.expectedRevision ?? 0,
        });
        if (!result.ok) {
            return response.status(409).send({ error: 'preset_conflict', revision: result.revision });
        }
        return response.send({ name, revision: result.revision });
    } catch (error) {
        console.error('Preset could not be saved', error);
        return response.sendStatus(500);
    }
});

router.post<Record<string, string>, unknown, PresetBody>('/delete', async function (request, response) {
    const { name: rawName, apiId, expectedRevision }: Partial<PresetBody> = request.body ?? {};
    const name = typeof rawName === 'string' ? sanitize(rawName) : '';
    if (!name || apiId !== PRESETS_OPENAI_API_ID) {
        return response.sendStatus(400);
    }
    if (typeof expectedRevision !== 'number' || !Number.isSafeInteger(expectedRevision) || expectedRevision < 1) {
        return response.sendStatus(400);
    }

    try {
        const writeState = await getCanonicalPresetsWriteState(request);
        if (!writeState.ok) {
            return sendCanonicalUnavailable(response, writeState);
        }

        const result = deleteCanonicalPreset(writeState.db, { apiId: PRESETS_OPENAI_API_ID, name, expectedRevision });
        if (!result.ok) {
            return response.status(409).send({ error: 'preset_conflict', revision: result.revision });
        }
        return result.deleted ? response.sendStatus(200) : response.sendStatus(404);
    } catch (error) {
        console.error('Preset could not be deleted', error);
        return response.sendStatus(500);
    }
});

router.post<Record<string, string>, unknown, PresetBody>('/restore', function (request, response) {
    try {
        const name = sanitize(request.body.name);
        // The legacy JS function declares object[] although it returns ContentItem[].
        const defaultPresets = getDefaultPresets(request.user.directories) as ContentItem[];
        const defaultPreset = defaultPresets.find(p => p.name === name && p.type === 'openai_preset');

        const result = { isDefault: false, preset: {} };

        if (defaultPreset) {
            result.isDefault = true;
            result.preset = getDefaultPresetFile(defaultPreset.filename) || {};
        }

        return response.send(result);
    } catch (error) {
        console.error(error);
        return response.sendStatus(500);
    }
});

// Kept for route tests that exercise the canonical state resolution directly.

export { getCanonicalPresetsWriteState };
export { getCanonicalPresetsReadState };
