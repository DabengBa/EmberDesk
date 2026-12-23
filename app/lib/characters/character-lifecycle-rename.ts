import toastr from '../notifications.ts';
import { workspaceDiagnostics } from '../workspace-diagnostics.ts';
import { captureCharacterAuthorizationClock, characterAuthorizationChangedSince, hasPendingCharacterAuthorizationRevoke, invalidateCharacterExternalMediaAuthorization, isCharacterAuthorizationRetired, reconcileCharacterAuthorizationBaseline } from './external-media-authorization.ts';
import {
    Popup,
    POPUP_RESULT,
    POPUP_TYPE,
    callGenericPopup,
    delay,
    emitCharacterEvent,
    getCharaFilename,
    getCharacters,
    getRequestHeaders,
    observeSettingsRevision,
    prepareChatTransition,
    reloadCurrentChat,
    renamePastChats,
    renameTagKey,
    saveSettingsDebounced,
    setCharacterId,
    state,
    t,
} from './character-lifecycle-context.ts';
import { selectCharacterById as selectCharacterByIdFromNavigation } from './character-lifecycle-navigation.ts';

type AnyRecord = Record<string, any>;

function reconcileRenamedCharacterAuthorization(
    oldAvatar: string,
    data: AnyRecord,
    authorizationClock: ReturnType<typeof captureCharacterAuthorizationClock>,
    snapshotIsCurrent: boolean,
) {
    const newAvatar: string = data.avatar;
    const authorizationKeys = ['external_media_allowed_overrides', 'external_media_forbidden_overrides'] as const;
    const snapshot: AnyRecord | null = data.mediaAuthorization && typeof data.mediaAuthorization === 'object' && state.power_user
        ? data.mediaAuthorization
        : null;
    const canRenameLocalAuthorization = typeof oldAvatar === 'string' && oldAvatar
        && typeof newAvatar === 'string' && newAvatar && newAvatar !== oldAvatar;
    const successorChanged = characterAuthorizationChangedSince(state.power_user, newAvatar, authorizationClock);
    const pendingOldRevoke = hasPendingCharacterAuthorizationRevoke(state.power_user, oldAvatar);
    const oldRetired = isCharacterAuthorizationRetired(state.power_user, oldAvatar);
    const authorizationPlan = authorizationKeys.map(key => {
        const overrides = state.power_user?.[key];
        const locallyHoldsOldKey = Array.isArray(overrides) && overrides.includes(oldAvatar);
        if (snapshot && snapshotIsCurrent) return { key, mode: 'replace' as const };
        if (locallyHoldsOldKey) {
            const snapshotMovesOldKey = Boolean(snapshot && Array.isArray(snapshot[key]) && snapshot[key].includes(newAvatar));
            if (!oldRetired && !successorChanged && canRenameLocalAuthorization && (snapshotMovesOldKey || !snapshot)) return { key, mode: 'rename' as const };
            return { key, mode: 'retire' as const };
        }
        return { key, mode: 'keep' as const };
    });
    const mapsGrantedOldKeyToSuccessor = authorizationPlan.some(plan =>
        plan.key === 'external_media_allowed_overrides' && plan.mode === 'rename');
    invalidateCharacterExternalMediaAuthorization(state.power_user, oldAvatar, {
        newCharacterId: mapsGrantedOldKeyToSuccessor ? newAvatar : null,
    });
    for (const { key, mode } of authorizationPlan) {
        if (!state.power_user) break;
        if (mode === 'replace' && snapshot) {
            const current = state.power_user[key];
            const reported = snapshot[key];
            if (Array.isArray(current) || Array.isArray(reported)) {
                const local: string[] = Array.isArray(current) ? current : [];
                const server: string[] = Array.isArray(reported) ? reported : [];
                reconcileCharacterAuthorizationBaseline(state.power_user, key, server, authorizationClock, [oldAvatar, newAvatar]);
                const ids = new Set([...local, ...server]);
                state.power_user[key] = [...ids].filter(id => {
                    if (id === oldAvatar) return false;
                    if (id === newAvatar) return successorChanged ? local.includes(id)
                        : !oldRetired && !(pendingOldRevoke && key === 'external_media_allowed_overrides') && server.includes(id);
                    return characterAuthorizationChangedSince(state.power_user, id, authorizationClock)
                        ? local.includes(id) : server.includes(id);
                });
            } else if (!Object.hasOwn(snapshot, key)) {
                delete state.power_user[key];
            }
        } else if (mode === 'rename') {
            state.power_user[key] = [...new Set((state.power_user[key] as string[]).map(id => id === oldAvatar ? newAvatar : id))];
        } else if (mode === 'retire') {
            state.power_user[key] = (state.power_user[key] as string[]).filter(id => id !== oldAvatar);
        }
    }
    if (state.power_user) {
        const identities: Record<string, string> = { ...state.power_user.external_media_authorization_canonical_ids };
        const oldIdentity = identities[oldAvatar];
        delete identities[oldAvatar];
        if (!successorChanged && state.power_user.external_media_allowed_overrides?.includes(newAvatar)) {
            const identity = snapshot?.external_media_authorization_canonical_ids?.[newAvatar] ?? oldIdentity;
            if (identity) identities[newAvatar] = identity;
        }
        state.power_user.external_media_authorization_canonical_ids = identities;
    }
}

