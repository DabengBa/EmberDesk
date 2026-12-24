import { characterControlDefaultDisplay, characterControlDisplay, renderCreatorNotesFragment, state, timestampToMoment, updateFavButtonState, getThumbnailUrl } from './character-lifecycle-context.ts';
import { toSafeString } from '../utils/string.ts';

export function setCharacterSelectionVisibility(selector: string, visible: boolean) {
    if (typeof document === 'undefined' || !document) return;
    const elements = Array.from(document.querySelectorAll(selector)) as HTMLElement[];
    const values: Array<string | null | undefined> = [];
    for (let index = 0; index < elements.length; index++) {
        const element = elements[index];
        const display = element.style.display;
        if (!visible) {
            if (display !== 'none') {
                characterControlDisplay.set(element, display);
                values[index] = 'none';
            }
            continue;
        }
        if (display === 'none') {
            values[index] = characterControlDisplay.get(element) || null;
            if (!values[index]) element.style.display = '';
        }
        const defaultView = element.ownerDocument?.defaultView;
        if (element.style.display === '' && element.isConnected && defaultView?.getComputedStyle(element).display === 'none') {
            const name = element.nodeName;
            if (!characterControlDefaultDisplay.has(name)) {
                const body = element.ownerDocument.body;
                const sample = body.appendChild(element.ownerDocument.createElement(name));
                const defaultDisplay = defaultView.getComputedStyle(sample).display;
                body.removeChild(sample);
                characterControlDefaultDisplay.set(name, defaultDisplay === 'none' ? 'block' : defaultDisplay);
            }
            values[index] = characterControlDefaultDisplay.get(name);
        }
    }
    elements.forEach((element, index) => {
        if (values[index] != null) element.style.display = String(values[index]);
    });
}

export function syncCharacterForm(character: Record<string, any>) {
    if (typeof document === 'undefined' || !document) return;
    for (const id of ['delete_button', 'export_button', 'world_button']) {
        const button = document.getElementById(id);
        if (button) button.style.display = 'flex';
    }

    const backButton = document.getElementById('rm_button_back');
    if (backButton) backButton.style.display = 'none';
    document.getElementById('create_button')?.setAttribute('value', 'Save');
    setCharacterSelectionVisibility('#dupe_button', true);
    const createButtonLabel = document.getElementById('create_button_label');
    if (createButtonLabel) createButtonLabel.style.display = 'none';
    setCharacterSelectionVisibility('.character-detail-edit-action', true);

    setCharacterSelectionVisibility('#set_chat_character_settings', true);
    if (character.name !== undefined) {
        for (const heading of document.getElementById('rm_button_selected_ch')?.querySelectorAll(':scope > h2') ?? []) {
            heading.textContent = character.name ?? '';
        }
    }

    const setMirrorValue = (id: string, value: unknown) => {
        const field = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
        if (field) field.value = value == null ? '' : toSafeString(value);
    };

    const popupHeading = document.getElementById('character_popup-button-h3');
    if (popupHeading && character.name !== undefined) popupHeading.textContent = character.name ?? '';
    setMirrorValue('character_name_pole', character.name);
    setMirrorValue('description_textarea', character.description);
    setMirrorValue('character_world', character.data?.extensions?.world || '');
    setMirrorValue('creator_notes_textarea', character.data?.creator_notes || character.creatorcomment);
    const creatorNotesSpoiler = document.getElementById('creator_notes_spoiler');
    creatorNotesSpoiler?.replaceChildren(renderCreatorNotesFragment(character.data?.creator_notes || character.creatorcomment, character.avatar));
    setMirrorValue('system_prompt_textarea', character.data?.system_prompt || '');
    setMirrorValue('post_history_instructions_textarea', character.data?.post_history_instructions || '');
    setMirrorValue('tags_textarea', Array.isArray(character.data?.tags) ? character.data.tags.join(', ') : '');
    setMirrorValue('creator_textarea', character.data?.creator);
    setMirrorValue('character_version_textarea', character.data?.character_version || '');
    setMirrorValue('firstmessage_textarea', character.first_mes);
    setMirrorValue('scenario_pole', character.scenario);
    setMirrorValue('depth_prompt_prompt', character.data?.extensions?.depth_prompt?.prompt ?? '');
    setMirrorValue('depth_prompt_depth', character.data?.extensions?.depth_prompt?.depth ?? state.depth_prompt_depth_default);
    setMirrorValue('depth_prompt_role', character.data?.extensions?.depth_prompt?.role ?? state.depth_prompt_role_default);
    setMirrorValue('selected_chat_pole', character.chat);
    setMirrorValue('create_date_pole', timestampToMoment(character.create_date).toISOString());
    setMirrorValue('avatar_url_pole', character.avatar);
    setMirrorValue('chat_import_avatar_url', character.avatar);
    setMirrorValue('chat_import_character_name', character.name);
    setMirrorValue('character_json_data', character.json_data);

    updateFavButtonState(Boolean(character.fav || character.fav == 'true'));

    const avatarUrl = character.avatar != 'none' ? getThumbnailUrl('avatar', character.avatar) : state.default_avatar;
    const avatarPreview = document.getElementById('avatar_load_preview');
    if (avatarPreview && avatarUrl !== undefined) {
        if (avatarUrl === null) avatarPreview.removeAttribute('src');
        else avatarPreview.setAttribute('src', avatarUrl);
    }
}
