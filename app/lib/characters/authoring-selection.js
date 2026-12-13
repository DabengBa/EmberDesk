import toastr from '/scripts/notifications.js';
import { DOMPurify } from '/lib.js';
import { characters, create_save } from '/react/login/workspace/characters.js';
import { checkEmbeddedWorld, setWorldInfoButtonClass } from '/scripts/world-info.js';
import { accountStorage } from '/scripts/util/AccountStorage.js';
import { flashHighlight, waitUntilCondition } from '/scripts/utils.js';
import { formatCreatorNotes } from '/scripts/chats.js';
import { t } from '/scripts/i18n.js';
import { default_avatar } from '/scripts/constants.js';
import { createCharacterListEntitySnapshot } from '/scripts/character-list-render-state.js';
import { selectRightMenuWithAnimation, setCharacterSelectionVisibility } from '/scripts/character-lifecycle-service.js';
import {
    getEntitiesList,
    per_page_default,
    requestCharacterListPage,
    importFlashTimeout,
    writeImportFlashTimeout,
    writeCurrentCharacterListEntitySnapshot,
} from './library-runtime.js';
import { writeFavChChecked, setMenuType, setCharacterId } from './lifecycle-ports.js';

export function select_rm_info(type, charId, previousCharId = null) {
    if (!type) {
        toastr.error(t`Invalid process (no 'type')`);
        return;
    }
    const displayName = String(charId).replace('.png', '');

    if (type === 'char_delete') {
        toastr.warning(t`Character Deleted: ${displayName}`);
    }
    if (type === 'char_create') {
        toastr.success(t`Character Created: ${displayName}`);
    }
    if (type === 'char_import') {
        toastr.success(t`Character Imported: ${displayName}`);
    }

    selectRightMenuWithAnimation('rm_characters_block');

    // Set a timeout so multiple flashes don't overlap
    clearTimeout(importFlashTimeout);
    writeImportFlashTimeout(setTimeout(function () {
        if (type === 'char_import' || type === 'char_create' || type === 'char_import_no_toast') {
            // Find the page at which the character is located
            const avatarFileName = charId;
            const charData = getEntitiesList({ doFilter: true });
            const charIndex = charData.findIndex((x) => x?.item?.avatar?.startsWith(avatarFileName));

            if (charIndex === -1) {
                return;
            }

            try {
                const perPage = Number(accountStorage.getItem('Characters_PerPage')) || per_page_default;
                const page = Math.floor(charIndex / perPage) + 1;
                const selector = `#rm_print_characters_block [title*="${avatarFileName}"]`;
                // Rebuild the page entities via the React pager path and refresh the cached snapshot,
                // so the waitUntilCondition poll sees the row once rendering completes.
                writeCurrentCharacterListEntitySnapshot(createCharacterListEntitySnapshot(charData));
                void requestCharacterListPage(page);

                waitUntilCondition(() => document.querySelector(selector) !== null).then(() => {
                    const elements = [...new Set(Array.from(document.querySelectorAll(selector), match => match.parentElement).filter(Boolean))];

                    if (elements.length === 0) {
                        return;
                    }

                    const firstParent = elements[0].parentElement;
                    if (!firstParent) return;
                    const scrollOffset = elements[0].getBoundingClientRect().top - firstParent.getBoundingClientRect().top;
                    const parents = new Set(elements.map(element => element.parentElement).filter(Boolean));
                    for (const parent of parents) parent.scrollTop = scrollOffset;
                    for (const element of elements) flashHighlight(element, 5000);
                });
            } catch (e) {
                console.error(e);
            }
        }
    }, 250));

    if (previousCharId) {
        const newId = characters.findIndex((x) => x.avatar == previousCharId);
        if (newId >= 0) {
            setCharacterId(newId);
        }
    }
}

/**
 * Selects the right menu for creating a new character.
 * @param {object} [options] Options for the switch
 * @param {boolean} [options.switchMenu=true] Whether to switch the menu
 */
