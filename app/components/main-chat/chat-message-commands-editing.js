/** Edit/copy commands for the authoritative chat. */
import { createMessageMutationCommands } from './chat-message-commands-mutation.js';
export function createMessageEditingCommands(deps, { messageAt, isCurrent, remapUi }) {
    function startMessageEdit(messageId) {
        const id = Number(messageId), message = messageAt(id);
        if (deps.isBlocked() || !message) return false;
        deps.setEditingId(id);
        deps.setUiState(id, { editing: true, editText: deps.prepareEdit(String(message.mes ?? '')) });
        deps.refresh();
        return true;
    }

    function updateMessageEdit(messageId, text) {
        const id = Number(messageId);
        if (!messageAt(id)) return false;
        deps.setUiState(id, { editing: true, editText: String(text ?? '') });
        return true;
    }

    async function commitMessageEdit(messageId) {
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

    function cancelMessageEdit(messageId) {
        const id = Number(messageId);
        if (!messageAt(id)) return false;
        deps.setUiState(id, { editing: false, editText: null });
        if (deps.getEditingId() === id) deps.setEditingId(undefined);
        deps.refresh();
        return true;
    }

    async function copyMessage(messageId) {
        const message = messageAt(messageId);
        if (!message) return false;
        await deps.copyText(String(message.mes ?? ''));
        deps.notifyCopied();
        return true;
    }

    return {
        startMessageEdit, updateMessageEdit, commitMessageEdit, cancelMessageEdit,
        copyMessage,
        ...createMessageMutationCommands(deps, { messageAt, isCurrent, remapUi }),
    };
}
