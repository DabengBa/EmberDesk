/** Pure chat-memory rules shared by the factory and dedicated helpers. */
export const CHAT_MEMORY_METADATA_KEY = 'chat_memory';
export const CHAT_MEMORY_HISTORY_LIMIT = 50;
export const TURN_SUMMARY_STATUS = Object.freeze({
    /** Masking the covered turn in prompt assembly and (later) display. */
    ACTIVE: 'active',
    /** Turn is inside the recent-verbatim window (or pinned): raw text stays. */
    EXPANDED: 'expanded',
    /** Covered content changed since the summary was generated. */
    STALE: 'stale',
    /** Queued for or currently in background generation. */
    PENDING: 'pending',
    /** Auto attempts exhausted; dormant until manual re-trigger or content change. */
    FAILED: 'failed',
});
/** Maximum automatic attempts per summary content version. */
export const CHAT_MEMORY_MAX_AUTO_ATTEMPTS = 2;
export const CHAT_MEMORY_ROLES = Object.freeze(['system', 'user', 'assistant']);

export function getDefaultChatMemoryPrompt(translate) {
    return [
        translate('You are a chat-log summarizer. Below is one full session turn of a role-playing conversation.'),
        translate('Summarize what happened in this turn concisely: main actions, key decisions, emotional shifts, and unresolved threads.'),
        translate('Output only the summary body. Do not restate the original text, do not add a title or prefix, and keep the same language as the conversation.'),
    ].join('\n');
}

export function getDefaultChatMemoryWrap(translate) {
    return translate('[Earlier story recap]\n{{summary}}');
}

export function ensureChatMessageIds(chat, idFactory) {
    if (!Array.isArray(chat)) {
        return 0;
    }
    let assigned = 0;
    for (const message of chat) {
        if (!message || typeof message !== 'object') {
            continue;
        }
        if (!message.extra || typeof message.extra !== 'object') {
            message.extra = {};
        }
        if (typeof message.extra.id !== 'string' || message.extra.id.length === 0) {
            message.extra.id = idFactory();
            assigned++;
        }
    }
    return assigned;
}

export function partitionChatTurns(chat) {
    const leading = { items: [] };
    const turns = [];
    let current = null;
    const list = Array.isArray(chat) ? chat : [];

    for (let index = 0; index < list.length; index++) {
        const message = list[index];
        if (!message || typeof message !== 'object') {
            continue;
        }
        const item = {
            index,
            id: typeof message?.extra?.id === 'string' && message.extra.id.length > 0 ? message.extra.id : null,
            isUser: !!message.is_user,
            isSystem: !!message.is_system,
            pinned: !!message?.extra?.pinned,
        };
        if (item.isUser) {
            if (current) {
                turns.push(current);
            }
            current = { items: [item], replyCount: 0 };
        } else if (current) {
            current.items.push(item);
            current.replyCount++;
        } else {
            leading.items.push(item);
        }
    }
    if (current) {
        turns.push(current);
    }

    turns.forEach((turn, turnIndex) => {
        turn.index = turnIndex;
        turn.startIndex = turn.items[0].index;
        turn.key = turn.items[0].id;
        turn.messageIds = turn.items.map(item => item.id);
        turn.closed = turn.replyCount > 0;
        turn.pinned = turn.items.some(item => item.pinned);
    });
    leading.pinned = leading.items.some(item => item.pinned);
    leading.indices = leading.items.map(item => item.index);

    return { leading, turns };
}

export function computeMemoryWindow(partition, keepTurns) {
    const turns = partition?.turns ?? [];
    const closed = turns.filter(turn => turn.closed);
    // keepTurns <= 0 means "nothing stays verbatim" — slice(-0) would keep all.
    const verbatim = keepTurns > 0
        ? new Set(closed.slice(-keepTurns).map(turn => turn.key))
        : new Set();
    const tail = turns.length ? turns[turns.length - 1] : null;
    const summarizableTurns = turns.filter(turn =>
        !verbatim.has(turn.key)
    && turn !== tail
    && !turn.pinned
    && turn.key !== null,
    );
    return { verbatimTurnKeys: verbatim, summarizableTurns };
}

export function extractTurnSourceText(chat, turn, ignoreSymbol, stripMarkupForSummary) {
    const parts = [];
    for (const item of turn?.items ?? []) {
        const message = chat[item.index];
        if (!message || typeof message !== 'object') {
            continue;
        }
        if (message.extra?.[ignoreSymbol]) {
            continue;
        }
        if (message.is_system) {
            continue;
        }
        const text = stripMarkupForSummary(message.mes, message.extra?.tool_invocations).trim();
        if (!text) {
            continue;
        }
        const name = String(message.name ?? '').trim();
        parts.push(name ? `${name}: ${text}` : text);
    }
    return parts.join('\n\n');
}

