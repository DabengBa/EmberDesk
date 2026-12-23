import {
    buildChatMessageRenderDescriptor,
} from './messages/chat-message-render-descriptor.ts';

type ChatMessageRenderDescriptor = ReturnType<typeof buildChatMessageRenderDescriptor>;
import {
    buildChatMessageRichBodyRender,
    type FormatMessageFn,
} from './messages/chat-message-render-service.ts';
import { getMessageUid } from './messages/message-uid.ts';
import type { MainChatMessageUiState } from './main-chat-row-state.ts';

export type MainChatMessageState = 'finalized' | 'editing' | 'streaming' | 'error';

export interface MainChatMessageTimer {
    timerValue?: string;
    timerTitle?: string;
}

export interface MainChatMessageRecordOptions {
    messageId?: number;
    timestamp?: string;
    formatMessage?: FormatMessageFn;
    avatarUrlForMessage?: (message: Record<string, any>, messageId: number) => string;
    timestampTitleForMessage?: (message: Record<string, any>, messageId: number) => string;
    messageUi?: MainChatMessageUiState;
    mediaDisplay?: string | null;
    mediaIndex?: number;
    timerForMessage?: (message: Record<string, any>, messageId: number) => MainChatMessageTimer | null | undefined;
    mediaDisplayForMessage?: ((message: Record<string, any>, messageId: number) => string | null | undefined) | null;
    hasItemizedPromptForMessage?: (message: Record<string, any>, messageId: number) => boolean;
    includeRender?: boolean;
}

export interface MainChatMessageRecord {
    id: string;
    uid: string;
    role: ChatMessageRenderDescriptor['role'];
    name: string;
    content: string;
    timestamp: string;
    timestampTitle: string;
    avatarUrl: string;
    title: string;
    tokenCount: number | null;
    reasoningOpen: boolean;
    reasoningEditing: boolean;
    reasoningEditText: string;
    rootClassNames: string[];
    state: MainChatMessageState;
    timer: string;
    timerTitle: string;
    promptButtonVisible: boolean;
    mediaDisplay: string | null;
    inlineMediaText: boolean;
    reasoningState: 'thinking' | 'done' | 'hidden' | null;
    reasoningType: string | null;
    regenerationStatus: string | null;
    replyRetryAvailable: boolean;
    recoveryStatus: string | null;
    recoveryStage: 'primary' | 'fallback' | null;
    failureNoticeVisible: boolean;
    actionsExpanded: boolean;
    editing: boolean;
    editText: string;
    lastInContext: boolean;
    extraType: string;
    pinned: boolean;
    render?: {
        messageHtml: string;
        reasoningHtml: string;
        mediaHtml: string;
        fileHtml: string;
        biasHtml: string;
    };
}

interface ProjectionCacheEntry {
    message: Record<string, any>;
    index: number;
    sig: string | null;
    ui: MainChatMessageUiState | undefined;
    record: MainChatMessageRecord;
}

interface LastProjectionCache {
    chatId: string | null;
    chat: Array<Record<string, any>>;
    length: number;
    epoch: number;
    allowExternalMedia: boolean;
    entries: Map<string, ProjectionCacheEntry>;
}

function normalizeString(value: unknown, fallback = ''): string {
    return typeof value === 'string' ? value : fallback;
}

function normalizeMessageState(
    message: Record<string, any> | null | undefined,
    descriptor: ChatMessageRenderDescriptor | null | undefined,
    messageUi: MainChatMessageUiState = {},
): MainChatMessageState {
    if (descriptor?.flags?.isError) {
        return 'error';
    }
    if (messageUi?.editing === true) {
        return 'editing';
    }
    if (message?.extra?.streaming === true || message?.streaming === true) {
        return 'streaming';
    }
    if (message?.extra?.editing === true || message?.editing === true) {
        return 'editing';
    }
    return 'finalized';
}

function normalizeMessageId(messageId: unknown): number {
    const numericId = Number(messageId);
    if (!Number.isInteger(numericId) || numericId < 0) {
        throw new TypeError('Main chat message projection requires a non-negative integer messageId');
    }
    return numericId;
}

/**
 * Project one stored chat record into the DOM-free browser message model.
 */
