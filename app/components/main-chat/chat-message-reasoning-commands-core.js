/** Shared guards for reasoning commands; keeps chat identity checks in one place. */
export function createReasoningCommandContext(deps) {
    const messageAt = id => {
        const index = Number(id);
        return Number.isInteger(index) && index >= 0 ? deps.getChat()[index] : undefined;
    };
    const isCurrent = (id, message, chatId) => deps.getChatId() === chatId && messageAt(id) === message;
    const patchUi = (id, patch) => {
        deps.setUiState(id, patch);
        deps.refresh();
    };
    return { messageAt, isCurrent, patchUi };
}
