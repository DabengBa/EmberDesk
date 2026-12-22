/** Shared guards and UI remapping for main-chat message commands. */

interface ChatMessageExtra {
    id?: string;
    reasoning?: string;
    reasoning_type?: string;
    reasoning_duration?: number;
    reasoning_open?: boolean;
    [key: string]: unknown;
}

export interface ChatMessageRecord {
    mes?: unknown;
    send_date?: number | string;
    extra?: ChatMessageExtra;
    [key: string]: unknown;
}

export interface MessageUiState {
    editing?: boolean;
    editText?: string | null;
    reasoningOpen?: boolean;
    reasoningEditing?: boolean;
    reasoningEditText?: string | null;
    [key: string]: unknown;
}

export type MessageCommandEvent =
    | 'MESSAGE_EDITED'
    | 'MESSAGE_UPDATED'
    | 'MESSAGE_DELETED'
    | 'MESSAGE_REASONING_EDITED'
    | 'MESSAGE_REASONING_DELETED';

export interface MessageCommandCoreDeps {
    getChat: () => ChatMessageRecord[];
    getChatId: () => string;
    getUiStates: () => Map<string, MessageUiState>;
    getEditingId: () => number | undefined;
    setEditingId: (id: number | undefined) => void;
}

export interface MessageCommandContext {
    messageAt: (id: number | string) => ChatMessageRecord | undefined;
    isCurrent: (id: number | string, message: ChatMessageRecord, chatId: string) => boolean;
    remapUi: (mapIndex: (index: number) => number | undefined) => void;
}

export function createMessageCommandContext(deps: MessageCommandCoreDeps): MessageCommandContext {
    const messageAt = (id: number | string): ChatMessageRecord | undefined => {
        const index = Number(id);
        return Number.isInteger(index) && index >= 0 ? deps.getChat()[index] : undefined;
    };
    const isCurrent = (id: number | string, message: ChatMessageRecord, chatId: string): boolean =>
        deps.getChatId() === chatId && messageAt(id) === message;

    function remapUi(mapIndex: (index: number) => number | undefined): void {
        const states = deps.getUiStates();
        const next: Array<[string, MessageUiState]> = [];
        for (const [key, state] of states) {
            const index = mapIndex(Number(key));
            if (index !== undefined) next.push([String(index), state]);
        }
        states.clear();
        for (const [key, state] of next) states.set(key, state);
        const editing = deps.getEditingId();
        if (editing !== undefined && Number.isInteger(editing)) deps.setEditingId(mapIndex(editing));
    }

    return { messageAt, isCurrent, remapUi };
}
