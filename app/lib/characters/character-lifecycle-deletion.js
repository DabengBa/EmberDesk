import toastr from '../../../public/scripts/notifications.js';
import { waitUntilCondition, escapeHtml } from '../../../public/scripts/utils.js';
import { debounce_timeout } from '../../../public/scripts/constants.js';
import { buildCascadeSectionHtml, showDeleteConfirmWithCascade } from '../../../public/scripts/world-cascade-dialog.js';
import { getRequestHeaders } from '../../../public/scripts/request-context.js';
import { getCharacterDeleteCandidates } from '../../../public/scripts/character-list-state.js';
import { invalidateCharacterExternalMediaAuthorization } from '../../../public/scripts/character-external-media-authorization.js';
import {
    Popup,
    POPUP_RESULT,
    cancelCharacterSave,
    closeCurrentChatForDelete,
    deleteTagKey,
    deletingCharacters,
    emitCharacterEvent,
    flushDeletedWorldsFromUI,
    getPastCharacterChats,
    markPerfInteractionMetric,
    pendingCharacterSaves,
    removeCharacterFromUI,
    select_rm_info,
    renderTemplateAsync,
    state,
    stopGeneration,
    t,
    showWorldInfoCascadeDialog,
} from './character-lifecycle-context.js';

function buildTemporaryChatDeleteWarningHtml() {
    return `
        <div class="delete-dialog-info">
            <span>${t`temporary chat — unsaved messages will be lost`}</span>
        </div>`;
}

function getCharacterDeleteDialogTitle(characterName) {
    const safeCharacterName = escapeHtml(characterName || t`this character`);
    return t`Delete character "${safeCharacterName}"?`;
}

async function fetchDeletePreflight(avatars) {
    const resp = await fetch('/api/characters/delete-preflight', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ avatars }),
        cache: 'no-cache',
    });
    return resp.ok ? (await resp.json()).worldInfos ?? [] : [];
}

async function stopGenerationForDelete() {
    if (state.is_send_press === false) return;
    stopGeneration();
    try {
        await waitUntilCondition(() => state.is_send_press === false, debounce_timeout.extended, 10);
    } catch {
        // Timeout — proceed anyway
    }
}

export async function confirmCharacterDeletion() {
    if (state.this_chid === undefined || !state.characters[state.this_chid]) {
        toastr.warning('No character selected.');
        return;
    }
    const characterToDelete = state.characters[state.this_chid];
    const avatarToDelete = characterToDelete.avatar;
    const deleteDialogTitle = getCharacterDeleteDialogTitle(characterToDelete.name);

    await stopGenerationForDelete();

    let worldInfos = [];
    try {
        worldInfos = await fetchDeletePreflight([avatarToDelete]);
    } catch {
        // Preflight failure should not block deletion
    }

    let content = await renderTemplateAsync('deleteConfirm');
    const inTempChat = state.this_chid === undefined && state.name2 === state.neutralCharacterName;
    if (inTempChat) {
        content += buildTemporaryChatDeleteWarningHtml();
    }
    const cascadeHtml = buildCascadeSectionHtml(worldInfos);
    if (cascadeHtml) {
        content += cascadeHtml;
    }

    if (cascadeHtml) {
        const dialogResult = await showDeleteConfirmWithCascade(deleteDialogTitle, content);
        if (!dialogResult.confirmed) {
            return;
        }
        await deleteCharacter(avatarToDelete, {
            deleteChats: dialogResult.deleteChats,
            temporaryChatAcknowledged: inTempChat,
            deleteWorlds: dialogResult.deleteWorlds,
        });
    } else {
        let deleteChats = false;
        const confirm = await Popup.show.confirm(deleteDialogTitle, content, {
            leftAlign: true,
            defaultResult: POPUP_RESULT.NEGATIVE,
            onClose: () => { deleteChats = Boolean(document.getElementById('del_char_checkbox')?.checked); },
        });
        if (!confirm) {
            return;
        }
        await deleteCharacter(avatarToDelete, {
            deleteChats,
            temporaryChatAcknowledged: inTempChat,
            deleteWorlds: [],
        });
    }
}

async function selectWorldsForDeletion(avatars) {
    try {
        const response = await fetch('/api/characters/delete-preflight', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({ avatars }),
            cache: 'no-cache',
        });
        if (!response.ok) return [];
        const { worldInfos } = await response.json();
        if (!worldInfos?.length) return [];
        const result = await showWorldInfoCascadeDialog(worldInfos);
        return result === null ? null : result.deleteWorlds;
    } catch {
        return [];
    }
}

