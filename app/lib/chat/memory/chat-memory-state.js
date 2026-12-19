import { requireGenerationShellContext } from '../../generation/service-shell.ts';
import { uuidv4 } from '../../utils/index.ts';
import {
    CHAT_MEMORY_METADATA_KEY,
    appendChatMemoryHistory,
    applySummariesToCoreChat,
    ensureChatMessageIds,
    getChatMemoryMetadata,
    reconcileChatMemory,
    resolveChatMemorySettings,
} from './chat-memory-core.js';

/**
 * Shared mutable state and foundational helpers for chat memory. The proxy and
 * the maintenance/runtime records are created once and exported by reference so
 * the service facade and the background engine observe the same live values.
 */

const shell = () => requireGenerationShellContext();
const state = new Proxy({}, {
    get(_, key) { return shell().state[key]; },
    set(_, key, value) { shell().state[key] = value; return true; },
});

/** Active maintenance loop state for the current chat only. */
const maintenance = {
    running: false,
    queue: [],
    abort: null,
    chatId: null,
    retryTimer: null,
};
const listeners = new Set();
/** Mutable per-chat runtime scalars, grouped so the maintenance engine can share them by reference. */
const runtime = {
    sessionGeneration: 0,
    actionRunning: null,
    foregroundStarting: false,
    mutationQueue: Promise.resolve(),
};

function serializeMutation(token, operation) {
    const task = runtime.mutationQueue.then(() => ownsSession(token) ? operation() : { ok: false, error: 'Chat changed before operation started' });
    runtime.mutationQueue = task.catch(() => {});
    return task;
}

function snapshotMemory() {
    const present = Object.hasOwn(state.chat_metadata, CHAT_MEMORY_METADATA_KEY);
    const value = present ? structuredClone(state.chat_metadata[CHAT_MEMORY_METADATA_KEY]) : undefined;
    return () => {
        if (present) state.chat_metadata[CHAT_MEMORY_METADATA_KEY] = value;
        else delete state.chat_metadata[CHAT_MEMORY_METADATA_KEY];
    };
}

function notify() {
    for (const listener of listeners) { try { listener(); } catch { /* observer isolation */ } }
}

function sessionToken() {
    return { chat: state.chat, metadata: state.chat_metadata, chatId: getCurrentChatId(), character: state.this_chid, generation: runtime.sessionGeneration };
}

function ownsSession(token) {
    return token.chat === state.chat && token.metadata === state.chat_metadata && token.chatId === getCurrentChatId() && token.character === state.this_chid && token.generation === runtime.sessionGeneration;
}

function recordHistory(action, turnKey, status, error) {
    const memory = getChatMemoryMetadata(state.chat_metadata);
    state.chat_metadata[CHAT_MEMORY_METADATA_KEY] = { ...memory, history: appendChatMemoryHistory(memory, { action, turnKey, status, ...(error ? { error } : {}), at: Date.now() }) };
}

async function saveMutation(action, turnKey, status = 'success', rollback = () => {}) {
    const token = sessionToken();
    recordHistory(action, turnKey, status, status === 'failed' ? 'Operation failed' : undefined);
    try {
        const saved = await shell().saveChatConditional(() => ownsSession(token));
        if (saved === false || saved == null) throw new Error('Could not save chat memory changes');
        if (!ownsSession(token)) return { ok: false, error: 'Chat changed before save completed' };
        shell().scheduleMainChatMessageListPanelRefresh?.();
        notify();
        return { ok: true };
    } catch {
        if (!ownsSession(token)) return { ok: false, error: 'Chat changed before save completed' };
        rollback();

        notify();
        return { ok: false, error: 'Could not save chat memory changes' };
    }
}

function getCurrentChatId() {
    return state.characters?.[state.this_chid]?.chat ?? null;
}

function isMemoryEligibleChat() {
    return Boolean(state.chat?.length && getCurrentChatId() && state.main_api === 'openai');
}

