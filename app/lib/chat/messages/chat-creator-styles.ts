import { DOMPurify } from '../../shared-libs.ts';
import { t } from '../../i18n/runtime.ts';
import { renderTemplateAsync } from '../../templates.ts';
import { getChatMessageUiPorts } from './ui-ports.ts';
import { runCharacterNavigation } from '../../characters/character-lifecycle-workspace.js';
import { characters, this_chid } from '../../characters/workspace-characters.ts';
import { getCurrentEntityId, getStyleContentsFromMarkdown, StylesPreference } from '../style-tags.ts';

export async function openGlobalStylesPreferenceDialog(): Promise<void> {
    const entityId = getCurrentEntityId();
    const preference = new StylesPreference(entityId);
    const currentValue = preference.get();
    const container = document.createElement('div');
    container.innerHTML = DOMPurify.sanitize((await renderTemplateAsync('globalStylesPreference')) ?? '');
    const template = container.firstElementChild ?? container;
    for (const radio of template.querySelectorAll('input[name="global_styles_preference"]')) {
        radio.addEventListener('change', function (this: HTMLInputElement) {
            const allowed = this.id === 'global_styles_allowed';
            preference.set(allowed);
            runCharacterNavigation('current');
            setGlobalStylesButtonClass(allowed);
        });
    }
    const currentPreferenceRadio = template.querySelector<HTMLInputElement>(currentValue ? '#global_styles_allowed' : '#global_styles_forbidden');
    if (currentPreferenceRadio) currentPreferenceRadio.checked = true;
    await getChatMessageUiPorts().callGenericPopup(template, getChatMessageUiPorts().POPUP_TYPE.TEXT, '', { wide: false, large: false, okButton: t`Done` });
    const newValue = preference.get();
    if (newValue !== currentValue) {
        runCharacterNavigation('current');
        setGlobalStylesButtonClass(newValue);
    }
}

export async function checkForCreatorNotesStyles(): Promise<void> {
    if (this_chid === undefined) return;
    const character = (characters as Record<string | number, any>)[this_chid];
    if (!character) return;
    const notes = character.data?.creator_notes || character.creatorcomment;
    const avatarId = character.avatar;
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
        const confirmResult = await getChatMessageUiPorts().callGenericPopup(template, getChatMessageUiPorts().POPUP_TYPE.TEXT, '', {
            wide: false, large: false, okButton: false, cancelButton: false,
            customButtons: [
                { text: t`Just to Creator's Notes`, result: getChatMessageUiPorts().POPUP_RESULT.AFFIRMATIVE },
                { text: t`Apply to the entire app`, result: getChatMessageUiPorts().POPUP_RESULT.CUSTOM1 },
            ],
        });
        switch (confirmResult) {
            case getChatMessageUiPorts().POPUP_RESULT.AFFIRMATIVE:
            case getChatMessageUiPorts().POPUP_RESULT.CANCELLED:
                preference.set(false);
                break;
            case getChatMessageUiPorts().POPUP_RESULT.CUSTOM1:
                preference.set(true);
                break;
        }
        runCharacterNavigation('current');
    }
    setGlobalStylesButtonClass(preference.get());
}

function setGlobalStylesButtonClass(state: boolean | null): void {
    const button = document.getElementById('creators_note_styles_button');
    button?.classList.toggle('empty', state === null);
    button?.classList.toggle('allowed', state === true);
    button?.classList.toggle('forbidden', state === false);
}
