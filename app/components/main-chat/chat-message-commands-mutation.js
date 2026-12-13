/** Duplicate/move/field-update commands for the authoritative chat. */
export function createMessageMutationCommands(deps, { messageAt, isCurrent, remapUi }) {
async function duplicateMessage(messageId) {
    const id = Number(messageId), source = messageAt(id);
    if (deps.isBlocked() || !source) return false;
    const chatId = deps.getChatId();
    const clone = structuredClone(source);
    clone.send_date = Date.now();
    clone.extra = { ...clone.extra, id: deps.createId() };
    const ui = deps.getUiState(id);
    clone.mes = String(ui?.editing ? ui.editText ?? '' : clone.mes ?? '').trim();
    deps.getChat().splice(id + 1, 0, clone);
    remapUi(index => index > id ? index + 1 : index);
    deps.refresh();
    try { await deps.save(); } finally { if (isCurrent(id + 1, clone, chatId)) deps.refresh(); }
    if (!isCurrent(id + 1, clone, chatId)) return false;
    await deps.emit('MESSAGE_UPDATED', id + 1);
    return true;
}

async function moveMessage(sourceId, targetId) {
    const source = Number(sourceId), target = Number(targetId);
    if (deps.isBlocked() || deps.isGenerating() || Math.abs(source - target) !== 1 || !messageAt(source) || !messageAt(target)) return false;
    const chat = deps.getChat(), chatId = deps.getChatId(), message = chat[source];
    [chat[source], chat[target]] = [chat[target], chat[source]];
    remapUi(index => index === source ? target : index === target ? source : index);
    deps.refresh();
    try { await deps.save(); } finally { if (isCurrent(target, message, chatId)) deps.refresh(); }
    if (!isCurrent(target, message, chatId)) return false;
    await deps.emit('MESSAGE_UPDATED', source);
    return true;
}

async function updateMessageFields(messageId, update) {
    const id = Number(messageId), message = messageAt(id), chatId = deps.getChatId();
    if (!message) return false;
    update(message);
    await deps.emit('MESSAGE_EDITED', id);
    if (!isCurrent(id, message, chatId)) return false;
    deps.refresh();
    await deps.emit('MESSAGE_UPDATED', id);
    if (!isCurrent(id, message, chatId)) return false;
    await deps.save();
    return true;
}

    return { duplicateMessage, moveMessage, updateMessageFields };
}
