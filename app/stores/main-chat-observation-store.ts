import { createStore } from 'zustand/vanilla';

interface MainChatObservationSnapshot {
    activeMessageId: number | null;
    chatId: string | null;
    generationPhase: string;
    messageCount: number;
    streamingPhase: string;
    updatedAt: number;
    visibleMessageIds: string[];
}

export interface MainChatObservationInput {
    chatId?: string | null;
    generationControl?: {
        activeMessageId?: number | null;
        phase?: string | null;
    } | null;
    messageCount?: number | null;
    streamingTransport?: {
        activeMessageId?: number | null;
        phase?: string | null;
    } | null;
    visibleMessageIds?: readonly (string | number | null | undefined)[] | null;
}

function createDefaultMainChatObservation(): MainChatObservationSnapshot {
    return {
        activeMessageId: null,
        chatId: null,
        generationPhase: 'idle',
        messageCount: 0,
        streamingPhase: 'idle',
        updatedAt: 0,
        visibleMessageIds: [],
    };
}

const mainChatObservationStore = createStore<MainChatObservationSnapshot>(() => createDefaultMainChatObservation());

export function resetMainChatObservationStore(): void {
    mainChatObservationStore.setState(createDefaultMainChatObservation(), true);
}

export function getMainChatObservationSnapshot(): MainChatObservationSnapshot {
    return mainChatObservationStore.getState();
}

function normalizeVisibleMessageIds(value: unknown): string[] {
    if (!Array.isArray(value)) {
        return [];
    }

    return value
        .filter(item => item !== null && item !== undefined && item !== '')
        .map(item => String(item));
}

function normalizeActiveMessageId(...candidates: unknown[]): number | null {
    for (const candidate of candidates) {
        if (typeof candidate === 'number' && Number.isInteger(candidate) && candidate >= 0) {
            return candidate;
        }
    }
    return null;
}

export function updateMainChatObservation(state: MainChatObservationInput = {}): void {
    mainChatObservationStore.setState({
        activeMessageId: normalizeActiveMessageId(
            state?.generationControl?.activeMessageId,
            state?.streamingTransport?.activeMessageId,
        ),
        chatId: typeof state?.chatId === 'string' && state.chatId.length > 0 ? state.chatId : null,
        generationPhase: state?.generationControl?.phase ?? 'idle',
        messageCount: typeof state?.messageCount === 'number' && Number.isInteger(state.messageCount) && state.messageCount >= 0
            ? state.messageCount
            : 0,
        streamingPhase: state?.streamingTransport?.phase ?? 'idle',
        updatedAt: Date.now(),
        visibleMessageIds: normalizeVisibleMessageIds(state?.visibleMessageIds),
    }, true);
}

export function subscribeMainChatObservation(
    listener: (state: MainChatObservationSnapshot, prevState: MainChatObservationSnapshot) => void,
): () => void {
    return mainChatObservationStore.subscribe(listener);
}