function applyRenamedCharacterProjection(
    oldAvatar: string,
    data: AnyRecord,
    authorizationClock: ReturnType<typeof captureCharacterAuthorizationClock>,
    snapshotIsCurrent: boolean,
) {
    const newAvatar: string = data.avatar;
    const oldName = getCharaFilename(null, { manualAvatarKey: oldAvatar });
    const newName = getCharaFilename(null, { manualAvatarKey: newAvatar });

    reconcileRenamedCharacterAuthorization(oldAvatar, data, authorizationClock, snapshotIsCurrent);

    renameTagKey(oldAvatar, newAvatar);

    const charLore = state.world_info.charLore?.find((x: { name?: string }) => x.name == oldName);
    if (charLore) {
        charLore.name = newName;
        saveSettingsDebounced();
    }

    if (state.active_character === oldAvatar) {
        state.active_character = newAvatar;
        saveSettingsDebounced();
    }

    return { newAvatar };
}

async function finishRenamedCharacterSelection(
    oldAvatar: string,
    data: AnyRecord,
    newValue: string,
    { silent, renameChats }: { silent: boolean; renameChats: boolean | null },
) {
    setCharacterId(undefined);
    await getCharacters();

    const newChId = state.characters.findIndex((c: { avatar?: string }) => c.avatar == data.avatar);

    if (newChId !== -1) {
        await selectCharacterByIdFromNavigation(newChId);

        await delay(1);

        if (state.this_chid === undefined) {
            throw new Error('New character not selected');
        }

        const renamePastChatsConfirm = renameChats !== null
            ? renameChats
            : silent
                ? false
                : await Popup.show.confirm(
                    t`Character renamed!`,
                    `<p>${t`Past chats will still contain the old character name. Would you like to update the character name in previous chats as well?`}</p>`,
                ) == POPUP_RESULT.AFFIRMATIVE;

        if (renamePastChatsConfirm) {
            await renamePastChats(oldAvatar, data.avatar, newValue);
            await reloadCurrentChat();
            toastr.success(t`Character renamed and past chats updated!`, t`Rename Character`);
        } else {
            toastr.success(t`Character renamed!`, t`Rename Character`);
        }
    } else {
        throw new Error('Newly renamed character was lost?');
    }
}

async function recoverRenameChatTransition(transition: unknown, error: unknown, silent: boolean) {
    try {
        await prepareChatTransition(transition);
    } catch {
        toastr.error('The character rename failed and the chat could not be safely reloaded. Keep this page open and recover your edits.', 'Chat could not be reloaded', { timeOut: 0 });
        return false;
    }
    if (!silent) await Popup.show.text(t`Rename Character`, t`Something went wrong. The page will be reloaded.`);
    else toastr.error(t`Something went wrong. The page will be reloaded.`, t`Rename Character`);

    workspaceDiagnostics.operationFailed('Rename character', error);
    try {
        await prepareChatTransition(transition);
    } catch {
        return false;
    }
    location.reload();
    return false;
}

export async function renameCharacter(
    name: string | null = null,
    { silent = false, renameChats = null }: { silent?: boolean; renameChats?: boolean | null } = {},
) {
    if (!name && silent) {
        toastr.warning(t`No character name provided.`, t`Rename Character`);
        return false;
    }
    if (state.this_chid === undefined) {
        toastr.warning(t`No character selected.`, t`Rename Character`);
        return false;
    }

    const currentCharacter = state.characters[state.this_chid];
    if (!currentCharacter) {
        toastr.warning(t`No character selected.`, t`Rename Character`);
        return false;
    }

    const oldAvatar: string = currentCharacter.avatar;
    const newValue = name || await callGenericPopup('<h3>' + t`New name:` + '</h3>', POPUP_TYPE.INPUT, currentCharacter.name);

    if (!newValue) {
        toastr.warning(t`No character name provided.`, t`Rename Character`);
        return false;
    }
    if (newValue === currentCharacter.name) {
        toastr.info(t`Same character name provided, so name did not change.`, t`Rename Character`);
        return false;
    }

    const authorizationClock = captureCharacterAuthorizationClock(state.power_user);
    let transition: unknown;
    try {
        transition = await prepareChatTransition();
    } catch {
        return false;
    }
    if (state.characters[state.this_chid]?.avatar !== oldAvatar) return false;

    const body = JSON.stringify({ avatar_url: oldAvatar, new_name: newValue });
    const response = await fetch('/api/characters/rename', {
        method: 'POST',
        headers: getRequestHeaders(),
        body,
    });

    try {
        if (response.ok) {
            const data = await response.json();
            const snapshotIsCurrent = observeSettingsRevision(data.settings_revision);

            applyRenamedCharacterProjection(oldAvatar, data, authorizationClock, snapshotIsCurrent);

            await emitCharacterEvent('CHARACTER_RENAMED', oldAvatar, data.avatar);

            try {
                await prepareChatTransition(transition);
            } catch {
                toastr.error('The character was renamed, but the chat could not be safely switched. Keep this page open and recover your edits.', 'Chat could not be switched', { timeOut: 0 });
                return false;
            }
            if (state.characters[state.this_chid]?.avatar !== oldAvatar) return false;

            await finishRenamedCharacterSelection(oldAvatar, data, newValue, { silent, renameChats });
        } else {
            throw new Error('Could not rename the character');
        }
    } catch (error) {
        return recoverRenameChatTransition(transition, error, silent);
    }

    return true;
}
