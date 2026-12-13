/** Shared guards and UI remapping for main-chat message commands. */
export function createMessageCommandContext(deps) {
    const messageAt = id => Number.isInteger(Number(id)) && Number(id) >= 0 ? deps.getChat()[Number(id)] : undefined;
    const isCurrent = (id, message, chatId) => deps.getChatId() === chatId && messageAt(id) === message;

    function remapUi(mapIndex) {
        const states = deps.getUiStates();
        const next = [];
        for (const [key, state] of states) {
            const index = mapIndex(Number(key));
            if (index !== undefined) next.push([String(index), state]);
        }
        states.clear();
        for (const [key, state] of next) states.set(key, state);
        const editing = deps.getEditingId();
        if (Number.isInteger(editing)) deps.setEditingId(mapIndex(editing));
    }

    return { messageAt, isCurrent, remapUi };
}
