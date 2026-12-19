import { eventSource, event_types } from '../../events.ts';
import { uuidv4 } from '../../utils/index.ts';
import {
    CHAT_MEMORY_METADATA_KEY,
    TURN_SUMMARY_STATUS,
    ensureChatMessageIds,
    getChatMemoryMetadata,
    partitionChatTurns,
    reconcileChatMemory,
    resolveChatMemorySettings,
} from './chat-memory-core.js';
import {
    state, listeners, runtime, maintenance, notify, sessionToken, ownsSession,
    serializeMutation, snapshotMemory, saveMutation, isMemoryEligibleChat, hasSummaryConnection,
    getSettings, reconcileActiveChatMemory, applyChatMemoryToCoreChat,
} from './chat-memory-state.js';
import {
    enqueueTurnAction, kickQueue, clearRetryKick,
    scheduleMemoryMaintenance,
} from './chat-memory-maintenance.js';

/**
 * Chat memory service — public API surface for settings, projections, the
 * React list/panel snapshots and startup wiring. Background queue execution
 * lives in chat-memory-maintenance.js; shared live state in chat-memory-state.js.
 *
 * Background work deliberately bypasses `Generate('quiet')`: the summarization
 * request must not run the full card/WI/pipeline assembly, emit generation
 * lifecycle events, or fight the foreground abort controller. It identifies
 * the turn to summarize; the server assembles the model request.
 */

export function subscribeChatMemory(listener) { listeners.add(listener); return () => listeners.delete(listener); }

export function updateChatMemorySettings(overrides = {}) {
    if (!state.chat_metadata || !overrides || typeof overrides !== 'object') return { ok: false, error: 'No active chat' };
    const token = sessionToken();
    return serializeMutation(token, async () => {
        const rollback = snapshotMemory();
        const memory = getChatMemoryMetadata(state.chat_metadata);
        const next = { ...memory };
        const keys = { enabled: 'disabled', keepTurns: 'keepTurns', role: 'role', prompt: 'prompt', wrap: 'wrap', maxTokens: 'maxTokens' };
        for (const [key, stored] of Object.entries(keys)) {
            if (!Object.hasOwn(overrides, key)) continue;
            if (overrides[key] === null) delete next[stored];
            else next[stored] = key === 'enabled' ? !overrides[key] : overrides[key];
        }
        state.chat_metadata[CHAT_MEMORY_METADATA_KEY] = next;
        return saveMutation('settings', null, 'success', rollback);
    });
}

export function setChatMemoryPinned(turnKey, pinned) {
    const token = sessionToken();
    return serializeMutation(token, async () => {
        const turn = partitionChatTurns(state.chat).turns.find(item => item.key === turnKey);
        if (!turn || !ownsSession(token)) return { ok: false, error: 'Turn is no longer available' };
        const rollbackMemory = snapshotMemory();
        const previous = turn.items.map(item => ({ extra: state.chat[item.index].extra, present: Object.hasOwn(state.chat[item.index].extra, 'pinned'), value: state.chat[item.index].extra.pinned }));
        for (const item of turn.items) state.chat[item.index].extra.pinned = !!pinned;
        reconcileActiveChatMemory(); notify();
        return saveMutation('pin', turnKey, 'success', () => {
            rollbackMemory();
            for (const item of previous) { if (item.present) item.extra.pinned = item.value; else delete item.extra.pinned; }
        });
    });
}

export function regenerateChatMemoryTurn(turnKey) { return enqueueTurnAction(turnKey, 'regenerate'); }
export function retryChatMemoryTurn(turnKey) { return enqueueTurnAction(turnKey, 'retry'); }

export { applyChatMemoryToCoreChat };
export { scheduleMemoryMaintenance };
export { runImmediateMemoryConsolidation } from './chat-memory-maintenance.js';

/**
 * Display projection for the React main-chat list: each ACTIVE summary yields
 * a card anchored at the covered range's first visible message index
 * (messageIds are positional ids used by the store's messagesById).
 * @returns {object[]}
 */
export function getChatMemoryDisplayItems() {
    if (!getSettings().enabled || state.main_api !== 'openai' || !Array.isArray(state.chat) || !state.chat.length) {
        return [];
    }
    ensureChatMessageIds(state.chat, uuidv4);
    const memory = getChatMemoryMetadata(state.chat_metadata);
    if (!memory.summaries.length) {
        return [];
    }
    const result = reconcileChatMemory(state.chat, memory, getSettings().keepTurns);
    const idToIndex = new Map();
    state.chat.forEach((message, index) => {
        const id = message?.extra?.id;
        if (id !== undefined && id !== null) {
            idToIndex.set(id, index);
        }
    });
    return result.summaries
        .filter(record => record.status === TURN_SUMMARY_STATUS.ACTIVE)
        .map(record => {
            const covered = (Array.isArray(record.messageIds) ? record.messageIds : [])
                .map(id => idToIndex.get(id))
                .filter(index => index !== undefined)
                .map(String);
            if (!covered.length) {
                return null;
            }
            return {
                summaryId: String(record.id ?? ''),
                turnKey: String(record.turnKey ?? ''),
                turnIndex: Number.isInteger(record.turnIndex) ? record.turnIndex : 0,
                anchorMessageId: covered[0],
                coveredMessageIds: covered,
                text: String(record.text ?? ''),
                stale: record.stale === true,
                manual: record.manual === true,
            };
        })
        .filter(Boolean);
}

