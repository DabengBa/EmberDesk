import {
    assignTagIdsToAvatar,
    clearChat,
    deletingCharacters,
    emitCharacterEvent,
    ensureImageFormatSupported,
    getCharaFilename,
    getCharacters,
    getCharacterWorldDraftIdentity,
    getDraftTagIds,
    getFirstMessage,
    getOneCharacter,
    getRequestHeaders,
    noop,
    pendingCharacterSaves,
    printMessages,
    saveChatConditional,
    saveSettingsDebounced,
    select_rm_info,
    state,
    t,
    updateFavButtonState,
    workspaceDiagnostics,
} from './character-lifecycle-context.ts';
import { shouldRefreshCharacterAfterEdit } from './list-state.ts';
import toastr from '../notifications.ts';
import { toSafeString } from '../utils/string.ts';

type AnyRecord = Record<string, any>;
type InputElement = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

function getInputElement(id: string): InputElement | null {
    const element = document.getElementById(id);
    if (element && 'value' in element) {
        return element as InputElement;
    }
    return null;
}

function parseCanonicalCardVersion(version: string): AnyRecord | null {
    try {
        return JSON.parse(version);
    } catch {
        return null;
    }
}

let legacyFormVersion: { avatar: string; version: string | undefined } = { avatar: '', version: undefined };

export function setLegacyFormVersion(next: { avatar: string; version: string | undefined }) {
    legacyFormVersion = next;
}

function getLegacyFormVersion() {
    return legacyFormVersion;
}

export function acknowledgeLegacyCharacterWrite(
    avatar: string | FormDataEntryValue | null,
    previousVersion: string | FormDataEntryValue | null,
    nextVersion: string | undefined,
    { favorite, chat, world }: { favorite?: boolean; chat?: string; world?: string } = {},
) {
    if (!avatar || legacyFormVersion.avatar !== avatar || legacyFormVersion.version !== previousVersion
        || typeof previousVersion !== 'string' || !previousVersion || typeof nextVersion !== 'string' || !nextVersion
        || document.getElementById('form_create')?.getAttribute('actiontype') !== 'editcharacter') {
        return false;
    }

    const avatarField = getInputElement('avatar_url_pole');
    if (avatarField && avatarField.value !== avatar) return false;

    legacyFormVersion = { avatar: String(avatar), version: nextVersion };
    const jsonField = getInputElement('character_json_data');
    if (jsonField) {
        const card = parseCanonicalCardVersion(nextVersion);
        jsonField.value = typeof card?.json_data === 'string' ? card.json_data : nextVersion;
    }
    if (typeof favorite === 'boolean') updateFavButtonState(favorite);
    if (typeof world === 'string') {
        const worldField = getInputElement('character_world');
        const previous = parseCanonicalCardVersion(previousVersion);
        if (worldField && worldField.value === String(previous?.data?.extensions?.world ?? previous?.world ?? '')) worldField.value = world;
    }
    if (typeof chat === 'string') {
        const chatField = getInputElement('selected_chat_pole');
        if (chatField && chatField.value === String(parseCanonicalCardVersion(previousVersion)?.chat ?? '')) chatField.value = chat;
    }
    return true;
}

export function beginCharacterSave(avatar: string): (() => void) | null {
    if (!avatar) return noop;
    if (deletingCharacters.has(avatar)) return null;
    let finish: () => void = noop;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    const saves = pendingCharacterSaves.get(avatar) ?? new Set<Promise<unknown>>();
    saves.add(pending);
    pendingCharacterSaves.set(avatar, saves);
    return () => {
        saves.delete(pending);
        if (!saves.size) pendingCharacterSaves.delete(avatar);
        finish();
    };
}

function resetCharacterDraft() {
    document.getElementById('character_cross')?.click();
    const fields: Array<{ id: string; callback?: (value: unknown) => void; defaultValue?: unknown }> = [
        { id: '#character_name_pole', callback: value => state.create_save.name = value },
        { id: '#description_textarea', callback: value => state.create_save.description = value },
        { id: '#creator_notes_textarea', callback: value => state.create_save.creator_notes = value },
        { id: '#character_version_textarea', callback: value => state.create_save.character_version = value },
        { id: '#post_history_instructions_textarea', callback: value => state.create_save.post_history_instructions = value },
        { id: '#system_prompt_textarea', callback: value => state.create_save.system_prompt = value },
        { id: '#tags_textarea', callback: value => state.create_save.tags = value },
        { id: '#creator_textarea', callback: value => state.create_save.creator = value },
        { id: '#firstmessage_textarea', callback: value => state.create_save.first_message = value },
        { id: '#scenario_pole', callback: value => state.create_save.scenario = value },
        { id: '#depth_prompt_prompt', callback: value => state.create_save.depth_prompt_prompt = value },
        { id: '#depth_prompt_depth', callback: value => state.create_save.depth_prompt_depth = value, defaultValue: state.depth_prompt_depth_default },
        { id: '#depth_prompt_role', callback: value => state.create_save.depth_prompt_role = value, defaultValue: state.depth_prompt_role_default },
        { id: '#character_json_data' },
        { id: '#alternate_greetings_template', callback: value => state.create_save.alternate_greetings = value, defaultValue: [] },
        { id: '#character_world', callback: value => state.create_save.world = value },
        { id: '#_character_extensions_fake', callback: _value => state.create_save.extensions = {} },
    ];

    fields.forEach(field => {
        const fieldValue = field.defaultValue !== undefined ? field.defaultValue : '';
        const element = getInputElement(field.id.slice(1));
        if (element) element.value = toSafeString(fieldValue);
        if (field.callback) field.callback(fieldValue);
    });
}

