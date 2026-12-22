/** Reasoning view/copy/delete commands. */
import type { MessageCommandEvent, MessageUiState } from './chat-message-commands-core.ts';
import type { ReasoningCommandContext, ReasoningCommandCoreDeps } from './chat-message-reasoning-commands-core.ts';

export interface ReasoningViewDeps extends ReasoningCommandCoreDeps {
    getUiState: (id: number) => MessageUiState | undefined;
    copyText: (text: string) => unknown;
    notifyCopied: () => void;
    confirmReasoningDelete: () => unknown;
    save: () => unknown;
    emit: (event: MessageCommandEvent, payload: number) => unknown;
}

export function createReasoningViewCommands(
    deps: ReasoningViewDeps,
    { messageAt, isCurrent, patchUi }: ReasoningCommandContext,
) {
    function setMessageReasoningOpen(messageId: number | string, open?: boolean): boolean {
        const id = Number(messageId);
        const message = messageAt(id);
        const ui = deps.getUiState(id);
        if (!message || (typeof open !== 'boolean' && !message.extra?.reasoning && !ui?.reasoningEditing)) return false;
        const current = typeof ui?.reasoningOpen === 'boolean' ? ui.reasoningOpen : message.extra?.reasoning_open === true;
        patchUi(id, { reasoningOpen: typeof open === 'boolean' ? open : !current });
        return true;
    }

    async function copyMessageReasoning(messageId: number | string): Promise<boolean> {
        const reasoning = messageAt(messageId)?.extra?.reasoning;
        if (typeof reasoning !== 'string' || !reasoning) return false;
        await deps.copyText(reasoning);
        deps.notifyCopied();
        return true;
    }

    async function deleteMessageReasoning(messageId: number | string): Promise<boolean> {
        const id = Number(messageId);
        const message = messageAt(id);
        if (!message?.extra) return false;
        const chatId = deps.getChatId();
        if (!await deps.confirmReasoningDelete() || !isCurrent(id, message, chatId)) return false;
        message.extra.reasoning = '';
        delete message.extra.reasoning_type;
        delete message.extra.reasoning_duration;
        patchUi(id, { reasoningOpen: false, reasoningEditing: false, reasoningEditText: null });
        try {
            await deps.save();
        } finally {
            if (isCurrent(id, message, chatId)) deps.refresh();
        }
        if (!isCurrent(id, message, chatId)) return false;
        await deps.emit('MESSAGE_REASONING_DELETED', id);
        return true;
    }

    function collapseAllMessageReasoning(): boolean {
        let changed = false;
        deps.getChat().forEach((message, id) => {
            if (message?.extra?.reasoning || deps.getUiState(id)?.reasoningEditing) {
                deps.setUiState(id, { reasoningOpen: false });
                changed = true;
            }
        });
        if (changed) deps.refresh();
        return changed;
    }

    return { setMessageReasoningOpen, copyMessageReasoning, deleteMessageReasoning, collapseAllMessageReasoning };
}
