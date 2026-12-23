export interface ChatEditShortcutParams {
    event: KeyboardEvent & { target: EventTarget | null };
    snapshot: {
        orderedMessageIds: Array<string | number>;
        messagesById: Record<string | number, { uid?: string; editing?: boolean; reasoningEditing?: boolean } | undefined>;
        generation?: { phase?: string };
        composer?: { focused?: boolean; value?: string };
        lastUserMessageTarget?: { id: number | string; uid: string } | null;
        lastMessageTarget?: { id: number | string; uid: string } | null;
        lastUserMessageEditable?: boolean;
        lastMessageEditable?: boolean;
    };
    commands?: {
        commitMessageEdit?: (uid: string) => unknown;
        cancelMessageEdit?: (uid: string) => unknown;
        commitMessageReasoningEdit?: (uid: string) => unknown;
        cancelMessageReasoningEdit?: (uid: string) => unknown;
        triggerVisibleGeneration?: (payload: { kind: 'submitComposer' | 'regenerate' }) => unknown;
        stopVisibleGeneration?: () => unknown;
        loadMoreUntilMessage?: (id: number | string) => unknown;
        startMessageEdit?: (uid: string) => unknown;
    } | null;
    modalOpen?: boolean;
    composerAtStart?: boolean;
    composerValue?: string;
    attachmentPending?: boolean;
}

export function isChatShortcutModalOpen(document: Document): boolean {
    if (document.querySelector('dialog[open]')) return true;
    const visible = (element: Element | null): boolean => Boolean(element?.getClientRects().length);
    return Array.from(document.querySelectorAll('[role="dialog"][aria-modal="true"]')).some(visible)
        || ['character_popup', 'shadow_select_chat_popup', 'dialogue_popup'].some(id => visible(document.getElementById(id)));
}

/** Dispatch chat shortcuts using projected state; the caller owns DOM focus and modal checks. */
export function dispatchChatEditShortcut({ event, snapshot, commands, modalOpen = false, composerAtStart = false, composerValue, attachmentPending = false }: ChatEditShortcutParams): boolean {
    if (modalOpen || event.defaultPrevented || event.isComposing || event.keyCode === 229
        || event.repeat || event.shiftKey || event.altKey || event.metaKey) return false;

    const commit = event.key === 'Enter' && event.ctrlKey;
    const cancel = event.key === 'Escape' && !event.ctrlKey;
    const editing = snapshot.orderedMessageIds.map(id => snapshot.messagesById[id])
        .filter((message): message is { uid?: string; editing?: boolean; reasoningEditing?: boolean } => Boolean(message?.editing || message?.reasoningEditing));
    if (commit || cancel) {
        if (editing.length > 0) {
            const message = editing.find(item => item.editing) ?? editing[0];
            const command = message.editing
                ? (commit ? commands?.commitMessageEdit : commands?.cancelMessageEdit)
                : (commit ? commands?.commitMessageReasoningEdit : commands?.cancelMessageReasoningEdit);
            if (!message.uid || !command) return false;
            event.preventDefault();
            void command(message.uid);
            return true;
        }
        if (commit && typeof composerValue === 'string' && commands?.triggerVisibleGeneration) {
            event.preventDefault();
            const kind = composerValue.trim() || attachmentPending ? 'submitComposer' : 'regenerate';
            void commands.triggerVisibleGeneration({ kind });
            return true;
        }
        if (cancel && ['connecting', 'streaming', 'recovering', 'recoveringPrimary', 'recoveringFallback'].includes(snapshot.generation?.phase ?? '') && commands?.stopVisibleGeneration) {
            event.preventDefault();
            void commands.stopVisibleGeneration();
            return true;
        }
        return false;
    }

    // Focus and input updates can precede the projected React snapshot by a frame.
    // The caller has already verified the live composer's focus and selection.
    const targetEl = event.target as { id?: string; value?: unknown } | null;
    const liveComposer = targetEl?.id === 'send_textarea' && typeof targetEl.value === 'string' ? targetEl as { id: string; value: string } : null;
    const composerFocused = liveComposer ? composerAtStart : snapshot.composer?.focused;
    const arrowUpComposerValue = liveComposer ? liveComposer.value : snapshot.composer?.value;
    if (event.key !== 'ArrowUp' || editing.length || !composerAtStart || !composerFocused || arrowUpComposerValue !== '') return false;
    const target = event.ctrlKey ? snapshot.lastUserMessageTarget : snapshot.lastMessageTarget;
    const editable = event.ctrlKey ? snapshot.lastUserMessageEditable : snapshot.lastMessageEditable;
    if (!target || editable === false || !commands?.loadMoreUntilMessage || !commands?.startMessageEdit) return false;
    event.preventDefault();
    Promise.resolve(commands.loadMoreUntilMessage(target.id)).then(result => {
        if (result !== false) return commands.startMessageEdit?.(target.uid);
    }).catch((error: unknown) => console.error('Could not start message editing from shortcut', error));
    return true;
}