export function hasKnownGreetingIdentity(chat: AnyRecord[]) {
    if (chat.length !== 1 || chat[0]?.is_user || chat[0]?.is_system) return false;
    const identity = chat[0]?.extra?.greeting_identity;
    return Number.isInteger(identity?.index) && identity.index >= 0 && typeof identity.text === 'string'
        && typeof identity.rendered === 'string' && identity.rendered === chat[0].mes;
}

function canRefreshGreeting(message: AnyRecord | null | undefined) {
    return message?.mes && !state.chat_metadata?.tainted && !state.chat_metadata?.greeting &&
        (state.chat.length === 0 || (state.chat.length === 1 && !state.chat[0]?.is_user && !state.chat[0]?.is_system));
}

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

async function submitLegacyCharacterCreate(
    formData: FormData,
    { headers, avatarUpload, draftTagIds }: { headers: HeadersInit; avatarUpload: AnyRecord | null | undefined; draftTagIds: string[] },
) {
    if (String(getInputElement('character_name_pole')?.value ?? '').length === 0) {
        toastr.error(t`Name is required`);
        return;
    }
    if (state.is_send_press) {
        toastr.error(t`Cannot create characters while generating. Stop the request and try again.`, t`Creation aborted`);
        return;
    }
    try {
        let url = '/api/characters/create';

        if (avatarUpload?.crop != undefined) {
            url += `?crop=${encodeURIComponent(JSON.stringify(avatarUpload.crop))}`;
        }

        formData.delete('alternate_greetings');
        if (Array.isArray(state.create_save.alternate_greetings)) {
            for (const value of state.create_save.alternate_greetings) {
                formData.append('alternate_greetings', value);
            }
        }

        formData.append('extensions', JSON.stringify(state.create_save.extensions));

        const fetchResult = await fetch(url, {
            method: 'POST',
            headers: headers,
            body: formData,
            cache: 'no-cache',
        });

        if (!fetchResult.ok) {
            throw new Error('Fetch result is not ok');
        }

        const avatarId = await fetchResult.text();

        resetCharacterDraft();
        attachDraftWorldBooks(avatarId);

        const popupHeading = document.getElementById('character_popup-button-h3');
        if (popupHeading) popupHeading.textContent = 'Create character';

        if (state.create_save.avatar === avatarUpload) state.create_save.avatar = null;

        let oldSelectedChar: string | null = null;
        if (state.this_chid !== undefined) {
            oldSelectedChar = state.characters[state.this_chid]?.avatar ?? null;
        }

        assignTagIdsToAvatar(avatarId, draftTagIds);
        await getCharacters();

        select_rm_info('char_create', avatarId, oldSelectedChar);
    } catch (error) {
        console.error('Error creating character', error);
        toastr.error(t`Failed to create character`);
    }
}

