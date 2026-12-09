import { createStore, type StoreApi } from 'zustand/vanilla';
import { updateChatMetadata as mergeChatMetadata } from '../lib/chat/chat-lifecycle.js';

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

function normalizeString(value: unknown, fallback = '') {
    return typeof value === 'string' ? value : fallback;
}

function normalizeNullableString(value: unknown) {
    const normalized = normalizeString(value).trim();
    return normalized || null;
}

function normalizeNonNegativeNumber(value: unknown) {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;
}

function normalizeFiniteNumber(value: unknown) {
    return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function normalizeMessageRole(value: unknown): MainChatMessageRole {
    return value === 'user' || value === 'system' ? value : 'character';
}

function normalizeMessageState(value: unknown): MainChatMessageState {
    return value === 'editing'
        || value === 'streaming'
        || value === 'error'
        ? value
        : 'finalized';
}

function normalizeContext(value: unknown): MainChatContext {
    return value === 'character' || value === 'assistant' ? value : 'none';
}

function normalizeGenerationPhase(value: unknown): MainChatGenerationPhase {
    return value === 'connecting'
        || value === 'streaming'
        || value === 'recovering'
        || value === 'recoveringPrimary'
        || value === 'recoveringFallback'
        || value === 'stopped'
        || value === 'completed'
        || value === 'error'
        ? value
        : 'idle';
}

function normalizeStreamingPhase(value: unknown): MainChatStreamingPhase {
    return value === 'connecting'
        || value === 'streaming'
        || value === 'finalizing'
        || value === 'stopped'
        || value === 'completed'
        || value === 'error'
        ? value
        : 'idle';
}

function normalizeIdList(value: unknown, validIds?: ReadonlySet<string>) {
    if (!Array.isArray(value)) {
        return [];
    }

    const seen = new Set<string>();
    const ids: string[] = [];
    for (const item of value) {
        const id = normalizeNullableString(item);
        if (!id || seen.has(id) || (validIds && !validIds.has(id))) {
            continue;
        }
        seen.add(id);
        ids.push(id);
    }
    return ids;
}

function deepFreeze<T>(value: T): T {
    if (value === null || typeof value !== 'object' || Object.isFrozen(value)) {
        return value;
    }

    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) {
        deepFreeze(child);
    }
    return value;
}

function normalizeMessageRender(value: unknown): MainChatMessageRender | undefined {
    if (!value || typeof value !== 'object') {
        return undefined;
    }

    const render = value as Record<string, unknown>;
    return {
        ...(typeof render.messageHtml === 'string' ? { messageHtml: render.messageHtml } : {}),
        ...(typeof render.reasoningHtml === 'string' ? { reasoningHtml: render.reasoningHtml } : {}),
        ...(typeof render.mediaHtml === 'string' ? { mediaHtml: render.mediaHtml } : {}),
        ...(typeof render.fileHtml === 'string' ? { fileHtml: render.fileHtml } : {}),
        ...(typeof render.biasHtml === 'string' ? { biasHtml: render.biasHtml } : {}),
    };
}

function normalizeStringList(value: unknown) {
    if (!Array.isArray(value)) {
        return [];
    }

    return value.filter((item): item is string => typeof item === 'string');
}

function normalizeTurnSummaries(value: unknown): MainChatTurnSummaryRecord[] {
    if (!Array.isArray(value)) {
        return [];
    }

    return value
        .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object' && !Array.isArray(item))
        .map((item): MainChatTurnSummaryRecord | null => {
            const anchorMessageId = normalizeNullableString(item.anchorMessageId);
            const summaryId = normalizeNullableString(item.summaryId);
            const turnKey = normalizeNullableString(item.turnKey);
            const coveredMessageIds = normalizeStringList(item.coveredMessageIds);
            if (!anchorMessageId || !summaryId || !turnKey || coveredMessageIds.length === 0) {
                return null;
            }
            return {
                summaryId,
                turnKey,
                turnIndex: normalizeNonNegativeNumber(item.turnIndex),
                anchorMessageId,
                coveredMessageIds,
                text: normalizeString(item.text),
                stale: item.stale === true,
                manual: item.manual === true,
            };
        })
        .filter((item): item is MainChatTurnSummaryRecord => item !== null);
}