function hasSummaryConnection() {
    return state.online_status !== 'no_connection';
}

function getSettings() {
    return resolveChatMemorySettings(state.oai_settings, state.chat_metadata);
}

function writeBackSummaries(summaries) {
    const memory = getChatMemoryMetadata(state.chat_metadata);
    state.chat_metadata[CHAT_MEMORY_METADATA_KEY] = { ...memory, summaries };
}

function upsertSummaryRecord(next) {
    const memory = getChatMemoryMetadata(state.chat_metadata);
    const summaries = memory.summaries.filter(record => record.turnKey !== next.turnKey);
    summaries.push(next);
    summaries.sort((a, b) => (a.firstIndex ?? 0) - (b.firstIndex ?? 0));
    state.chat_metadata[CHAT_MEMORY_METADATA_KEY] = { ...memory, summaries };
}

function flushMemorySave() {
    // While a foreground generation streams, the next saveChatConditional on
    // that path picks up the mutated chat_metadata — never POST a competing
    // save mid-stream.
    if (!state.is_send_press) {
        const token = sessionToken();
        shell().saveChatConditional(() => ownsSession(token));
    }
    shell().scheduleMainChatMessageListPanelRefresh?.();
}

/**
 * Recomputes summary statuses for the live chat and persists them into
 * `chat_metadata.chat_memory`. Returns the reconcile result (with a
 * `changed` flag comparing persisted summaries) for further use.
 */
export function reconcileActiveChatMemory({ persist = true, ensureIds = false } = {}) {
    if (!isMemoryEligibleChat() || !getSettings().enabled) {
        return null;
    }
    if (ensureIds) {
        ensureChatMessageIds(state.chat, uuidv4);
    }
    const memory = getChatMemoryMetadata(state.chat_metadata);
    const result = reconcileChatMemory(state.chat, memory, getSettings().keepTurns);
    result.changed = JSON.stringify(memory.summaries) !== JSON.stringify(result.summaries);
    if (persist) {
        writeBackSummaries(result.summaries);
    }
    return result;
}

/**
 * Prompt-assembly hook. Collapses turns covered by active summaries into
 * pseudo messages before regex/WorldInfo/oai mapping. In dry runs (prompt
 * preview) nothing is persisted and no ids are assigned.
 * @param {object[]} coreChat
 * @param {{chat?: object[], dryRun?: boolean}} options
 * @returns {{items: object[], summarized: object[]}}
 */
export function applyChatMemoryToCoreChat(coreChat, { chat = null, dryRun = false } = {}) {
    const settings = getSettings();
    if (!settings.enabled || state.main_api !== 'openai' || !Array.isArray(coreChat)) {
        return { items: coreChat, summarized: [] };
    }
    const assemblyChat = Array.isArray(chat) ? chat : state.chat;
    // extra.id backfill is idempotent identity, not chat-state mutation — even
    // preview runs need it so turn keys resolve and the inspector shows the
    // real assembly shape.
    ensureChatMessageIds(assemblyChat, uuidv4);
    const memory = getChatMemoryMetadata(state.chat_metadata);
    if (!memory.summaries.length) {
        return { items: coreChat, summarized: [] };
    }
    const result = reconcileChatMemory(assemblyChat, memory, settings.keepTurns);
    if (!dryRun) {
        writeBackSummaries(result.summaries);
    }
    return applySummariesToCoreChat(coreChat, result.activeSummaries, {
        role: settings.role,
        wrap: settings.wrap,
        name1: state.name1,
        name2: state.name2,
    });
}

export {
    shell, state, maintenance, listeners, runtime,
    serializeMutation, snapshotMemory, notify, sessionToken, ownsSession,
    saveMutation, getCurrentChatId, isMemoryEligibleChat, hasSummaryConnection,
    getSettings, writeBackSummaries, upsertSummaryRecord, flushMemorySave,
};
