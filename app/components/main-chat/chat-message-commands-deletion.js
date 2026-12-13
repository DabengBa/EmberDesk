/** Deletion commands for the authoritative chat. */
export function createMessageDeletionCommands(deps, { messageAt, remapUi }) {
    async function deleteRange(start, count, { taint = true } = {}) {
        const id = Number(start);
        if (deps.isBlocked() || !messageAt(id) || !Number.isInteger(count) || count < 1) return false;
        const chatId = deps.getChatId();
        const removed = deps.getChat().splice(id, count).length;
        remapUi(index => index < id ? index : index < id + removed ? undefined : index - removed);
        if (taint) deps.taint();
        deps.resetWindow();
        deps.refresh();
        deps.saveDebounced();
        await deps.emit('MESSAGE_DELETED', deps.getChat().length);
        if (deps.getChatId() === chatId) deps.refresh();
        return true;
    }

    async function deleteMessage(messageId, askConfirmation = false) {
        const id = Number(messageId), message = messageAt(id);
        if (deps.isBlocked() || !message) return false;
        const chatId = deps.getChatId();
        if (askConfirmation && !await deps.confirmDelete()) return false;
        if (deps.getChatId() !== chatId || messageAt(id) !== message) return false;
        return deleteRange(id, 1);
    }

    async function deleteMatching(predicate) {
        if (deps.isBlocked()) return 0;
        const chat = deps.getChat(), chatId = deps.getChatId();
        const removed = chat.map((message, index) => predicate(message, index));
        const count = removed.filter(Boolean).length;
        if (!count) return 0;
        for (let i = removed.length - 1; i >= 0; i--) if (removed[i]) chat.splice(i, 1);
        remapUi(index => removed[index] ? undefined : index - removed.slice(0, index).filter(Boolean).length);
        deps.resetWindow();
        deps.refresh();
        try {
            await deps.save();
            if (deps.getChatId() === chatId) await deps.emit('MESSAGE_DELETED', chat.length);
        } finally { if (deps.getChatId() === chatId) deps.refresh(); }
        return count;
    }

    async function deleteFrom(start) {
        const id = Number(start), chatId = deps.getChatId();
        if (deps.isBlocked() || !messageAt(id)) return false;
        const refreshBulk = deps.getBulkRefresh?.() ?? deps.refresh;
        deps.getChat().splice(id);
        remapUi(index => index < id ? index : undefined);
        if (deps.prepareBulkWindow) deps.prepareBulkWindow(id);
        deps.taint();
        deps.refresh();
        await deps.save();
        await deps.emit('MESSAGE_DELETED', id);
        if (deps.getChatId() === chatId) await refreshBulk();
        return true;
    }

    return { deleteMessage, deleteRange, deleteMatching, deleteFrom };
}
