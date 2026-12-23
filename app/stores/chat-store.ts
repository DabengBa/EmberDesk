import { createStore, type StoreApi } from 'zustand/vanilla';
import { updateChatMetadata as mergeChatMetadata } from '../lib/chat/chat-lifecycle.ts';

import { normalizeSnapshot } from './chat-store-snapshot.ts';
export type MainChatMessageRole = 'user' | 'character' | 'system';
export type MainChatMessageState = 'finalized' | 'editing' | 'streaming' | 'error';
export type MainChatRecoveryStage = 'primary' | 'fallback';
export type MainChatContext = 'character' | 'assistant' | 'none';
export type MainChatGenerationPhase = 'idle' | 'connecting' | 'streaming' | 'recovering' | 'recoveringPrimary' | 'recoveringFallback' | 'stopped' | 'completed' | 'error';
export type MainChatStreamingPhase = 'idle' | 'connecting' | 'streaming' | 'finalizing' | 'stopped' | 'completed' | 'error';

export interface MainChatMessageRender {
    readonly messageHtml?: string;
    readonly reasoningHtml?: string;
    readonly mediaHtml?: string;
    readonly fileHtml?: string;
    readonly biasHtml?: string;
}

export interface MainChatMessageRecord {
    readonly id: string;
    readonly uid: string;
    readonly role: MainChatMessageRole;
    readonly name: string;
    readonly content: string;
    readonly timestamp: string;
    readonly timestampTitle: string;
    readonly avatarUrl: string;
    readonly title: string;
    readonly tokenCount: number | null;
    readonly reasoningOpen: boolean;
    readonly reasoningEditing: boolean;
    readonly reasoningEditText: string;
    readonly rootClassNames: readonly string[];
    readonly state: MainChatMessageState;
    readonly regenerationStatus: string | null;
    readonly replyRetryAvailable: boolean;
    readonly recoveryStatus: string | null;
    readonly recoveryStage: MainChatRecoveryStage | null;
    readonly failureNoticeVisible: boolean;
    readonly actionsExpanded: boolean;
    readonly editing: boolean;
    readonly editText: string;
    readonly lastInContext: boolean;
    readonly extraType: string;
    readonly pinned: boolean;
    readonly timer: string;
    readonly timerTitle: string;
    readonly promptButtonVisible: boolean;
    readonly mediaDisplay: string | null;
    readonly inlineMediaText: boolean;
    readonly reasoningState: string | null;
    readonly reasoningType: string | null;
    readonly render?: MainChatMessageRender;
}

export interface MainChatComposerSnapshot {
    readonly value: string;
    readonly activeContext: MainChatContext;
    readonly focused: boolean;
    readonly disabled: boolean;
}

export interface MainChatGenerationSnapshot {
    readonly phase: MainChatGenerationPhase;
    readonly activeMessageId: string | null;
}

export interface MainChatStreamingSnapshot {
    readonly phase: MainChatStreamingPhase;
    readonly activeMessageId: string | null;
    readonly observedTokenCount: number;
}

export interface MainChatScrollRestoreSnapshot {
    readonly anchorMessageId: string;
    readonly anchorViewportOffset: number;
    readonly scrollTop: number;
    readonly wasNearBottom: boolean;
}

export interface MainChatTurnSummaryRecord {
    readonly summaryId: string;
    readonly turnKey: string;
    readonly turnIndex: number;
    readonly anchorMessageId: string;
    readonly coveredMessageIds: readonly string[];
    readonly text: string;
    readonly stale: boolean;
    readonly manual: boolean;
}

export interface MainChatReplyViewport {
    readonly requestId: string;
    readonly questionId: string;
    readonly replyId: string | null;
    readonly finished: boolean;
}

export interface MainChatWindowSnapshot {
    readonly visibleMessageIds: readonly string[];
    readonly anchorMessageId: string | null;
    readonly showMoreVisible: boolean;
    readonly scrollTop: number;
    readonly scrollHeight: number;
    readonly clientHeight: number;
    readonly scrollRestore: MainChatScrollRestoreSnapshot | null;
    readonly replyViewport: MainChatReplyViewport | null;
}

export interface MainChatGreetingOption {
    readonly index: number;
    readonly text: string;
}

export interface MainChatGreetingsSnapshot {
    readonly options: readonly MainChatGreetingOption[];
    readonly selectedIndex: number | null;
    readonly canSelect: boolean;
    readonly characterId: string | null;
    readonly chatId: string | null;
}

export interface MainChatMessageTarget {
    readonly id: string;
    readonly uid: string;
}

export type MainChatWindowSnapshotInput = Partial<Omit<MainChatWindowSnapshot, 'scrollRestore'>> & {
    scrollRestore?: Partial<MainChatScrollRestoreSnapshot> | null;
};

