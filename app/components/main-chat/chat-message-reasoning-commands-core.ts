/** Shared guards for reasoning commands; keeps chat identity checks in one place. */
import type { ChatMessageRecord, MessageUiState } from './chat-message-commands-core.ts';

export interface ReasoningCommandCoreDeps {
    getChat: () => ChatMessageRecord[];
    getChatId: () => string;
    setUiState: (id: number, patch: MessageUiState) => void;
    refresh: () => void;
}

export interface ReasoningCommandContext {
    messageAt: (id: number | string) => ChatMessageRecord | undefined;
    isCurrent: (id: number | string, message: ChatMessageRecord, chatId: string) => boolean;
    patchUi: (id: number, patch: MessageUiState) => void;
}

export function createReasoningCommandContext(deps: ReasoningCommandCoreDeps): ReasoningCommandContext {
    const messageAt = (id: number | string): ChatMessageRecord | undefined => {
        const index = Number(id);
        return Number.isInteger(index) && index >= 0 ? deps.getChat()[index] : undefined;
    };
    const isCurrent = (id: number | string, message: ChatMessageRecord, chatId: string): boolean =>
        deps.getChatId() === chatId && messageAt(id) === message;
    const patchUi = (id: number, patch: MessageUiState): void => {
        deps.setUiState(id, patch);
        deps.refresh();
    };
    return { messageAt, isCurrent, patchUi };
}
