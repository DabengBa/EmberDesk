import { buildCharacterAuthoringFormData, getCharacterAuthoringWriteUrl } from './authoring-model.ts';
import { shouldRefreshCharacterAfterEdit } from './list-state.ts';
import { getRequestHeaders } from '../request-context.ts';
import toastr from '../notifications.ts';

import {
    AUTHORING_FANOUT_FIELDS,
    applyCharacterAuthoringSaveModel,
    assignTagIdsToAvatar,
    clearChat,
    getCurrentCharacterAuthoringMode,
    getCurrentCharacterAuthoringSource,
    getDraftTagIds,
    emitCharacterEvent,
    ensureImageFormatSupported,
    getCharacters,
    getCharaFilename,
    getFirstMessage,
    getOneCharacter,
    printMessages,
    prepareChatTransition,
    saveChatConditional,
    saveSettingsDebounced,
    setCharacterId,
    select_rm_info,
    setMenuType,
    state,
    t,
    timestampToMoment,
    unshallowCharacter,
} from './character-lifecycle-context.ts';
import { acknowledgeLegacyCharacterWrite, beginCharacterSave, hasKnownGreetingIdentity } from './character-lifecycle-form.ts';
import { select_selected_character } from './character-lifecycle-navigation.ts';

type AnyRecord = Record<string, any>;

function attachDraftWorldBooks(avatarId: string) {
    if (Array.isArray(state.create_save.extra_books) && state.create_save.extra_books.length > 0) {
        const fileName = getCharaFilename(null, { manualAvatarKey: avatarId });
        const charLore = state.world_info.charLore ?? [];
        charLore.push({ name: fileName, extraBooks: state.create_save.extra_books });
        Object.assign(state.world_info, { charLore: charLore });
        saveSettingsDebounced();
    }
    state.create_save.extra_books = [];
}

async function selectCreatedCharacter(
    avatarId: string,
    { avatarUpload, draftTagIds, transition }: { avatarUpload: AnyRecord | null; draftTagIds: string[]; transition: unknown },
) {
    const mode = 'create';
    if (state.create_save.avatar === avatarUpload) state.create_save.avatar = null;
    assignTagIdsToAvatar(avatarId, draftTagIds);
    await getCharacters();
    const createdIndex = state.characters.findIndex((character: AnyRecord) => character?.avatar === avatarId);
    if (createdIndex >= 0) {
        await unshallowCharacter(String(createdIndex));
        try {
            await prepareChatTransition(transition);
        } catch (error) {
            console.error('Character created, but the chat could not be safely switched:', error);
            toastr.error('The character was created, but the chat could not be safely switched. Keep this page open and recover your edits.', 'Chat could not be switched', { timeOut: 0 });
            return { ok: true, mode, avatar: avatarId, character: state.characters[createdIndex], switched: false };
        }
        setCharacterId(createdIndex);
        setMenuType('character_edit');
        attachDraftWorldBooks(avatarId);
        select_selected_character(createdIndex, { switchMenu: false });
        await emitCharacterEvent('CHARACTER_EDITED', {
            detail: { id: createdIndex, character: state.characters[createdIndex] },
        });
    } else {
        select_rm_info('char_create', avatarId, state.this_chid !== undefined ? state.characters[state.this_chid]?.avatar : null);
    }

    return {
        ok: true,
        mode,
        avatar: avatarId,
        character: createdIndex >= 0 ? state.characters[createdIndex] : null,
    };
}

function canRefreshGreeting(message: AnyRecord | null | undefined) {
    return message?.mes && !state.chat_metadata?.tainted && !state.chat_metadata?.greeting &&
        (state.chat.length === 0 || (state.chat.length === 1 && !state.chat[0]?.is_user && !state.chat[0]?.is_system));
}

function getInputValueById(id: string): string {
    const element = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
    return element && 'value' in element ? String(element.value || '') : '';
}

async function submitAuthoringModel(
    saveModel: AnyRecord,
    { mode, sourceCharacter, avatarUpload }: { mode: string; sourceCharacter: AnyRecord | null | undefined; avatarUpload: AnyRecord | null },
) {
    const avatarFile = avatarUpload?.file;
    let preparedAvatarFile: File | null = null;
    if (avatarFile instanceof File) {
        preparedAvatarFile = await ensureImageFormatSupported(avatarFile);
    }

    const formData = buildCharacterAuthoringFormData(saveModel, {
        mode,
        existingAvatar: sourceCharacter?.avatar || saveModel?.fields?.avatar || '',
        chat: sourceCharacter?.chat || getInputValueById('selected_chat_pole'),
        createDate: sourceCharacter?.create_date
            ? timestampToMoment(sourceCharacter.create_date).toISOString()
            : getInputValueById('create_date_pole'),
        jsonData: sourceCharacter?.json_data || getInputValueById('character_json_data'),
        avatarFile: preparedAvatarFile,
    });

    applyCharacterAuthoringSaveModel(saveModel, { submit: false });

    const writeMode = mode === 'edit' ? 'edit' : 'create';
    let url = getCharacterAuthoringWriteUrl(writeMode);
    if (avatarUpload?.crop != undefined) {
        url = getCharacterAuthoringWriteUrl(writeMode, JSON.stringify(avatarUpload.crop));
    }

    const headers = getRequestHeaders({ omitContentType: true });
    const fetchResult = await fetch(url, {
        method: 'POST',
        headers,
        body: formData,
        cache: 'no-cache',
    });

    let committedProjectionVersion: string | undefined;
    if (!fetchResult.ok && fetchResult.status === 500 && mode === 'edit' && typeof saveModel?.expectedCardJson === 'string') {
        const failure = await fetchResult.json().catch(() => null);
        if (failure?.error === 'projection_failed' && failure.authority_committed === true && typeof failure.canonical_card_version === 'string') {
            committedProjectionVersion = failure.canonical_card_version;
        }
    }
    if (!fetchResult.ok && committedProjectionVersion === undefined) {
        const message = fetchResult.status === 409
            ? t`This character changed elsewhere. Your draft has been kept; copy your changes before reloading.`
            : mode === 'create'
                ? t`Failed to create character`
                : t`Something went wrong while saving the character, or the image file provided was in an invalid format. Double check that the image is not a webp.`;
        toastr.error(message);
        throw new Error(`Character authoring ${mode} failed with status ${fetchResult.status}`);
    }
    return { formData, fetchResult, committedProjectionVersion };
}