export interface MainChatSnapshot {
    readonly chatId: string | null;
    readonly messagesById: Readonly<Record<string, MainChatMessageRecord>>;
    readonly orderedMessageIds: readonly string[];
    readonly lastMessageTarget: MainChatMessageTarget | null;
    readonly lastUserMessageTarget: MainChatMessageTarget | null;
    readonly lastMessageEditable: boolean;
    readonly lastUserMessageEditable: boolean;
    readonly composer: MainChatComposerSnapshot;
    readonly generation: MainChatGenerationSnapshot;
    readonly streaming: MainChatStreamingSnapshot;
    readonly window: MainChatWindowSnapshot;
    readonly turnSummaries: readonly MainChatTurnSummaryRecord[];
    readonly greetings: MainChatGreetingsSnapshot;
}

export type MainChatSnapshotInput = Partial<{
    chatId: unknown;
    messagesById: Record<string, Partial<MainChatMessageRecord> & { id?: unknown }>;
    orderedMessageIds: readonly unknown[];
    lastMessageTarget: MainChatMessageTarget | null;
    lastUserMessageTarget: MainChatMessageTarget | null;
    lastMessageEditable: boolean;
    lastUserMessageEditable: boolean;
    composer: Partial<MainChatComposerSnapshot>;
    generation: Partial<MainChatGenerationSnapshot>;
    streaming: Partial<MainChatStreamingSnapshot>;
    window: MainChatWindowSnapshotInput;
    turnSummaries: readonly unknown[];
    greetings: {
        options: readonly unknown[];
        selectedIndex?: unknown;
        canSelect?: unknown;
        characterId?: unknown;
        chatId?: unknown;
    };
}>;

export interface MainChatStoreState {
    readonly chat: Record<string, any>[];
    readonly metadata: Record<string, any>;
    readonly isSaving: boolean;
    readonly editedMessageId: number | undefined;
    readonly snapshot: MainChatSnapshot;
    readonly getSnapshot: () => MainChatSnapshot;
    readonly replaceSnapshot: (snapshot: MainChatSnapshotInput) => void;
    readonly reset: () => void;
}


const EMPTY_SNAPSHOT_INPUT: MainChatSnapshotInput = Object.freeze({});

export function createMainChatStore(initialSnapshot: MainChatSnapshotInput = {}): StoreApi<MainChatStoreState> {
    let store: StoreApi<MainChatStoreState>;

    const replaceSnapshot = (snapshot: MainChatSnapshotInput) => {
        store.setState({
            snapshot: normalizeSnapshot(snapshot, store.getState().snapshot.messagesById),
        });
    };

    const reset = () => {
        replaceSnapshot(EMPTY_SNAPSHOT_INPUT);
    };

    store = createStore<MainChatStoreState>(() => ({
        chat: [],
        metadata: {},
        isSaving: false,
        editedMessageId: undefined,
        snapshot: normalizeSnapshot(initialSnapshot),
        getSnapshot: () => store.getState().snapshot,
        replaceSnapshot,
        reset,
    }));

    return store;
}

const mainChatStore = createMainChatStore();

export const chat = mainChatStore.getState().chat;
export let chat_metadata = mainChatStore.getState().metadata;
export let isChatSaving = mainChatStore.getState().isSaving;
export let editedMessageId = mainChatStore.getState().editedMessageId;

mainChatStore.subscribe(state => {
    chat_metadata = state.metadata;
    isChatSaving = state.isSaving;
    editedMessageId = state.editedMessageId;
});

export function setEditedMessageId(id: MainChatStoreState['editedMessageId']) {
    mainChatStore.setState({ editedMessageId: id });
}

export function setChatSaving(isSaving: boolean) {
    mainChatStore.setState({ isSaving });
}

export function setChatMetadata(metadata: MainChatStoreState['metadata']) {
    mainChatStore.setState({ metadata });
}

const chatMetadataSessions = new WeakMap<object, object>();

export function getChatMetadataSession(metadata: MainChatStoreState['metadata']): object {
    let session = chatMetadataSessions.get(metadata);
    if (!session) {
        session = {};
        chatMetadataSessions.set(metadata, session);
    }
    return session;
}

export function updateChatMetadata(newValues: MainChatStoreState['metadata'], reset = false): void {
    setChatMetadata(mergeChatMetadata(chat_metadata, newValues, reset, getChatMetadataSession, chatMetadataSessions));
}

export function getMainChatStore() {
    return mainChatStore;
}

export function getMainChatSnapshot() {
    return mainChatStore.getState().snapshot;
}

export function replaceMainChatSnapshot(snapshot: MainChatSnapshotInput) {
    mainChatStore.getState().replaceSnapshot(snapshot);
}

export function resetMainChatStore() {
    mainChatStore.getState().reset();
}

export function subscribeMainChatStore(listener: () => void) {
    return mainChatStore.subscribe(listener);
}
