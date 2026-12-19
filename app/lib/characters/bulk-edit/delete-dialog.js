'use strict';

import { getRequestHeaders } from '../../request-context.ts';
import { waitUntilCondition } from '../../utils/index.ts';
import { debounce_timeout } from '../../constants.ts';
import { t } from '../../i18n/runtime.ts';
import { requireCharacterLifecycleShellContext } from '../lifecycle-shell-context.ts';

/** Escape a character name for use in the delete confirmation name tags. */
const escapeName = name => name
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/**
 * Fetch the world-info cascade data for the selected character avatars.
 * A failure degrades to an empty list, matching the preflight's non-blocking role.
 */
export async function fetchDeletePreflight(avatarList) {
    try {
        const resp = await fetch('/api/characters/delete-preflight', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({ avatars: avatarList }),
            cache: 'no-cache',
        });
        if (resp.ok) {
            const data = await resp.json();
            return data.worldInfos ?? [];
        }
    } catch {
        // Preflight failure — degrade to dialog without world info section
    }
    return [];
}

/** Build the pre-rendered name-tag HTML for the delete confirmation dialog. */
export function buildCharacterNameTags(snapshot) {
    return snapshot
        .map(character => character.name)
        .filter(Boolean)
        .map(name => `<span class="tag">${escapeName(name)}</span>`)
        .join('');
}

/**
 * Build the Popup options for the delete confirmation. The returned `deleteChats`
 * and `cascade` fields capture the dialog's final checkbox/cascade choices.
 */
export function createDeleteConfirmationOptions(worldInfos) {
    const shell = requireCharacterLifecycleShellContext();
    const POPUP_RESULT = shell.POPUP_RESULT ?? { AFFIRMATIVE: 1, NEGATIVE: 0, CUSTOM1: 2 };
    const captureCascadeChoices = shell.captureCascadeChoices ?? (() => ({ deleteWorlds: [], clearWorldReferences: false }));
    const options = {
        deleteChats: false,
        cascade: { deleteWorlds: [], clearWorldReferences: false },
        okButton: t`Delete`,
        wider: true,
        leftAlign: true,
        defaultResult: POPUP_RESULT.NEGATIVE,
        customButtons: [],
        onClosing: () => {
            options.deleteChats = !!document.getElementById('del_char_checkbox')?.checked;
            options.cascade = captureCascadeChoices();
            return true;
        },
        onOpen: () => {},
    };

    if (worldInfos.length > 0) {
        options.customButtons = [{ text: t`Delete All`, result: POPUP_RESULT.CUSTOM1, classes: ['popup-button-danger'] }];
        options.onOpen = (p) => {
            const btn = p.dlg.querySelector('[data-result="' + POPUP_RESULT.CUSTOM1 + '"]');
            if (btn) {
                btn.addEventListener('click', () => {
                    const chatCb = document.getElementById('del_char_checkbox');
                    if (chatCb) chatCb.checked = true;
                    document.querySelectorAll('.world-cascade-checkbox').forEach((cb) => { cb.checked = true; });
                    p.complete(POPUP_RESULT.AFFIRMATIVE);
                });
            }
        };
    }

    return options;
}

/** Stop generation and wait for the send state to clear, if generation is active. */
export async function stopGenerationAndWait() {
    if (requireCharacterLifecycleShellContext().state.is_send_press === false) return false;
    requireCharacterLifecycleShellContext().stopGeneration();
    try {
        await waitUntilCondition(() => requireCharacterLifecycleShellContext().state.is_send_press === false, debounce_timeout.extended, 10);
    } catch {
        // Timeout — proceed anyway, the toastr in closeCurrentChatForDelete is non-blocking
    }
    return true;
}