function messageRecordsShallowEqual(a: MainChatMessageRecord, b: MainChatMessageRecord) {
    if (a === b) {
        return true;
    }
    const aRender = a.render;
    const bRender = b.render;
    return a.uid === b.uid
        && a.role === b.role
        && a.name === b.name
        && a.content === b.content
        && a.timestamp === b.timestamp
        && a.timestampTitle === b.timestampTitle
        && a.avatarUrl === b.avatarUrl
        && a.title === b.title
        && a.tokenCount === b.tokenCount
        && a.reasoningOpen === b.reasoningOpen
        && a.reasoningEditing === b.reasoningEditing
        && a.reasoningEditText === b.reasoningEditText
        && a.rootClassNames.length === b.rootClassNames.length
        && a.rootClassNames.every((name, index) => name === b.rootClassNames[index])
        && a.state === b.state
        && a.regenerationStatus === b.regenerationStatus
        && a.replyRetryAvailable === b.replyRetryAvailable
        && a.recoveryStatus === b.recoveryStatus
        && a.recoveryStage === b.recoveryStage
        && a.failureNoticeVisible === b.failureNoticeVisible
        && a.actionsExpanded === b.actionsExpanded
        && a.editing === b.editing
        && a.editText === b.editText
        && a.lastInContext === b.lastInContext
        && a.extraType === b.extraType
        && a.pinned === b.pinned
        && a.timer === b.timer
        && a.timerTitle === b.timerTitle
        && a.promptButtonVisible === b.promptButtonVisible
        && a.mediaDisplay === b.mediaDisplay
        && a.inlineMediaText === b.inlineMediaText
        && a.reasoningState === b.reasoningState
        && a.reasoningType === b.reasoningType
        && (aRender === bRender || (
            Boolean(aRender) && Boolean(bRender)
            && aRender!.messageHtml === bRender!.messageHtml
            && aRender!.reasoningHtml === bRender!.reasoningHtml
            && aRender!.mediaHtml === bRender!.mediaHtml
            && aRender!.fileHtml === bRender!.fileHtml
            && aRender!.biasHtml === bRender!.biasHtml
        ));
}

function normalizeMessages(value: unknown, previous?: Readonly<Record<string, MainChatMessageRecord>>) {
    const messagesById: Record<string, MainChatMessageRecord> = {};
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return messagesById;
    }

    for (const [key, rawMessage] of Object.entries(value as Record<string, unknown>)) {
        if (!rawMessage || typeof rawMessage !== 'object' || Array.isArray(rawMessage)) {
            continue;
        }

        const message = rawMessage as Record<string, unknown>;
        const id = normalizeNullableString(message.id) ?? normalizeNullableString(key);
        if (!id) {
            continue;
        }

        const render = normalizeMessageRender(message.render);
        const candidate: MainChatMessageRecord = {
            id,
            uid: normalizeString(message.uid) || id,
            role: normalizeMessageRole(message.role),
            name: normalizeString(message.name),
            content: normalizeString(message.content),
            timestamp: normalizeString(message.timestamp),
            timestampTitle: normalizeString(message.timestampTitle),
            avatarUrl: normalizeString(message.avatarUrl),
            title: normalizeString(message.title),
            tokenCount: typeof message.tokenCount === 'number' && Number.isFinite(message.tokenCount)
                ? message.tokenCount
                : null,
            reasoningOpen: message.reasoningOpen === true,
            reasoningEditing: message.reasoningEditing === true,
            reasoningEditText: normalizeString(message.reasoningEditText),
            rootClassNames: normalizeStringList(message.rootClassNames),
            state: normalizeMessageState(message.state),
            regenerationStatus: normalizeNullableString(message.regenerationStatus),
            replyRetryAvailable: message.replyRetryAvailable === true,
            recoveryStatus: normalizeNullableString(message.recoveryStatus),
            recoveryStage: message.recoveryStage === 'fallback' ? 'fallback' : message.recoveryStage === 'primary' ? 'primary' : null,
            failureNoticeVisible: message.failureNoticeVisible === true,
            actionsExpanded: message.actionsExpanded === true,
            editing: message.editing === true,
            editText: normalizeString(message.editText),
            lastInContext: message.lastInContext === true,
            extraType: normalizeString(message.extraType),
            pinned: message.pinned === true,
            timer: normalizeString(message.timer),
            timerTitle: normalizeString(message.timerTitle),
            promptButtonVisible: message.promptButtonVisible === true,
            mediaDisplay: normalizeNullableString(message.mediaDisplay),
            inlineMediaText: message.inlineMediaText === true,
            reasoningState: normalizeNullableString(message.reasoningState),
            reasoningType: normalizeNullableString(message.reasoningType),
            ...(render && Object.keys(render).length > 0 ? { render } : {}),
        };

        // Reuse the previous normalized record when every field is identical so
        // memoized rows keep referential identity across snapshot rebuilds.
        const previousRecord = previous?.[id];
        messagesById[id] = previousRecord && messageRecordsShallowEqual(previousRecord, candidate)
            ? previousRecord
            : candidate;
    }

    return messagesById;
}