/** Read-only snapshot for the (P3) memory panel and Inspector. */
export function getChatMemoryView() {
    if (!isMemoryEligibleChat()) {
        return null;
    }
    ensureChatMessageIds(state.chat, uuidv4);
    const memory = getChatMemoryMetadata(state.chat_metadata);
    const result = reconcileChatMemory(state.chat, memory, getSettings().keepTurns);
    const settings = getSettings();
    const overrides = {};
    for (const key of ['keepTurns', 'role', 'prompt', 'wrap', 'maxTokens']) {
        if (Object.hasOwn(memory, key)) overrides[key] = memory[key];
    }
    if (typeof memory.disabled === 'boolean') overrides.enabled = !memory.disabled;
    return {
        settings,
        overrides,
        globalSettings: resolveChatMemorySettings(state.oai_settings, {}),
        history: memory.history ?? [],
        turns: result.partition.turns.map(turn => {
            const summary = result.summaries.find(record => record.turnKey === turn.key) ?? null;
            return { key: turn.key, index: turn.index, pinned: turn.pinned, eligible: result.summarizableTurns.includes(turn), status: summary?.status ?? null, summary, running: !!runtime.actionRunning && ownsSession(runtime.actionRunning.token) && runtime.actionRunning.turnKey === turn.key };
        }),
        enabled: getSettings().enabled,
        keepTurns: getSettings().keepTurns,
        summaries: result.summaries,
        notes: memory.notes,
        stats: result.stats,
        partition: result.partition,
        queueDepth: maintenance.queue.filter(job => ownsSession(job.token)).length,
        running: maintenance.running,
    };
}

function handleChatTeardown() {
    runtime.sessionGeneration++;
    runtime.foregroundStarting = false;
    clearRetryKick();
    maintenance.abort?.abort();
    for (const job of maintenance.queue.splice(0)) job.resolve?.({ ok: false, error: 'Chat changed before summary started' });
    maintenance.chatId = null;
    notify();
}

function handleChatLoaded() {
    handleChatTeardown();
    // scheduleMemoryMaintenance reconciles, persists changed statuses,
    // queues pending jobs, and kicks the loop — one entry point covers all.
    scheduleMemoryMaintenance();
}

function handleGenerationEnded() {
    runtime.foregroundStarting = false;
    scheduleMemoryMaintenance();
    kickQueue();
}

function handleGenerationStarted() {
    // Foreground always wins: abort any in-flight summary request — the
    // aborted turn reverts to STALE and is re-queued by the reconcile inside
    // scheduleMemoryMaintenance (its retry budget is not consumed).
    runtime.foregroundStarting = true;
    maintenance.abort?.abort();
    // GENERATION_STARTED fires a few statements before is_send_press flips —
    // defer the kick so the loop's gate observes the pressed state.
    setTimeout(() => { runtime.foregroundStarting = false; scheduleMemoryMaintenance(); kickQueue(); }, 0);
}

function handleHistoryMutation() {
    // Cheap status refresh: expansion/invalidation is authoritative at the
    // next assembly anyway; this keeps persisted metadata and the (P3) panel
    // accurate between sends.
    scheduleMemoryMaintenance();
}

function handleOnlineStatusChanged() {
    if (!hasSummaryConnection()) {
        maintenance.abort?.abort();
        maintenance.queue = maintenance.queue.filter(job => job.action);
        return;
    }
    scheduleMemoryMaintenance();
}

/** Called once from script.js startup after shell context registration. */
export function initChatMemory() {
    eventSource.on(event_types.CHAT_LOADED, handleChatLoaded);
    eventSource.on(event_types.GENERATION_ENDED, handleGenerationEnded);
    eventSource.on(event_types.GENERATION_STARTED, handleGenerationStarted);
    eventSource.on(event_types.GENERATION_STOPPED, handleGenerationEnded);
    eventSource.on(event_types.MESSAGE_DELETED, handleHistoryMutation);
    eventSource.on(event_types.MESSAGE_EDITED, handleHistoryMutation);
    eventSource.on(event_types.MESSAGE_UPDATED, handleHistoryMutation);
    eventSource.on(event_types.CHAT_CHANGED, handleChatTeardown);
    eventSource.on(event_types.ONLINE_STATUS_CHANGED, handleOnlineStatusChanged);
}
