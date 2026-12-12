export function getFirstDisplayedMessageId(documentPort = globalThis.document) {
    const allIds = Array.from(documentPort?.querySelectorAll('#chat .mes[mesid]') ?? [])
        .map(element => Number(element.getAttribute('mesid')))
        .filter(value => !Number.isNaN(value));
    return Math.min(...allIds);
}

export function createChatViewCommands(ports) {
    const {
        document: documentPort = globalThis.document,
        getChatElement,
        getFirstDisplayedMessageId: getFirstDisplayedMessageIdPort,
        updateEditArrowClasses,
        getChatMessageCommands,
        state,
        saveChatConditional,
    } = ports;

    function updateViewMessageIds(startIndex = null) {
        const minId = startIndex ?? getFirstDisplayedMessageIdPort();
        const chatElement = getChatElement?.();

        // Only real message rows carry mesid — summary cards share the .mes
        // styling class but must not be renumbered or misidentified as message 0.
        const rows = Array.from(chatElement?.querySelectorAll('.mes[mesid]') ?? []);
        rows.forEach((element, index) => {
            element.setAttribute('mesid', String(minId + index));
            element.querySelectorAll('.mesIDDisplay').forEach(label => { label.textContent = `#${minId + index}`; });
        });

        chatElement?.querySelectorAll('.mes').forEach(element => element.classList.remove('last_mes'));
        rows.at(-1)?.classList.add('last_mes');

        updateEditArrowClasses();
    }


    function closeMessageEditor(what = 'all') {
        if (what === 'message' || what === 'all') {
            if (state.this_edit_mes_id >= 0) {
                void getChatMessageCommands().cancelMessageEdit(state.this_edit_mes_id);
            }
        }
        if (what === 'reasoning' || what === 'all') {
            for (const [messageId, messageState] of state.mainChatMessageUiState) {
                if (messageState.reasoningEditing) void getChatMessageCommands().cancelMessageReasoningEdit(messageId);
            }
        }
    }

    async function saveMetadata() {
        return await saveChatConditional();
    }

    return { updateViewMessageIds, getFirstDisplayedMessageId: () => getFirstDisplayedMessageId(documentPort), closeMessageEditor, saveMetadata };
}
