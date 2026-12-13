/** Reasoning draft lifecycle and persistence commands. */
export function createReasoningDraftCommands(deps, { messageAt, isCurrent, patchUi }) {
    function startMessageReasoningEdit(messageId) {
        const id = Number(messageId);
        const message = messageAt(id);
        if (deps.isBlocked() || !message) return false;
        patchUi(id, { reasoningOpen: true, reasoningEditing: true, reasoningEditText: String(message.extra?.reasoning ?? '') });
        return true;
    }

    function updateMessageReasoningEdit(messageId, text) {
        const id = Number(messageId);
        if (!messageAt(id)) return false;
        patchUi(id, { reasoningOpen: true, reasoningEditing: true, reasoningEditText: String(text ?? '') });
        return true;
    }

    async function setMessageReasoning(messageId, text, { applyRegex = true } = {}) {
        const id = Number(messageId);
        const message = messageAt(id);
        if (!message) return false;
        const chatId = deps.getChatId();
        const reasoning = applyRegex ? deps.processReasoning(String(text ?? '')) : String(text ?? '');
        if (!message.extra || typeof message.extra !== 'object') message.extra = {};
        message.extra.reasoning = reasoning;
        message.extra.reasoning_type = applyRegex && message.extra.reasoning_type ? 'edited' : 'manual';
        try {
            await deps.save();
        } finally {
            if (isCurrent(id, message, chatId)) deps.refresh();
        }
        return isCurrent(id, message, chatId);
    }

    async function commitMessageReasoningEdit(messageId) {
        const id = Number(messageId);
        const message = messageAt(id);
        const ui = deps.getUiState(id);
        if (!message || !ui?.reasoningEditing) return false;
        const chatId = deps.getChatId();
        const reasoning = deps.processReasoning(String(ui.reasoningEditText ?? ''));
        patchUi(id, { reasoningOpen: reasoning !== '', reasoningEditing: false, reasoningEditText: null });
        if (reasoning === String(message.extra?.reasoning ?? '')) return true;
        if (!message.extra || typeof message.extra !== 'object') message.extra = {};
        message.extra.reasoning = reasoning;
        message.extra.reasoning_type = message.extra.reasoning_type ? 'edited' : 'manual';
        let saved;
        try {
            saved = await deps.save();
        } finally {
            if (isCurrent(id, message, chatId)) deps.refresh();
        }
        if (!isCurrent(id, message, chatId)) return false;
        await deps.emit('MESSAGE_REASONING_EDITED', id);
        if (!isCurrent(id, message, chatId)) return false;
        if (deps.getUiState(id)?.editing && await deps.commitMessageEdit(id) === false) return false;
        return saved !== false;
    }

    async function cancelMessageReasoningEdit(messageId) {
        const id = Number(messageId);
        const message = messageAt(id);
        if (!message) return false;
        const ui = deps.getUiState(id);
        patchUi(id, { reasoningOpen: !!message.extra?.reasoning && ui?.reasoningOpen === true, reasoningEditing: false, reasoningEditText: null });
        if (ui?.editing) return deps.cancelMessageEdit(id);
        return true;
    }

    return {
        startMessageReasoningEdit, updateMessageReasoningEdit,
        commitMessageReasoningEdit, cancelMessageReasoningEdit, setMessageReasoning,
    };
}
