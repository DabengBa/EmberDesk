import { useEffect } from 'react';
import type { MainChatCommands } from '../../compat/workspace-commands';
import type { MainChatSnapshot } from '../../stores/main-chat-store';
import { dispatchChatEditShortcut, isChatShortcutModalOpen } from '../../../public/scripts/chat-shortcut-edit-commands.js';

export function useMainChatHotkeys({ snapshot, commands }: { snapshot: MainChatSnapshot; commands?: MainChatCommands }) {
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            const composer = document.getElementById('send_textarea');
            const focusedComposer = composer instanceof HTMLTextAreaElement && document.activeElement === composer ? composer : null;
            const composerAtStart = focusedComposer?.selectionStart === 0 && focusedComposer.selectionEnd === 0;
            const composerValue = focusedComposer && event.target === focusedComposer ? focusedComposer.value : undefined;
            const fileInput = event.key === 'Enter' && event.ctrlKey && composerValue !== undefined
                ? document.getElementById('file_form_input') : null;
            const attachmentPending = fileInput instanceof HTMLInputElement && Boolean(fileInput.files?.length);
            const modalOpen = isChatShortcutModalOpen(document);
            const handled = dispatchChatEditShortcut({ event, snapshot, commands, modalOpen, composerAtStart, composerValue, attachmentPending });
            if (handled && event.key === 'Enter' && composer instanceof HTMLTextAreaElement) composer.focus();
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [snapshot, commands]);
}
