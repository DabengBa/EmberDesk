import {
    ensureImageFormatSupported,
    getDraftTagIds,
    getCharacterWorldDraftIdentity,
    getRequestHeaders,
    state,
} from './character-lifecycle-context.js';
import { beginCharacterSave, getLegacyFormVersion, submitLegacyCharacterCreate, submitLegacyCharacterEdit } from './character-lifecycle-legacy-write.js';

/**
 * Creates or edits a character based on the form data.
 * @param {Event} [e] Event that triggered the function call.
 * @param {{file: File, crop: unknown}} [replacementAvatar] Confirmed avatar for this edit only.
 */
export async function createOrEditCharacter(e, replacementAvatar) {
    if (!state.settingsReady) {
        console.warn('Settings not ready, aborting character creation/editing.');
        return;
    }

    const draftTagIds = getDraftTagIds();
    const infoAvatar = document.getElementById('rm_info_avatar');
    if (infoAvatar) infoAvatar.innerHTML = '';
    const form = /** @type {HTMLFormElement} */ (document.getElementById('form_create'));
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
    const finishSave = beginCharacterSave(creating ? '' : String(formData.get('avatar_url') || ''));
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