async function submitLegacyCharacterEdit(
    formData: FormData,
    {
        headers,
        avatarUpload,
        formVersion,
        isCurrentEdit,
        isNewChat,
    }: {
        headers: HeadersInit;
        avatarUpload: AnyRecord | null | undefined;
        formVersion: { avatar: string; version: string | undefined };
        isCurrentEdit: () => boolean;
        isNewChat: boolean;
    },
) {
    try {
        if (formVersion.avatar !== formData.get('avatar_url') || typeof formVersion.version !== 'string' || !formVersion.version) {
            throw new Error('Character form version unavailable; reload before saving');
        }
        formData.set('expected_card_json', formVersion.version);
        let url = '/api/characters/edit';

        if (avatarUpload?.crop != undefined) {
            url += `?crop=${encodeURIComponent(JSON.stringify(avatarUpload.crop))}`;
        }

        formData.delete('alternate_greetings');
        const storedChid = document.querySelector<HTMLElement>('.open_alternate_greetings')?.dataset.chid;
        const chidIndex = storedChid === '-1' ? -1 : storedChid ? Number(storedChid) : NaN;
        if (state.characters[chidIndex] && Array.isArray(state.characters[chidIndex]?.data?.alternate_greetings)) {
            for (const value of state.characters[chidIndex].data.alternate_greetings) {
                formData.append('alternate_greetings', value);
            }
        }

        const fetchResult = await fetch(url, {
            method: 'POST',
            headers: headers,
            body: formData,
            cache: 'no-cache',
        });

        if (!fetchResult.ok) {
            if (fetchResult.status === 409) toastr.error(t`This character changed elsewhere. Your draft has been kept; copy your changes before reloading.`);
            throw new Error('Fetch result is not ok');
        }
        const { canonical_card_version } = await fetchResult.json();
        const editedAvatarValue = toSafeString(formData.get('avatar_url') || '');
        acknowledgeLegacyCharacterWrite(editedAvatarValue, formVersion.version, canonical_card_version);

        if (!shouldRefreshCharacterAfterEdit(state.characters, editedAvatarValue)) {
            return;
        }

        await getOneCharacter(editedAvatarValue);
        if (!isCurrentEdit()) return;
        state.favsToHotswap();

        document.getElementById('create_button')?.setAttribute('value', 'Save');
        await emitCharacterEvent('CHARACTER_EDITED', { detail: { id: state.this_chid, character: state.characters[state.this_chid] } });
        if (!isCurrentEdit()) return;

        const message = getFirstMessage(undefined, { recordGreetingIdentity: hasKnownGreetingIdentity(state.chat) });
        if (!isNewChat && canRefreshGreeting(message)) {
            state.chat.splice(0, state.chat.length, message);
            const messageId = (state.chat.length - 1);
            await emitCharacterEvent('MESSAGE_RECEIVED', messageId, 'first_message');
            if (!isCurrentEdit()) return;
            await clearChat();
            if (!isCurrentEdit()) return;
            await printMessages();
            if (!isCurrentEdit()) return;
            await emitCharacterEvent('CHARACTER_MESSAGE_RENDERED', messageId, 'first_message');
            if (!isCurrentEdit()) return;
            await saveChatConditional();
        }
        return true;
    } catch (error) {
        workspaceDiagnostics.operationFailed('Save character', error);
        toastr.error(t`Something went wrong while saving the character, or the image file provided was in an invalid format. Double check that the image is not a webp.`);
    }
}

/**
 * Creates or edits a character based on the form data.
 */
export async function createOrEditCharacter(e?: Event, replacementAvatar?: { file: File; crop: unknown }) {
    if (!state.settingsReady) {
        console.warn('Settings not ready, aborting character creation/editing.');
        return;
    }

    const draftTagIds = getDraftTagIds();
    const infoAvatar = document.getElementById('rm_info_avatar');
    if (infoAvatar) infoAvatar.innerHTML = '';
    const formElement = document.getElementById('form_create');
    const isValidForm = formElement && (
        (typeof HTMLFormElement === 'function' && formElement instanceof HTMLFormElement)
        || (typeof HTMLFormElement === 'undefined' && (formElement.tagName === 'FORM' || typeof formElement.getAttribute === 'function'))
    );
    if (formElement && !isValidForm) {
        console.warn('Expected #form_create to be an HTMLFormElement, aborting character save.');
        return;
    }
    const form = isValidForm ? (formElement as HTMLFormElement) : null;
    const formData = new FormData(form || undefined);
    const formVersion = getLegacyFormVersion();
    const editTarget = {
        id: String(state.this_chid), avatar: formData.get('avatar_url'),
        identity: getCharacterWorldDraftIdentity?.(),
        chat: state.chat, metadata: state.chat_metadata,
    };
    const isCurrentEdit = () => String(state.this_chid) === editTarget.id
        && state.characters[state.this_chid]?.avatar === editTarget.avatar
        && getCharacterWorldDraftIdentity?.() === editTarget.identity
        && state.chat === editTarget.chat && state.chat_metadata === editTarget.metadata;
    const creating = form?.getAttribute('actiontype') === 'createcharacter';
    const avatarUpload = creating ? state.create_save.avatar : replacementAvatar;
    const finishSave = beginCharacterSave(creating ? '' : toSafeString(formData.get('avatar_url') || ''));
    if (!finishSave) return;
    try {
        formData.set('fav', String(state.fav_ch_checked));
        const isNewChat = e instanceof CustomEvent && e.type === 'newChat';

        const rawFile = avatarUpload?.file;
        if (rawFile instanceof File) {
            const convertedFile = await ensureImageFormatSupported(rawFile);
            formData.set('avatar', convertedFile);
        }
        if (replacementAvatar && !isCurrentEdit()) return;

        const headers = getRequestHeaders({ omitContentType: true });

        if (creating) {
            return await submitLegacyCharacterCreate(formData, { headers, avatarUpload, draftTagIds });
        }
        return await submitLegacyCharacterEdit(formData, { headers, avatarUpload, formVersion, isCurrentEdit, isNewChat });
    } finally {
        finishSave();
    }
}