async function refreshEditedCharacter(editedAvatar: string, saveModel: AnyRecord) {
    await getOneCharacter(editedAvatar);
    const changedFields: string[] | null = Array.isArray(saveModel?.changedFields) ? saveModel.changedFields : null;
    const needsFanout = !changedFields || changedFields.some(key => AUTHORING_FANOUT_FIELDS.has(key));
    if (needsFanout) {
        state.favsToHotswap();
        await emitCharacterEvent('CHARACTER_EDITED', {
            detail: { id: state.this_chid, character: state.characters[state.this_chid] },
        });
    }
    if (!changedFields || changedFields.includes('firstMessage')) {
        const message = getFirstMessage(undefined, { recordGreetingIdentity: hasKnownGreetingIdentity(state.chat) });
        if (canRefreshGreeting(message)) {
            state.chat.splice(0, state.chat.length, message);
            const messageId = (state.chat.length - 1);
            await emitCharacterEvent('MESSAGE_RECEIVED', messageId, 'first_message');
            await clearChat();
            await printMessages();
            await emitCharacterEvent('CHARACTER_MESSAGE_RENDERED', messageId, 'first_message');
            await saveChatConditional();
        }
    }
}

export async function saveCharacterAuthoringFromPayload(saveModel: AnyRecord = {}) {
    if (!state.settingsReady) {
        throw new Error('Settings not ready');
    }

    const mode: string = getCurrentCharacterAuthoringMode();
    const sourceCharacter: AnyRecord | null | undefined = getCurrentCharacterAuthoringSource();
    const avatarUpload: AnyRecord | null = mode === 'create' ? state.create_save.avatar : null;
    const draftTagIds: string[] = mode === 'create' ? getDraftTagIds() : [];
    const finishSave = beginCharacterSave(mode === 'edit' ? String(sourceCharacter?.avatar || saveModel?.fields?.avatar || '') : '');
    if (!finishSave) return { ok: false, mode };
    let transition: unknown;
    try {
        if (mode === 'edit' && (typeof saveModel?.expectedCardJson !== 'string' || !saveModel.expectedCardJson)) {
            toastr.error(t`The character has not finished loading. Your draft has been kept; reload the character before saving.`);
            throw new Error('Character not loaded');
        }
        const expectedName = String(saveModel?.fields?.name || '').trim();
        if (!expectedName) {
            toastr.error(t`Name is required`);
            throw new Error('Name is required');
        }
        if (mode === 'create' && state.is_send_press) {
            toastr.error(t`Cannot create characters while generating. Stop the request and try again.`, t`Creation aborted`);
            throw new Error('Creation aborted while generating');
        }
        if (mode === 'create') {
            try {
                transition = await prepareChatTransition();
            } catch {
                return { ok: false, mode };
            }
        }

        const { formData, fetchResult, committedProjectionVersion } = await submitAuthoringModel(saveModel, {
            mode, sourceCharacter, avatarUpload,
        });

        const savedVersion = mode === 'edit'
            ? committedProjectionVersion ?? (await fetchResult.json()).canonical_card_version
            : undefined;
        const editedAvatar = mode === 'edit' ? String(formData.get('avatar_url') || sourceCharacter?.avatar || '') : '';
        if (mode === 'edit' && acknowledgeLegacyCharacterWrite(editedAvatar, formData.get('expected_card_json'), savedVersion)) {
            const character = state.characters[state.this_chid];
            if (character?.avatar === editedAvatar && character.data && Array.isArray(saveModel.fields?.alternate_greetings)) {
                character.data.alternate_greetings = [...saveModel.fields.alternate_greetings];
            }
        }
        if (committedProjectionVersion !== undefined) {
            toastr.warning(t`The character was saved, but its compatibility projection failed. Some exports may be outdated until it is repaired.`, '', { timeOut: 0 });
            if (shouldRefreshCharacterAfterEdit(state.characters, editedAvatar)) {
                try {
                    await getOneCharacter(editedAvatar);
                } catch (error) {
                    console.warn('Could not refresh the committed character card.', error);
                }
            }
            return { ok: true, mode, canonicalCardVersion: committedProjectionVersion, projectionFailed: true };
        }

        if (mode === 'create') {
            const avatarId = await fetchResult.text();
            return await selectCreatedCharacter(avatarId, { avatarUpload, draftTagIds, transition });
        }

        if (shouldRefreshCharacterAfterEdit(state.characters, editedAvatar)) {
            await refreshEditedCharacter(editedAvatar, saveModel);
        }

        return {
            ok: true,
            mode,
            avatar: editedAvatar,
            canonicalCardVersion: savedVersion,
            character: state.this_chid !== undefined ? state.characters[state.this_chid] : null,
        };
    } finally {
        finishSave();
    }
}