async function notifyCharacterDeleted({ avatar, character, index: chid }, pastChats) {
    state.accountStorage.removeItem(`AlertWI_${avatar}`);
    state.accountStorage.removeItem(`AlertRegex_${avatar}`);
    state.accountStorage.removeItem(`mediaWarningShown:${avatar}`);
    invalidateCharacterExternalMediaAuthorization(state.power_user, avatar);
    for (const key of ['external_media_allowed_overrides', 'external_media_forbidden_overrides']) {
        const overrides = state.power_user?.[key];
        if (Array.isArray(overrides) && overrides.includes(avatar)) {
            state.power_user[key] = overrides.filter(id => id !== avatar);
        }
    }

    deleteTagKey(avatar);
    select_rm_info('char_delete', character?.name ?? avatar);

    for (const chat of pastChats) {
        const name = chat.file_name.replace('.jsonl', '');
        await emitCharacterEvent('CHAT_DELETED', name);
    }

    await emitCharacterEvent('CHARACTER_DELETED', { id: chid, character: character ?? { avatar } });
}

async function requestCharacterDeletion(avatar, deleteChats, resolvedDeleteWorlds) {
    const msg = { avatar_url: avatar, delete_chats: deleteChats, delete_worlds: resolvedDeleteWorlds };

    const deleteRequestStartedAt = performance.now();
    const response = await fetch('/api/characters/delete', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify(msg),
        cache: 'no-cache',
    }).catch(error => {
        console.warn('Character deletion could not be confirmed:', error);
        return null;
    });
    markPerfInteractionMetric('deleteRequestMs', performance.now() - deleteRequestStartedAt);
    return response;
}

export async function deleteCharacter(characterKey, { deleteChats = true, deleteWorlds, temporaryChatAcknowledged = false, deleteContext = null } = {}) {
    const deleteFlowStartedAt = performance.now();
    if (!Array.isArray(characterKey)) {
        characterKey = [characterKey];
    }
    const deleteCandidates = getCharacterDeleteCandidates(state.characters, characterKey);

    const inTempChat = state.this_chid === undefined && state.name2 === state.neutralCharacterName;
    if (inTempChat && !temporaryChatAcknowledged) {
        const confirmClose = await Popup.show.confirm(
            t`You are currently in a temporary chat.`,
            t`Deleting this character will close the chat and you will lose any unsaved messages. Do you want to proceed?`,
        );
        if (!confirmClose) {
            return false;
        }
    }

    cancelCharacterSave();
    for (const avatar of characterKey) deletingCharacters.add(avatar);
    state.isCharacterDeleteReconcileInProgress = true;
    try {
        await Promise.all(characterKey.flatMap(avatar => [...(pendingCharacterSaves.get(avatar) ?? [])]));
        const closeChatResult = await closeCurrentChatForDelete();
        if (!closeChatResult) {
            return false;
        }

        const resolvedDeleteWorlds = deleteWorlds === undefined ? await selectWorldsForDeletion(characterKey) : deleteWorlds ?? [];
        if (resolvedDeleteWorlds === null) return false;

        const deletedAvatars = [];
        const deletedWorlds = new Set();
        let worldCleanupWarning = false;

        for (const candidate of deleteCandidates) {
            const { avatar, character, index: chid } = candidate;
            const chatLookupStartedAt = performance.now();
            const pastChats = character ? await getPastCharacterChats(chid).catch(() => []) : [];
            markPerfInteractionMetric('preDeleteChatLookupMs', performance.now() - chatLookupStartedAt);

            const response = await requestCharacterDeletion(avatar, deleteChats, resolvedDeleteWorlds);

            if (!response?.ok) {
                toastr.error(response ? `${response.status} ${response.statusText}` : avatar, t`Failed to delete character`);
                continue;
            }

            deletedAvatars.push(avatar);
            const outcome = await response.json().catch(() => null);
            for (const name of outcome?.deletedWorlds ?? []) deletedWorlds.add(name);
            worldCleanupWarning ||= outcome?.worldCleanupWarning || (!outcome && resolvedDeleteWorlds.length > 0);
            if (outcome?.projectionWarning) toastr.warning(t`Deleted '${avatar}', but cleanup of its files is incomplete.`);
            try {
                await notifyCharacterDeleted(candidate, deleteChats ? pastChats : []);
            } catch (error) {
                console.warn('Character delete UI callback failed:', error);
            }
        }

        if (worldCleanupWarning) toastr.warning(t`World book cleanup did not finish.`);
        const keptWorlds = resolvedDeleteWorlds.filter(name => !deletedWorlds.has(name));
        if (keptWorlds.length && deletedAvatars.length) toastr.info(t`World books not deleted: ${keptWorlds.join(', ')}`);
        if (deletedWorlds.size) {
            try {
                await flushDeletedWorldsFromUI([...deletedWorlds]);
            } catch (error) {
                console.warn('Could not refresh deleted world books:', error);
            }
        }
        await removeCharacterFromUI(deletedAvatars, { deleteContext });
        markPerfInteractionMetric('deleteFlowMs', performance.now() - deleteFlowStartedAt);
        return deletedAvatars.length;
    } finally {
        for (const avatar of characterKey) deletingCharacters.delete(avatar);
        state.isCharacterDeleteReconcileInProgress = false;
        state.characterDeleteReconcileGeneration++;
    }
}
