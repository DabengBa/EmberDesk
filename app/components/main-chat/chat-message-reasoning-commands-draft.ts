/** Reasoning draft lifecycle and persistence commands. */
import type { MessageCommandEvent, MessageUiState } from './chat-message-commands-core.ts';
import type { ReasoningCommandContext, ReasoningCommandCoreDeps } from './chat-message-reasoning-commands-core.ts';
import { toSafeString } from '../../lib/utils/string.ts';

export interface ReasoningDraftDeps extends ReasoningCommandCoreDeps {
    isBlocked: () => boolean;
    getUiState: (id: number) => MessageUiState | undefined;
    processReasoning: (text: string) => string;
    save: () => unknown;
    emit: (event: MessageCommandEvent, payload: number) => unknown;
    commitMessageEdit: (id: number) => boolean | Promise<boolean>;
    cancelMessageEdit: (id: number) => boolean;
}

interface SetMessageReasoningOptions {
    applyRegex?: boolean;
}

export function createReasoningDraftCommands(
    deps: ReasoningDraftDeps,
    { messageAt, isCurrent, patchUi }: ReasoningCommandContext,
) {
    function startMessageReasoningEdit(messageId: number | string): boolean {
        const id = Number(messageId);
        const message = messageAt(id);
        if (deps.isBlocked() || !message) return false;
        patchUi(id, { reasoningOpen: true, reasoningEditing: true, reasoningEditText: String(message.extra?.reasoning ?? '') });
        return true;
    }

    function updateMessageReasoningEdit(messageId: number | string, text: unknown): boolean {
        const id = Number(messageId);
        if (!messageAt(id)) return false;
        patchUi(id, { reasoningOpen: true, reasoningEditing: true, reasoningEditText: toSafeString(text ?? '') });
        return true;
    }

    async function setMessageReasoning(
        messageId: number | string,
        text: unknown,
        { applyRegex = true }: SetMessageReasoningOptions = {},
    ): Promise<boolean> {
        const id = Number(messageId);
        const message = messageAt(id);
        if (!message) return false;
        const chatId = deps.getChatId();
        const reasoning = applyRegex ? deps.processReasoning(toSafeString(text ?? '')) : toSafeString(text ?? '');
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

    async function commitMessageReasoningEdit(messageId: number | string): Promise<boolean> {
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
        let saved: unknown;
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

    async function cancelMessageReasoningEdit(messageId: number | string): Promise<boolean> {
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