function normalizeSnapshot(input: MainChatSnapshotInput = {}, previousMessages?: Readonly<Record<string, MainChatMessageRecord>>) {
    const messagesById = normalizeMessages(input.messagesById, previousMessages);
    const orderedMessageIds = normalizeIdList(input.orderedMessageIds);
    const completeOrderedMessageIds = orderedMessageIds.length > 0
        ? orderedMessageIds
        : Object.keys(messagesById);
    const knownMessageIds = new Set(completeOrderedMessageIds);

    const composer = input.composer ?? {};
    const generation = input.generation ?? {};
    const streaming = input.streaming ?? {};
    const window = input.window ?? {};
    const scrollRestore = window.scrollRestore;
    const reply = window.replyViewport;
    const turnSummaries = normalizeTurnSummaries(input.turnSummaries);
    const normalizeTarget = (target: MainChatMessageTarget | null | undefined): MainChatMessageTarget | null => {
        const id = normalizeNullableString(target?.id);
        const uid = normalizeNullableString(target?.uid);
        return id && uid && knownMessageIds.has(id) ? { id, uid } : null;
    };

    return deepFreeze({
        chatId: normalizeNullableString(input.chatId),
        messagesById,
        orderedMessageIds: completeOrderedMessageIds,
        lastMessageTarget: normalizeTarget(input.lastMessageTarget),
        lastUserMessageTarget: normalizeTarget(input.lastUserMessageTarget),
        lastMessageEditable: input.lastMessageEditable === true,
        lastUserMessageEditable: input.lastUserMessageEditable === true,
        composer: {
            value: normalizeString(composer.value),
            activeContext: normalizeContext(composer.activeContext),
            focused: composer.focused === true,
            disabled: composer.disabled === true,
        },
        generation: {
            phase: normalizeGenerationPhase(generation.phase),
            activeMessageId: normalizeNullableString(generation.activeMessageId),
        },
        streaming: {
            phase: normalizeStreamingPhase(streaming.phase),
            activeMessageId: normalizeNullableString(streaming.activeMessageId),
            observedTokenCount: normalizeNonNegativeNumber(streaming.observedTokenCount),
        },
        window: {
            visibleMessageIds: normalizeIdList(window.visibleMessageIds, knownMessageIds),
            anchorMessageId: normalizeNullableString(window.anchorMessageId),
            showMoreVisible: window.showMoreVisible === true,
            scrollTop: normalizeNonNegativeNumber(window.scrollTop),
            scrollHeight: normalizeNonNegativeNumber(window.scrollHeight),
            clientHeight: normalizeNonNegativeNumber(window.clientHeight),
            replyViewport: reply && normalizeNullableString(reply.requestId) && knownMessageIds.has(reply.questionId)
                ? {
                    requestId: reply.requestId,
                    questionId: reply.questionId,
                    replyId: reply.replyId !== null && knownMessageIds.has(reply.replyId) ? reply.replyId : null,
                    finished: reply.finished === true,
                }
                : null,
            scrollRestore: scrollRestore && typeof scrollRestore === 'object'
                ? (() => {
                    const anchorMessageId = normalizeNullableString(scrollRestore.anchorMessageId);
                    return anchorMessageId
                        ? {
                            anchorMessageId,
                            anchorViewportOffset: normalizeFiniteNumber(scrollRestore.anchorViewportOffset),
                            scrollTop: normalizeNonNegativeNumber(scrollRestore.scrollTop),
                            wasNearBottom: scrollRestore.wasNearBottom === true,
                        }
                        : null;
                })()
                : null,
        },
        turnSummaries,
        greetings: {
            options: Array.isArray(input.greetings?.options)
                ? input.greetings.options.flatMap(option => {
                    if (!option || typeof option !== 'object') return [];
                    const value = option as { index?: unknown; text?: unknown };
                    return Number.isInteger(value.index) && typeof value.text === 'string'
                        ? [{ index: Number(value.index), text: value.text }]
                        : [];
                })
                : [],
            selectedIndex: Number.isInteger(input.greetings?.selectedIndex) ? Number(input.greetings?.selectedIndex) : null,
            canSelect: input.greetings?.canSelect === true,
            characterId: normalizeNullableString(input.greetings?.characterId),
            chatId: normalizeNullableString(input.greetings?.chatId),
        },
    }) as MainChatSnapshot;
}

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
