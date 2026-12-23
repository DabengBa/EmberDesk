export interface ChatViewCommandsPorts {
    document?: Pick<Document, 'querySelectorAll'>;
    getChatElement?: () => Pick<HTMLElement, 'querySelectorAll'> | null | undefined;
    getFirstDisplayedMessageId: () => number;
    updateEditArrowClasses: () => void;
    getChatMessageCommands: () => unknown;
    state: {
        this_edit_mes_id: number | undefined;
        mainChatMessageUiState: Map<string, { reasoningEditing?: boolean }>;
    };
    saveChatConditional: () => unknown;
}

export function getFirstDisplayedMessageId(documentPort: Pick<Document, 'querySelectorAll'> | undefined = globalThis.document): number {
    const allIds = Array.from(documentPort?.querySelectorAll('#chat .mes[mesid]') ?? [])
        .map(element => Number(element.getAttribute('mesid')))
        .filter(value => !Number.isNaN(value));
    return Math.min(...allIds);
}

export function createChatViewCommands(ports: ChatViewCommandsPorts) {
    const {
        document: documentPort = globalThis.document,
        getChatElement,
        getFirstDisplayedMessageId: getFirstDisplayedMessageIdPort,
        updateEditArrowClasses,
        getChatMessageCommands,
        state,
        saveChatConditional,
    } = ports;

    function updateViewMessageIds(startIndex: number | null = null): void {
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


    function closeMessageEditor(what: 'all' | 'message' | 'reasoning' = 'all'): void {
        const commands = getChatMessageCommands() as {
            cancelMessageEdit: (messageId: number) => unknown;
            cancelMessageReasoningEdit: (messageId: string | number) => unknown;
        };
        if (what === 'message' || what === 'all') {
            if (state.this_edit_mes_id !== undefined && state.this_edit_mes_id >= 0) {
                void commands.cancelMessageEdit(state.this_edit_mes_id);
            }
        }
        if (what === 'reasoning' || what === 'all') {
            for (const [messageId, messageState] of state.mainChatMessageUiState) {
                if (messageState.reasoningEditing) void commands.cancelMessageReasoningEdit(messageId);
            }
        }
    }

    async function saveMetadata(): Promise<unknown> {
        return await saveChatConditional();
    }

    return { updateViewMessageIds, getFirstDisplayedMessageId: () => getFirstDisplayedMessageId(documentPort), closeMessageEditor, saveMetadata };
}
