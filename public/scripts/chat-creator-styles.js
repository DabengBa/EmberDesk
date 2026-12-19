import { DOMPurify } from '/react/login/workspace/foundation.js';
import { t } from '/react/login/workspace/foundation.js';
import { renderTemplateAsync } from '/react/login/workspace/foundation.js';
import { callGenericPopup, POPUP_RESULT, POPUP_TYPE } from './popup.js';
import { runCharacterNavigation } from '/react/login/workspace/character-lifecycle.js';
import { characters, this_chid } from '/react/login/workspace/characters.js';
import { getCurrentEntityId, getStyleContentsFromMarkdown, StylesPreference } from '/react/login/workspace/prompt-runtime.js';

export async function openGlobalStylesPreferenceDialog() {
    const entityId = getCurrentEntityId();
    const preference = new StylesPreference(entityId);
    const currentValue = preference.get();
    const container = document.createElement('div');
    container.innerHTML = DOMPurify.sanitize((await renderTemplateAsync('globalStylesPreference')) ?? '');
    const template = container.firstElementChild ?? container;
    for (const radio of template.querySelectorAll('input[name="global_styles_preference"]')) {
        radio.addEventListener('change', function () {
            const allowed = this.id === 'global_styles_allowed';
            preference.set(allowed);
            runCharacterNavigation('current');
            setGlobalStylesButtonClass(allowed);
        });
    }
    const currentPreferenceRadio = template.querySelector(currentValue ? '#global_styles_allowed' : '#global_styles_forbidden');
    if (currentPreferenceRadio) currentPreferenceRadio.checked = true;
    await callGenericPopup(template, POPUP_TYPE.TEXT, '', { wide: false, large: false, okButton: t`Done` });
    const newValue = preference.get();
    if (newValue !== currentValue) {
        runCharacterNavigation('current');
        setGlobalStylesButtonClass(newValue);
    }
}

export async function checkForCreatorNotesStyles() {
    if (this_chid === undefined) return;
    const notes = characters[this_chid].data?.creator_notes || characters[this_chid].creatorcomment;
    const avatarId = characters[this_chid].avatar;
    const styleContents = getStyleContentsFromMarkdown(notes);
    if (!styleContents) {
        setGlobalStylesButtonClass(null);
        return;
    }
    const preference = new StylesPreference(avatarId);
    if (!preference.exists()) {
        const container = document.createElement('div');
        container.innerHTML = DOMPurify.sanitize((await renderTemplateAsync('globalStylesPopup')) ?? '');
        const template = container.firstElementChild ?? container;
        const preview = template.querySelector('textarea');
        if (preview) preview.value = styleContents;
        const confirmResult = await callGenericPopup(template, POPUP_TYPE.TEXT, '', {
            wide: false, large: false, okButton: false, cancelButton: false,
            customButtons: [
                { text: t`Just to Creator's Notes`, result: POPUP_RESULT.AFFIRMATIVE },
                { text: t`Apply to the entire app`, result: POPUP_RESULT.CUSTOM1 },
            ],
        });
        switch (confirmResult) {
            case POPUP_RESULT.AFFIRMATIVE:
            case POPUP_RESULT.CANCELLED:
                preference.set(false);
                break;
            case POPUP_RESULT.CUSTOM1:
                preference.set(true);
                break;
        }
        runCharacterNavigation('current');
    }
    setGlobalStylesButtonClass(preference.get());
}

function setGlobalStylesButtonClass(state) {
    const button = document.getElementById('creators_note_styles_button');
    button?.classList.toggle('empty', state === null);
    button?.classList.toggle('allowed', state === true);
    button?.classList.toggle('forbidden', state === false);
}
