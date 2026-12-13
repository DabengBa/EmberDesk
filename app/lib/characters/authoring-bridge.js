import {
    characters,
    this_chid,
    create_save,
    getThumbnailUrl,
    getCurrentChatId,
} from '/react/login/workspace/characters.js';
import { world_info, world_names } from '/scripts/world-info.js';
import { power_user } from '/scripts/power-user.js';
import { getCharaFilename } from '/scripts/utils.js';
import {
    createCharacterAuthoringDraft,
    createCharacterAuthoringDraftFromCreateState,
    getCharacterAuthoringDirtyFields,
} from '/scripts/character-authoring.js';
import { isCharacterExternalMediaAllowed } from '/scripts/external-media-policy.js';
import { getCharacterFileOperations } from '/scripts/character-lifecycle-service.js';
import { chat_metadata, getChatMetadataSession } from '/react/login/workspace/chat-state.js';

export function getCurrentCharacterAuthoringMode() {
    return document.getElementById('form_create')?.getAttribute('actiontype') === 'editcharacter' ? 'edit' : 'create';
}

export function getCurrentCharacterAuthoringSource() {
    return getCurrentCharacterAuthoringMode() === 'edit' && this_chid !== undefined && characters[this_chid]
        ? characters[this_chid]
        : null;
}

export function hideLegacyCharacterAuthoringEditor(hidden) {
    const form = document.getElementById('form_create');
    if (!(form instanceof HTMLElement)) {
        return;
    }

    form.hidden = hidden;
    form.setAttribute('aria-hidden', hidden ? 'true' : 'false');
    form.dataset.legacyCharacterAuthoringHiddenByReact = hidden ? 'true' : 'false';
}

export function getCharacterAuthoringReactBridgeState(stateOverrides = {}) {
    const mode = getCurrentCharacterAuthoringMode();
    const sourceCharacter = getCurrentCharacterAuthoringSource();
    const sourceDraft = mode === 'edit'
        ? createCharacterAuthoringDraft(sourceCharacter ?? {}, { mode })
        : createCharacterAuthoringDraftFromCreateState(create_save, { mode });
    const draft = stateOverrides?.draft && typeof stateOverrides.draft === 'object'
        ? createCharacterAuthoringDraft(stateOverrides.draft, { mode })
        : sourceDraft;
    const title = draft.name.trim() || String(document.getElementById('character_popup-button-h3')?.textContent || '').trim();

    return {
        mode,
        title: title || (mode === 'edit' ? 'Character Authoring' : 'New Character'),
        subtitle: 'Character draft',
        dirty: getCharacterAuthoringDirtyFields(sourceDraft, draft).length > 0,
        draft,
        externalMediaAllowed: mode === 'edit' && isCharacterExternalMediaAllowed(power_user, sourceCharacter?.avatar, sourceCharacter?.canonical_id),
        avatarUrl: mode === 'create' ? create_save.avatar?.preview ?? '' : draft.avatar ? getThumbnailUrl('avatar', draft.avatar) : '',
        tokenSummary: {
            total: String(document.getElementById('result_info_total_tokens')?.textContent || '').trim(),
            permanent: String(document.getElementById('result_info_permanent_tokens')?.textContent || '').trim(),
        },
        unsupportedFields: Array.isArray(draft.unsupportedFields) ? [...draft.unsupportedFields] : [],
        managementActions: getCharacterManagementDropdownActions(),
        worldNames: Array.isArray(world_names) ? [...world_names] : [],
        auxWorldNames: getAuthoringAuxWorldNames(mode),
    };
}

/**
 * Auxiliary world books for the character being authored. Edit mode reads
 * world_info.charLore (keyed by the avatar-derived file name); create mode
 * reads the pending create_save.extra_books.
 */
function getAuthoringAuxWorldNames(mode) {
    if (mode === 'edit') {
        const fileName = this_chid !== undefined ? getCharaFilename(this_chid) : '';
        const entry = world_info?.charLore?.find(e => e.name === fileName);
        return Array.isArray(entry?.extraBooks) ? [...entry.extraBooks] : [];
    }
    return Array.isArray(create_save?.extra_books) ? [...create_save.extra_books] : [];
}

/**
 * Projects the live #char-management-dropdown options (including extension-injected
 * entries) into the React "More" action menu. The hidden select stays the
 * compatibility host; this only reads its options.
 */
function getCharacterManagementDropdownActions() {
    const dropdown = document.getElementById('char-management-dropdown');
    if (!(dropdown instanceof HTMLSelectElement)) {
        return [];
    }
    return Array.from(dropdown.options)
        // React owns the advanced fields; projecting the legacy advanced
        // editor would expose a second visible editing surface for them.
        .filter(option => option instanceof HTMLOptionElement && option.id)
        .map(option => ({
            id: option.id,
            label: option.textContent?.trim() || option.id,
            danger: option.classList.contains('red_button'),
            editAction: option.classList.contains('character-detail-edit-action'),
        }));
}

export function openCharacterFilePicker() {
    getCharacterFileOperations().openCharacterFilePicker();
}

export function getCharacterCardTarget() {
    return { avatar: characters[this_chid]?.avatar, chat: getCurrentChatId(), session: getChatMetadataSession(chat_metadata) };
}

export async function chooseCharacterReplacement(target, source) {
    return await getCharacterFileOperations().chooseCharacterReplacement(target, source);
}