export function resolveChatMemorySettings(oaiSettings, chatMetadata, deps) {
    const { CHAT_MEMORY_METADATA_KEY, CHAT_MEMORY_ROLES, getDefaultChatMemoryPrompt, getDefaultChatMemoryWrap } = deps;
    const overrides = chatMetadata?.[CHAT_MEMORY_METADATA_KEY] ?? {};
    const defaultPrompt = () => getDefaultChatMemoryPrompt();
    const defaultWrap = () => getDefaultChatMemoryWrap();
    const keepTurnsRaw = overrides.keepTurns ?? oaiSettings?.chat_memory_keep_turns;
    const keepTurns = Number.isInteger(Number(keepTurnsRaw)) && Number(keepTurnsRaw) >= 1
        ? Number(keepTurnsRaw)
        : 5;
    const role = CHAT_MEMORY_ROLES.includes(overrides.role)
        ? overrides.role
        : CHAT_MEMORY_ROLES.includes(oaiSettings?.chat_memory_role)
            ? oaiSettings.chat_memory_role
            : 'system';
    const globalPrompt = String(oaiSettings?.chat_memory_prompt ?? '') || defaultPrompt();
    const globalWrap = String(oaiSettings?.chat_memory_wrap ?? '') || defaultWrap();
    const globalMaxTokens = Number.isInteger(Number(oaiSettings?.chat_memory_max_tokens)) && Number(oaiSettings.chat_memory_max_tokens) > 0
        ? Number(oaiSettings.chat_memory_max_tokens)
        : 400;
    return {
        enabled: typeof overrides.disabled === 'boolean'
            ? !overrides.disabled
            : !!(oaiSettings?.chat_memory_enabled ?? true),
        keepTurns,
        prompt: String(overrides.prompt ?? globalPrompt) || defaultPrompt(),
        wrap: String(overrides.wrap ?? globalWrap) || defaultWrap(),
        role,
        maxTokens: Number.isInteger(Number(overrides.maxTokens ?? globalMaxTokens)) && Number(overrides.maxTokens ?? globalMaxTokens) > 0
            ? Number(overrides.maxTokens ?? globalMaxTokens)
            : globalMaxTokens,
    };
}

export function appendChatMemoryHistory(memory, entry) {
    const history = Array.isArray(memory?.history) ? memory.history : [];
    return [...history, ...(entry ? [entry] : [])].filter(item => item && typeof item === 'object' && !Array.isArray(item))
        .slice(-CHAT_MEMORY_HISTORY_LIMIT).map(item => ({
            at: Number.isFinite(item.at) ? item.at : 0,
            action: ['settings', 'pin', 'regenerate', 'retry', 'automatic'].includes(item.action) ? item.action : 'unknown',
            turnKey: typeof item.turnKey === 'string' && /^[\w-]{1,128}$/.test(item.turnKey) ? item.turnKey : null,
            status: item.status === 'success' ? 'success' : 'failed',
            ...(item.error ? { error: 'Operation failed' } : {}),
        }));
}

export function getChatMemoryMetadata(chatMetadata) {
    const memory = chatMetadata?.[CHAT_MEMORY_METADATA_KEY];
    if (!memory || typeof memory !== 'object') {
        return { summaries: [], notes: [] };
    }
    return {
        ...memory,
        summaries: Array.isArray(memory.summaries) ? memory.summaries : [],
        notes: Array.isArray(memory.notes) ? memory.notes : [],
        history: appendChatMemoryHistory(memory),
    };
}

export function filterMemoryForBranch(memory, chat, upToIndex) {
    if (!memory || typeof memory !== 'object') {
        return null;
    }
    const survivingIds = new Set();
    const list = Array.isArray(chat) ? chat : [];
    for (let i = 0; i <= Math.min(upToIndex, list.length - 1); i++) {
        const id = list[i]?.extra?.id;
        if (id !== undefined && id !== null) {
            survivingIds.add(id);
        }
    }
    const summaries = (Array.isArray(memory.summaries) ? memory.summaries : []).filter(record =>
        Array.isArray(record?.messageIds)
    && record.messageIds.length > 0
    && record.messageIds.every(id => survivingIds.has(id)),
    );
    const settingKeys = ['disabled', 'keepTurns', 'role', 'prompt', 'wrap', 'maxTokens'];
    const settings = Object.fromEntries(settingKeys
        .filter(key => Object.hasOwn(memory, key))
        .map(key => [key, memory[key]]));
    if (!summaries.length && !(Array.isArray(memory.notes) && memory.notes.length) && !Object.keys(settings).length) {
        return null;
    }
    return {
        ...settings,
        summaries,
        notes: Array.isArray(memory.notes) ? memory.notes : [],
    };
}