export function buildMainChatMessageRecord(
    message: Record<string, any>,
    {
        messageId,
        timestamp = '',
        formatMessage,
        avatarUrlForMessage = () => '',
        timestampTitleForMessage = () => '',
        messageUi = {},
        mediaDisplay,
        mediaIndex,
        timerForMessage = () => null,
        mediaDisplayForMessage = null,
        hasItemizedPromptForMessage = () => false,
        includeRender = true,
    }: MainChatMessageRecordOptions = {},
): MainChatMessageRecord {
    const numericMessageId = normalizeMessageId(messageId);
    const descriptor = buildChatMessageRenderDescriptor(message, {
        messageId: numericMessageId,
        timestamp,
    });
    const hasMedia = Array.isArray(message?.extra?.media) && message.extra.media.length > 0;
    const resolvedMediaDisplay = hasMedia
        ? normalizeString(mediaDisplayForMessage?.(message, numericMessageId) ?? mediaDisplay) || null
        : null;
    const render = includeRender
        ? buildChatMessageRichBodyRender(message, {
            messageId: numericMessageId,
            formatMessage,
            mediaDisplay: resolvedMediaDisplay ?? mediaDisplay ?? undefined,
            mediaIndex,
        })
        : null;
    const content = typeof message?.extra?.display_text === 'string'
        ? message.extra.display_text
        : normalizeString(message?.mes);
    const reasoningOpen = typeof messageUi.reasoningOpen === 'boolean'
        ? messageUi.reasoningOpen
        : message?.extra?.reasoning_open === true;
    const reasoningEditing = messageUi.reasoningEditing === true;
    const reasoningEditText = normalizeString(
        messageUi.reasoningEditText,
        normalizeString(message?.extra?.reasoning),
    );
    const timer = timerForMessage(message, numericMessageId) ?? {};
    const messageState = normalizeMessageState(message, descriptor, messageUi);
    const reasoningState = message?.extra?.reasoning
        ? (messageState === 'streaming' ? 'thinking' : 'done')
        : message?.extra?.reasoning_duration
            ? 'hidden'
            : null;

    return {
        id: String(numericMessageId),
        uid: getMessageUid(message),
        role: descriptor.role,
        name: normalizeString(message?.name),
        content,
        timestamp: normalizeString(timestamp),
        timestampTitle: normalizeString(timestampTitleForMessage(message, numericMessageId)),
        avatarUrl: normalizeString(avatarUrlForMessage(message, numericMessageId)),
        title: normalizeString(message?.title),
        tokenCount: typeof message?.extra?.token_count === 'number' ? message.extra.token_count : null,
        reasoningOpen,
        reasoningEditing,
        reasoningEditText,
        rootClassNames: [
            ...(descriptor.flags.hasReasoning || reasoningEditing ? ['reasoning'] : []),
            ...(message?.extra?.isSmallSys === true ? ['smallSysMes'] : []),
            ...(Array.isArray(message?.extra?.tool_invocations) ? ['toolCall'] : []),
            ...(descriptor.flags.isPipelineHidden ? ['replyPipelineHidden'] : []),
        ],
        state: messageState,
        timer: normalizeString(timer.timerValue),
        timerTitle: normalizeString(timer.timerTitle),
        promptButtonVisible: message?.is_user !== true
            && hasItemizedPromptForMessage(message, numericMessageId) === true,
        mediaDisplay: resolvedMediaDisplay,
        inlineMediaText: hasMedia && message?.extra?.inline_image === false,
        reasoningState,
        reasoningType: normalizeString(message?.extra?.reasoning_type) || null,
        regenerationStatus: normalizeString(messageUi.regenerationStatus).trim() || null,
        replyRetryAvailable: messageUi.replyRetryAvailable === true,
        recoveryStatus: normalizeString(messageUi.recoveryStatus).trim() || null,
        recoveryStage: messageUi.recoveryStage === 'fallback'
            ? 'fallback'
            : messageUi.recoveryStage === 'primary'
                ? 'primary'
                : null,
        failureNoticeVisible: messageUi.failureNoticeVisible === true,
        actionsExpanded: messageUi.actionsExpanded === true,
        editing: messageUi.editing === true
            || message?.extra?.editing === true
            || message?.editing === true,
        editText: normalizeString(messageUi.editText, content),
        lastInContext: messageUi.lastInContext === true,
        extraType: normalizeString(message?.extra?.type),
        pinned: message?.extra?.pinned === true,
        ...(render ? {
            render: {
                messageHtml: render.messageHtml,
                reasoningHtml: render.reasoningHtml,
                mediaHtml: render.mediaHtml,
                fileHtml: render.fileHtml,
                biasHtml: render.biasHtml,
            },
        } : {}),
    };
}