export function select_rm_create({ switchMenu = true } = {}) {
    if (switchMenu) {
        setMenuType('create');
    }


    if (switchMenu) {
        selectRightMenuWithAnimation('rm_ch_create_block');
    }

    setCharacterSelectionVisibility('#set_chat_character_settings', false);
    for (const id of ['delete_button_div', 'delete_button', 'export_button', 'world_button']) {
        const element = document.getElementById(id);
        if (element) element.style.display = 'none';
    }
    const createLabel = document.getElementById('create_button_label');
    if (createLabel) createLabel.style.display = '';
    document.getElementById('create_button')?.setAttribute('value', 'Create');
    setCharacterSelectionVisibility('#dupe_button', false);
    setCharacterSelectionVisibility('.character-detail-edit-action', false);

    //create text poles
    for (const id of ['rm_button_back', 'character_import_button']) {
        const element = document.getElementById(id);
        if (element) element.style.display = '';
    }
    const title = document.getElementById('character_popup-button-h3');
    if (title) title.textContent = 'Create character';
    const setCreateMirrorValues = values => {
        for (const [id, value] of Object.entries(values)) {
            const element = document.getElementById(id);
            if (element) element.value = String(value ?? '');
        }
    };
    setCreateMirrorValues({
        character_name_pole: create_save.name, description_textarea: create_save.description,
        character_world: create_save.world, creator_notes_textarea: create_save.creator_notes,
    });
    const notes = document.getElementById('creator_notes_spoiler');
    // CSS was already scoped by formatCreatorNotes; preserve its style elements
    // while sanitizing the resulting HTML at the final insertion boundary.
    if (notes) notes.innerHTML = DOMPurify.sanitize(formatCreatorNotes(create_save.creator_notes, ''), { ADD_TAGS: ['style'], FORCE_BODY: true });
    setCreateMirrorValues({
        post_history_instructions_textarea: create_save.post_history_instructions, system_prompt_textarea: create_save.system_prompt,
        tags_textarea: create_save.tags, creator_textarea: create_save.creator, character_version_textarea: create_save.character_version,
        firstmessage_textarea: create_save.first_message, scenario_pole: create_save.scenario,
        depth_prompt_prompt: create_save.depth_prompt_prompt, depth_prompt_depth: create_save.depth_prompt_depth,
        depth_prompt_role: create_save.depth_prompt_role, character_json_data: '',
    });
    const avatar = document.getElementById('avatar_div');
    if (avatar) avatar.style.display = 'flex';
    document.getElementById('avatar_load_preview')?.setAttribute('src', create_save.avatar?.preview ?? default_avatar);
    const rename = document.getElementById('renameCharButton');
    if (rename) rename.style.display = 'none';
    document.getElementById('name_div')?.classList.remove('displayNone');
    document.getElementById('name_div')?.classList.add('displayBlock');
    document.querySelectorAll('.open_alternate_greetings').forEach(control => { control.dataset.chid = '-1'; });
    const worldControl = document.getElementById('set_character_world');
    if (worldControl) worldControl.dataset.chid = '-1';
    setWorldInfoButtonClass(undefined, !!create_save.world);
    updateFavButtonState(false);
    checkEmbeddedWorld();

    document.getElementById('form_create')?.setAttribute('actiontype', 'createcharacter');
    setCharacterSelectionVisibility('.form_create_bottom_buttons_block .chat_lorebook_button', false);
}

/**
 * Updates the state of the favorite button based on the provided state.
 * @param {boolean} state Whether the favorite button should be on or off.
 */
export function updateFavButtonState(state) {
    // Update global state of the flag
    writeFavChChecked(state);
    const checkbox = /** @type {HTMLInputElement|null} */ (document.getElementById('fav_checkbox'));
    if (checkbox) checkbox.checked = Boolean(state);
    const button = document.getElementById('favorite_button');
    if (button) {
        // jQuery toggleClass(name, nonBoolean) toggles rather than forcing.
        if (typeof state === 'boolean') button.classList.toggle('fav_on', state);
        else button.classList.toggle('fav_on');
        button.classList.toggle('fav_off', !state);
    }
}
