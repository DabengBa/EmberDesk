import toastr from '../notifications.ts';
import { eventSource, event_types } from '../events.ts';
import { getDeclarativePopupPanelsActivation, isDeclarativePopupPanelsActivationCurrent } from '../workspace/popup-panels.ts';
import { requireCharacterTagsShellContext } from './shell-context.ts';
import { characterTagsService } from './core.ts';
import { createTagManagementRuntime } from './management.ts';
import { loadFilterStatesForContext } from './filters.ts';

export function applyTagsOnCharacterSelect(_chid: any = null): void {
    // The legacy authoring form is hidden; React owns the visible editor.
}

let colorPickerScript: Promise<unknown> | undefined;

export async function onViewTagsListClick(): Promise<void> {
    const activation = getDeclarativePopupPanelsActivation();
    colorPickerScript ??= import('./tag-color-picker.ts')
        .catch(error => { colorPickerScript = undefined; throw error; });
    try {
        await colorPickerScript;
    } catch (error) {
        console.error('Tag color picker failed to load', error);
        const message = error && typeof error === 'object' && 'message' in error && (error as { message?: unknown }).message != null
            ? String((error as { message: unknown }).message)
            : String(error);
        toastr.error(message);
        return;
    }
    const html = document.createElement('div');
    html.id = 'tag_view_list';
    const tagManagementHost = document.createElement('div');
    html.append(tagManagementHost);
    const workspacePanels = await import('../../workspace-panels.tsx');
    if (!isDeclarativePopupPanelsActivationCurrent(activation)) return;
    let cleanup: (() => void) | undefined;
    try {
        const { Popup, POPUP_TYPE } = requireCharacterTagsShellContext();
        const popup = new Popup(html, POPUP_TYPE.TEXT, null, { allowVerticalScrolling: true, wide: true, large: true });

        cleanup = workspacePanels.publishTagManagementProps(tagManagementHost, { runtime: createTagManagementRuntime() }, () => { void popup.completeCancelled(); });
        await popup.show();
    } finally {
        cleanup?.();
    }
}

function copyTags(data: { oldAvatar: string; newAvatar: string }): void {
    characterTagsService.copyKey(data.oldAvatar, data.newAvatar);
}

function restoreSavedTagFilters(): void {
    try {
        loadFilterStatesForContext(requireCharacterTagsShellContext().state.entitiesFilter, 'CharacterList');
    } catch (e) {
        console.warn('Failed to restore actionable filter states from account storage', e);
    }
}

export function initTags(): void {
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