function normalizeMessageIds(value: unknown): string[] {
    if (!Array.isArray(value)) {
        return [];
    }

    const seen = new Set<string>();
    return value
        .map(item => normalizeString(item).trim())
        .filter(id => {
            if (!id || seen.has(id)) {
                return false;
            }
            seen.add(id);
            return true;
        });
}

let formatEpoch = 0;

/**
 * Previous projection keyed by message uid, used to reuse unchanged message
 * records between snapshot rebuilds. Reuse is only attempted when the chat
 * array reference, length, and format epoch are all unchanged — membership
 * changes (insert/delete/load-more) always recompute because message
 * formatting depends on depth, which shifts with chat membership.
 */
let lastProjection: LastProjectionCache | null = null;

/**
 * Invalidates the record-reuse cache. Callers bump this when display
 * semantics outside the message objects change (display settings, regex).
 */
export function invalidateMainChatRenderProjection(): void {
    formatEpoch += 1;
    lastProjection = null;
}

function hashText(value: string): string {
    let hash = 0x811c9dc5;
    for (let index = 0; index < value.length; index++) {
        hash ^= value.charCodeAt(index);
        hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(36);
}

/**
 * Content signature covering every display-relevant field of a stored
 * message, including in-place `extra`/`mes` mutations that reference
 * comparison cannot see. Returns null when the message cannot be serialized,
 * which safely disables reuse for that entry.
 */
function messageContentSignature(message: Record<string, any> | null | undefined): string | null {
    try {
        return hashText(JSON.stringify(message ?? null));
    } catch {
        return null;
    }
}

function shallowUiEqual(left: MainChatMessageUiState | undefined, right: MainChatMessageUiState | undefined): boolean {
    if (left === right) {
        return true;
    }
    const a: Record<string, unknown> = left && typeof left === 'object' ? left : {};
    const b: Record<string, unknown> = right && typeof right === 'object' ? right : {};
    const aKeys = Object.keys(a);
    const bKeys = Object.keys(b);
    return aKeys.length === bKeys.length && aKeys.every(key => a[key] === b[key]);
}

function tryReuseProjectedRecord({
    entries,
    uid,
    message,
    index,
    sig,
    ui,
}: {
    entries: Map<string, ProjectionCacheEntry>;
    uid: string;
    message: Record<string, any>;
    index: number;
    sig: string | null;
    ui: MainChatMessageUiState | undefined;
}): MainChatMessageRecord | null {
    const prev = entries.get(uid);
    if (!prev || prev.message !== message || prev.index !== index || prev.sig !== sig || sig === null) {
        return null;
    }
    return shallowUiEqual(prev.ui, ui) ? prev.record : null;
}

export interface MainChatSnapshotFromLegacyChatOptions<TGreetings = any> {
    chat?: Array<Record<string, any>>;
    chatId?: string | null;
    formatMessage?: FormatMessageFn;
    allowExternalMedia?: boolean;
    avatarUrlForMessage?: (message: Record<string, any>, messageId: number) => string;
    timestampTitleForMessage?: (message: Record<string, any>, messageId: number) => string;
    timestampForMessage?: (message: Record<string, any>, messageId: number) => string;
    timerForMessage?: (message: Record<string, any>, messageId: number) => MainChatMessageTimer | null | undefined;
    mediaDisplayForMessage?: ((message: Record<string, any>, messageId: number) => string | null | undefined) | null;
    hasItemizedPromptForMessage?: (message: Record<string, any>, messageId: number) => boolean;
    visibleMessageIds?: string[];
    composer?: Record<string, any>;
    generation?: Record<string, any>;
    streaming?: Record<string, any>;
    window?: Record<string, any>;
    messageUiById?: Record<string, MainChatMessageUiState>;
    turnSummaries?: any[];
    greetings?: TGreetings;
}

/**
 * Project the in-memory chat array into the main-chat store snapshot shape.
 * The caller supplies UI control snapshots because this module deliberately
 * has no knowledge of DOM controls or legacy runtime globals.
 */
export function buildMainChatSnapshotFromLegacyChat<TGreetings = any>({
    chat = [],
    chatId = null,
    formatMessage,
    allowExternalMedia = false,
    avatarUrlForMessage = () => '',
    timestampTitleForMessage = () => '',
    timestampForMessage = () => '',
    timerForMessage,
    mediaDisplayForMessage,
    hasItemizedPromptForMessage,
    visibleMessageIds,
    composer = {},
    generation = {},
    streaming = {},

    window = {},
    messageUiById = {},
    turnSummaries = [],
    greetings = {} as TGreetings,
}: MainChatSnapshotFromLegacyChatOptions<TGreetings> = {}) {
    if (!Array.isArray(chat)) {
        throw new TypeError('Main chat snapshot projection requires a chat array');
    }

    const messagesById: Record<string, MainChatMessageRecord> = {};
    const orderedMessageIds: string[] = [];
    let lastUserIndex = -1;
    const requestedVisibleMessageIds = Array.isArray(window.visibleMessageIds)
        ? normalizeMessageIds(window.visibleMessageIds)
        : Array.isArray(visibleMessageIds)
            ? normalizeMessageIds(visibleMessageIds)
            : null;

    chat.forEach((message, messageId) => {
        orderedMessageIds.push(String(messageId));
        if (message?.is_user) lastUserIndex = messageId;
    });

    const targetAt = (index: number): { id: string; uid: string } | null => {
        const uid = index < 0 ? '' : getMessageUid(chat[index]);
        return uid ? { id: String(index), uid } : null;
    };
    const lastIndex = chat.length - 1;

    const knownMessageIdSet = new Set(orderedMessageIds);
    const visibleIds = (requestedVisibleMessageIds ?? orderedMessageIds)
        .filter(id => knownMessageIdSet.has(id));

    const normalizedChatId = normalizeString(chatId).trim() || null;
    const prevProjection = lastProjection;
    const canReuse = prevProjection !== null
        && prevProjection.chatId === normalizedChatId
        && prevProjection.length === chat.length
        && prevProjection.epoch === formatEpoch;
    const reusePolicy = canReuse && prevProjection.allowExternalMedia === allowExternalMedia;
    const nextEntries = new Map<string, ProjectionCacheEntry>();

    for (const id of visibleIds) {
        const messageId = Number(id);
        const message = chat[messageId];
        const uid = getMessageUid(message);
        const sig = canReuse ? messageContentSignature(message) : null;
        const ui = messageUiById[id];
        const reused = reusePolicy && prevProjection
            ? tryReuseProjectedRecord({ entries: prevProjection.entries, uid, message, index: messageId, sig, ui })
            : null;
        if (reused) {
            messagesById[id] = reused;
            nextEntries.set(uid, { message, index: messageId, sig, ui, record: reused });
            continue;
        }
        const timestamp = timestampForMessage(message, messageId);
        const record = buildMainChatMessageRecord(message, {
            messageId,
            timestamp: normalizeString(timestamp),
            formatMessage,
            avatarUrlForMessage,
            timestampTitleForMessage,
            messageUi: messageUiById[id],
            timerForMessage,
            mediaDisplayForMessage,
            hasItemizedPromptForMessage,
        });
        messagesById[id] = record;
        nextEntries.set(uid, { message, index: messageId, sig: sig ?? messageContentSignature(message), ui, record });
    }

    lastProjection = normalizedChatId !== null
        ? { chatId: normalizedChatId, chat, length: chat.length, epoch: formatEpoch, allowExternalMedia, entries: nextEntries }
        : null;

    return {
        chatId: normalizedChatId,
        messagesById,
        orderedMessageIds,
        lastMessageTarget: targetAt(lastIndex),
        lastUserMessageTarget: targetAt(lastUserIndex),
        lastMessageEditable: lastIndex >= 0 && chat[lastIndex]?.extra?.type !== 'assistant_message',
        lastUserMessageEditable: lastUserIndex >= 0 && chat[lastUserIndex]?.extra?.type !== 'assistant_message',
        composer: {
            value: normalizeString(composer.value),
            activeContext: composer.activeContext,
            focused: composer.focused === true,
            disabled: composer.disabled === true,
        },
        generation: {
            phase: generation.phase,
            activeMessageId: generation.activeMessageId ?? null,
        },
        streaming: {
            phase: streaming.phase,
            activeMessageId: streaming.activeMessageId ?? null,
            observedTokenCount: streaming.observedTokenCount ?? 0,
        },

        window: {
            visibleMessageIds: visibleIds,
            anchorMessageId: normalizeString(window.anchorMessageId).trim() || null,
            showMoreVisible: window.showMoreVisible === true,
            scrollTop: window.scrollTop ?? 0,
            scrollHeight: window.scrollHeight ?? 0,
            clientHeight: window.clientHeight ?? 0,
            scrollRestore: window.scrollRestore ?? null,
            replyViewport: window.replyViewport ?? null,
        },
        turnSummaries: Array.isArray(turnSummaries) ? turnSummaries : [],
        greetings,
    };
}
