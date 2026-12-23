import { useHotkeys } from '@tanstack/react-hotkeys';
import { appHotkeys } from '../../lib/hotkeys/app-hotkeys';
import type { MainChatCommands } from '../../lib/workspace/commands';
import type { MainChatSnapshot } from '../../stores/chat-store';
import { isChatShortcutModalOpen } from '../../lib/chat/messages/chat-shortcut-edit-commands.ts';

const ACTIVE_GENERATION_PHASES = new Set([
    'connecting',
    'streaming',
    'recovering',
    'recoveringPrimary',
    'recoveringFallback',
]);

function getComposerContext(event: KeyboardEvent) {
    const composer = document.getElementById('send_textarea');
    const focusedComposer = composer instanceof HTMLTextAreaElement && document.activeElement === composer ? composer : null;
    const composerAtStart = focusedComposer?.selectionStart === 0 && focusedComposer.selectionEnd === 0;
    const composerValue = focusedComposer && event.target === focusedComposer ? focusedComposer.value : undefined;
    return { composer, focusedComposer, composerAtStart, composerValue };
}

function getEditingMessages(snapshot: MainChatSnapshot) {
    return snapshot.orderedMessageIds
        .map(id => snapshot.messagesById[id])
        .filter((message): message is NonNullable<typeof message> => Boolean(message?.editing || message?.reasoningEditing));
}

export function useMainChatHotkeys({ snapshot, commands }: { snapshot: MainChatSnapshot; commands?: MainChatCommands }) {
    const startEditTarget = (event: KeyboardEvent, userOnly: boolean) => {
        if (isChatShortcutModalOpen(document) || event.defaultPrevented || event.repeat) return;
        if (getEditingMessages(snapshot).length > 0) return;
        const { composerAtStart } = getComposerContext(event);
        const targetEl = event.target instanceof HTMLTextAreaElement && event.target.id === 'send_textarea' ? event.target : null;
        const composerFocused = targetEl ? composerAtStart : snapshot.composer?.focused;
        const arrowUpComposerValue = targetEl ? targetEl.value : snapshot.composer?.value;
        if (!composerAtStart || !composerFocused || arrowUpComposerValue !== '') return;

        const target = userOnly ? snapshot.lastUserMessageTarget : snapshot.lastMessageTarget;
        const editable = userOnly ? snapshot.lastUserMessageEditable : snapshot.lastMessageEditable;
        if (!target || editable === false || !commands?.loadMoreUntilMessage || !commands?.startMessageEdit) return;

        event.preventDefault();
        Promise.resolve(commands.loadMoreUntilMessage(target.id)).then(result => {
            if (result !== false) return commands.startMessageEdit?.(target.uid);
        }).catch(error => console.error('Could not start message editing from shortcut', error));
    };

    useHotkeys([
        {
            hotkey: appHotkeys['chat.commitOrSend'],
            callback: (event) => {
                if (isChatShortcutModalOpen(document) || event.defaultPrevented || event.repeat) return;
                const { composer, composerValue } = getComposerContext(event);
                const editing = getEditingMessages(snapshot);
                if (editing.length > 0) {
                    const message = editing.find(item => item.editing) ?? editing[0];
                    const command = message.editing ? commands?.commitMessageEdit : commands?.commitMessageReasoningEdit;
                    if (!message.uid || !command) return;
                    event.preventDefault();
                    void command(message.uid);
                    if (composer instanceof HTMLTextAreaElement) composer.focus();
                    return;
                }
                if (typeof composerValue === 'string' && commands?.triggerVisibleGeneration) {
                    const fileInput = document.getElementById('file_form_input');
                    const attachmentPending = fileInput instanceof HTMLInputElement && Boolean(fileInput.files?.length);
                    event.preventDefault();
                    const kind = composerValue.trim() || attachmentPending ? 'submitComposer' : 'regenerate';
                    void commands.triggerVisibleGeneration({ kind });
                    if (composer instanceof HTMLTextAreaElement) composer.focus();
                }
            },
        },
        {
            hotkey: appHotkeys['chat.cancelOrStop'],
            callback: (event) => {
                if (isChatShortcutModalOpen(document) || event.defaultPrevented || event.repeat) return;
                const editing = getEditingMessages(snapshot);
                if (editing.length > 0) {
                    const message = editing.find(item => item.editing) ?? editing[0];
                    const command = message.editing ? commands?.cancelMessageEdit : commands?.cancelMessageReasoningEdit;
                    if (!message.uid || !command) return;
                    event.preventDefault();
                    void command(message.uid);
                    return;
                }
                const phase = snapshot.generation?.phase;
                if (phase && ACTIVE_GENERATION_PHASES.has(phase) && commands?.stopVisibleGeneration) {
                    event.preventDefault();
                    void commands.stopVisibleGeneration();
                }
            },
        },
        {
            hotkey: appHotkeys['chat.editLastMessage'],
            callback: (event) => startEditTarget(event, false),
        },
        {
            hotkey: appHotkeys['chat.editLastUserMessage'],
            callback: (event) => startEditTarget(event, true),
        },
    ]);
}
