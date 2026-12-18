import toastr from '/react/login/workspace/notifications.js';
import { loadFileToDocument } from './utils.js';
import { eventSource, event_types } from '/react/login/workspace/foundation.js';
import { POPUP_TYPE, Popup } from './popup.js';
import { loadWorkspacePanelsModule } from './workspace-panels-react-bridge.js';
import { getDeclarativePopupPanelsActivation, isDeclarativePopupPanelsActivationCurrent } from '/react/login/workspace/popup-panels.js';
import { requireCharacterTagsShellContext } from './character-tags-shell-context.js';
import { characterTagsService } from './character-tags-core.js';
import { createTagManagementRuntime } from './character-tags-management.js';
import { loadFilterStatesForContext } from './character-tags-filters.js';

export function applyTagsOnCharacterSelect(_chid = null) {
    // The legacy authoring form is hidden; React owns the visible editor.
}

let colorPickerScript;

export async function onViewTagsListClick() {
    const activation = getDeclarativePopupPanelsActivation();
    colorPickerScript ??= loadFileToDocument('/scripts/tag-color-picker.js', 'js')
        .catch(error => { colorPickerScript = undefined; throw error; });
    try {
        await colorPickerScript;
    } catch (error) {
        console.error('Tag color picker failed to load', error);
        toastr.error(error.message);
        return;
    }
    const html = document.createElement('div');
    html.id = 'tag_view_list';
    const tagManagementHost = document.createElement('div');
    html.append(tagManagementHost);
    const workspacePanels = await loadWorkspacePanelsModule();
    if (!isDeclarativePopupPanelsActivationCurrent(activation)) return;
    let cleanup;
    try {
        const popup = new Popup(html, POPUP_TYPE.TEXT, null, { allowVerticalScrolling: true, wide: true, large: true });

        cleanup = workspacePanels.publishTagManagementProps(tagManagementHost, { runtime: createTagManagementRuntime() }, () => { void popup.completeCancelled(); });
        await popup.show();
    } finally {
        cleanup?.();
    }
}

function copyTags(data) {
    characterTagsService.copyKey(data.oldAvatar, data.newAvatar);
}

function restoreSavedTagFilters() {
    try {
        loadFilterStatesForContext(requireCharacterTagsShellContext().state.entitiesFilter, 'CharacterList');
    } catch (e) {
        console.warn('Failed to restore actionable filter states from account storage', e);
    }
}

export function initTags() {
    document.addEventListener('click', event => {
        if (!(event.target instanceof Element)) return;

        if (!event.target.closest('.tags_view')) return;
        event.preventDefault();
        void onViewTagsListClick();
    });
    eventSource.on(event_types.CHARACTER_DUPLICATED, copyTags);
    eventSource.makeFirst(event_types.CHAT_CHANGED, () => applyTagsOnCharacterSelect());

    restoreSavedTagFilters();
}
