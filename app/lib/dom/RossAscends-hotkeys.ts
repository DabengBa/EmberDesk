export interface WorkspaceHotkeyDeps {
    document: Document;
    isMobile: () => boolean;
    isVisible: (element: Element | null) => boolean;
    drawerService: { handleEscape: (group: string) => boolean };
    toastr: { warning: (message: string) => unknown };
    runDialoguePopupCommand: (command: string) => unknown;
    runHistoryRowCommand: (command: string) => unknown;
    getWorkspaceBulkDeleteController: () => { finish: () => unknown };
    scrollChatTo: (chat: HTMLElement, top: number) => unknown;
    Popup: { util: { isPopupOpen: () => boolean } };
    hotkeyTargets: { dialogue_popup_input: Element | null };
    console?: Console;
}

/**
 * Workspace hotkey dispatcher. Keeps legacy panel Escape order unchanged.
 */
export async function processWorkspaceHotkeys(event: KeyboardEvent, deps: WorkspaceHotkeyDeps): Promise<void> {
    const {
        document, isMobile, isVisible, drawerService, toastr, runDialoguePopupCommand,
        runHistoryRowCommand, getWorkspaceBulkDeleteController, scrollChatTo, Popup,
        hotkeyTargets,
    } = deps;

    if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
    if (Popup.util.isPopupOpen()) return;

    if (document.activeElement == hotkeyTargets.dialogue_popup_input && !isMobile()) {
        if (!event.shiftKey && !event.ctrlKey && event.key == 'Enter') {
            event.preventDefault();
            runDialoguePopupCommand('confirmDialoguePopup');
            return;
        }
    }

    if (event.shiftKey && event.ctrlKey && event.key == 'ArrowUp') {
        event.preventDefault();
        const contextLine = document.querySelector('.lastInContext');
        const chat = document.getElementById('chat');
        if (contextLine) {
            if (chat) scrollChatTo(chat, contextLine.getBoundingClientRect().top - chat.getBoundingClientRect().top + chat.scrollTop);
        } else {
            toastr.warning('Context line not found, send a message first!');
        }
        return;
    }

    if (event.shiftKey && event.ctrlKey && event.key == 'ArrowDown') {
        event.preventDefault();
        const chat = document.getElementById('chat');
        if (chat) scrollChatTo(chat, chat.scrollHeight);
        return;
    }

    if (event.key == 'Escape') {
        if (isVisible(document.getElementById('dialogue_popup'))) {
            if (isVisible(document.getElementById('dialogue_popup_cancel'))) {
                runDialoguePopupCommand('cancelDialoguePopup');
            } else {
                runDialoguePopupCommand('confirmDialoguePopup');
            }
            return;
        }

        if (isVisible(document.getElementById('select_chat_popup'))) {
            runHistoryRowCommand('close');
            return;
        }

        if (isVisible(document.getElementById('character_popup'))) {
            document.getElementById('character_cross')?.click();
            return;
        }

        const cancelDelete = document.getElementById('dialogue_del_mes_cancel') as HTMLButtonElement | null;
        if (isVisible(cancelDelete)) {
            if (cancelDelete && !cancelDelete.disabled) getWorkspaceBulkDeleteController().finish();
            return;
        }

        if (drawerService.handleEscape('primary')) return;
        if (drawerService.handleEscape('world')) return;

        const movingDivs = Array.from(document.querySelectorAll('#movingDivs > div')).reverse();
        for (const div of movingDivs) {
            if (isVisible(div)) {
                div.querySelectorAll<HTMLElement>('.floating_panel_close, .dragClose').forEach(button => button.click());
                return;
            }
        }

        if (drawerService.handleEscape('right')) return;
        if (Array.from(document.querySelectorAll('.draggable')).some(isVisible)) {
            document.querySelector('.draggable')?.remove();
            return;
        }
    }
}
