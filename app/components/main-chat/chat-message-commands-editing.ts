/** Edit/copy commands for the authoritative chat. */
import { createMessageMutationCommands, type MessageMutationDeps } from './chat-message-commands-mutation.ts';
import type { MessageCommandContext, MessageUiState } from './chat-message-commands-core.ts';
import { toSafeString } from '../../lib/utils/string.ts';

export interface MessageEditingDeps extends MessageMutationDeps {
    setUiState: (id: number, patch: MessageUiState) => void;
    prepareEdit: (text: string) => string;
    applyEdit: (id: number, text: string | null | undefined) => void;
    copyText: (text: string) => unknown;
    notifyCopied: () => void;
}

export function createMessageEditingCommands(
    deps: MessageEditingDeps,
    { messageAt, isCurrent, remapUi }: MessageCommandContext,
) {
    function startMessageEdit(messageId: number | string): boolean {
        const id = Number(messageId), message = messageAt(id);
        if (deps.isBlocked() || !message) return false;
        deps.setEditingId(id);
        deps.setUiState(id, { editing: true, editText: deps.prepareEdit(toSafeString(message.mes ?? '')) });
        deps.refresh();
        return true;
    }

    function updateMessageEdit(messageId: number | string, text: unknown): boolean {
        const id = Number(messageId);
        if (!messageAt(id)) return false;
        deps.setUiState(id, { editing: true, editText: toSafeString(text ?? '') });
        return true;
    }

    async function commitMessageEdit(messageId: number | string): Promise<boolean> {
        const id = Number(messageId), message = messageAt(id), ui = deps.getUiState(id);
        if (!message || !ui?.editing) return false;
        const chatId = deps.getChatId();
        deps.applyEdit(id, ui.editText);
        await deps.emit('MESSAGE_EDITED', id);
        if (!isCurrent(id, message, chatId)) return false;
        deps.setUiState(id, { editing: false, editText: null });
        if (deps.getEditingId() === id) deps.setEditingId(undefined);
        await deps.emit('MESSAGE_UPDATED', id);
        if (!isCurrent(id, message, chatId)) return false;
        try { return await deps.save() !== false; } finally { if (isCurrent(id, message, chatId)) deps.refresh(); }
    }

    function cancelMessageEdit(messageId: number | string): boolean {
        const id = Number(messageId);
        if (!messageAt(id)) return false;
        deps.setUiState(id, { editing: false, editText: null });
        if (deps.getEditingId() === id) deps.setEditingId(undefined);
        deps.refresh();
        return true;
    }

    async function copyMessage(messageId: number | string): Promise<boolean> {
        const message = messageAt(messageId);
        if (!message) return false;
        try {
            await deps.copyText(toSafeString(message.mes ?? ''));
            deps.notifyCopied();
            return true;
        } catch {
            return false;
        }
    }

    return {
        startMessageEdit, updateMessageEdit, commitMessageEdit, cancelMessageEdit,
        copyMessage,
        ...createMessageMutationCommands(deps, { messageAt, isCurrent, remapUi }),
    };
}
