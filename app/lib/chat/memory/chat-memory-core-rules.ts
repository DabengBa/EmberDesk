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
} as const);

export type TurnSummaryStatus = (typeof TURN_SUMMARY_STATUS)[keyof typeof TURN_SUMMARY_STATUS];

/** Maximum automatic attempts per summary content version. */
export const CHAT_MEMORY_MAX_AUTO_ATTEMPTS = 2;
export const CHAT_MEMORY_ROLES = Object.freeze(['system', 'user', 'assistant'] as const);
export type ChatMemoryRole = (typeof CHAT_MEMORY_ROLES)[number];
export type TranslateFn = (key: string) => string;

export interface ChatTurnItem {
    index: number;
    id: string | null;
    isUser: boolean;
    isSystem: boolean;
    pinned: boolean;
}

export interface ChatTurn {
    items: ChatTurnItem[];
    replyCount?: number;
    index: number;
    startIndex: number;
    key: string | null;
    messageIds: Array<string | null>;
    closed: boolean;
    pinned: boolean;
}

export interface ChatLeadingGroup {
    items: ChatTurnItem[];
    pinned: boolean;
    indices: number[];
}

export interface ChatPartition {
    leading: ChatLeadingGroup;
    turns: ChatTurn[];
}

export interface ChatMemorySettings {
    enabled: boolean;
    keepTurns: number;
    prompt: string;
    wrap: string;
    role: string;
    maxTokens: number;
}

export interface ChatMemoryHistoryEntry {
    at: number;
    action: string;
    turnKey: string | null;
    status: 'success' | 'failed';
    error?: string;
}

export interface ChatMemorySummaryRecord {
    id: string;
    turnKey: string;
    turnIndex?: number;
    firstIndex?: number;
    messageIds?: Array<string | null>;
    contentHash?: string;
    lastAttemptHash?: string;
    text?: string;
    status?: TurnSummaryStatus | (string & {});
    retries?: number;
    manual?: boolean;
    stale?: boolean;
    createdAt?: number;
    updatedAt?: number;
    [key: string]: any;
}

export interface ChatMemoryMetadata {
    summaries: ChatMemorySummaryRecord[];
    notes: any[];
    history?: ChatMemoryHistoryEntry[];
    disabled?: boolean;
    keepTurns?: number;
    role?: string;
    prompt?: string;
    wrap?: string;
    maxTokens?: number;
    [key: string]: any;
}

export function getDefaultChatMemoryPrompt(translate: TranslateFn): string {
    return [
        translate('You are a chat-log summarizer. Below is one full session turn of a role-playing conversation.'),
        translate('Summarize what happened in this turn concisely: main actions, key decisions, emotional shifts, and unresolved threads.'),
        translate('Output only the summary body. Do not restate the original text, do not add a title or prefix, and keep the same language as the conversation.'),
    ].join('\n');
}

export function getDefaultChatMemoryWrap(translate: TranslateFn): string {
    return translate('[Earlier story recap]\n{{summary}}');
}

export function ensureChatMessageIds(chat: any[], idFactory: () => string): number {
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

export function partitionChatTurns(chat: any[]): ChatPartition {
    const leading: ChatLeadingGroup = { items: [], pinned: false, indices: [] };
    const draftTurns: Array<{ items: ChatTurnItem[]; replyCount: number }> = [];
    let current: { items: ChatTurnItem[]; replyCount: number } | null = null;
    const list = Array.isArray(chat) ? chat : [];

    for (let index = 0; index < list.length; index++) {
        const message = list[index];
        if (!message || typeof message !== 'object') {
            continue;
        }
        const item: ChatTurnItem = {
            index,
            id: typeof message?.extra?.id === 'string' && message.extra.id.length > 0 ? message.extra.id : null,
            isUser: !!message.is_user,
            isSystem: !!message.is_system,
            pinned: !!message?.extra?.pinned,
        };
        if (item.isUser) {
            if (current) {
                draftTurns.push(current);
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
        draftTurns.push(current);
    }

    const turns: ChatTurn[] = draftTurns.map((turn, turnIndex) => ({
        items: turn.items,
        replyCount: turn.replyCount,
        index: turnIndex,
        startIndex: turn.items[0].index,
        key: turn.items[0].id,
        messageIds: turn.items.map(item => item.id),
        closed: turn.replyCount > 0,
        pinned: turn.items.some(item => item.pinned),
    }));
    leading.pinned = leading.items.some(item => item.pinned);
    leading.indices = leading.items.map(item => item.index);

    return { leading, turns };
}

export function computeMemoryWindow(
    partition: { turns?: ChatTurn[] } | null | undefined,
    keepTurns: number,
): { verbatimTurnKeys: Set<string | null>; summarizableTurns: ChatTurn[] } {
    const turns = partition?.turns ?? [];
    const closed = turns.filter(turn => turn.closed);
    // keepTurns <= 0 means "nothing stays verbatim" — slice(-0) would keep all.
    const verbatim = keepTurns > 0
        ? new Set<string | null>(closed.slice(-keepTurns).map(turn => turn.key))
        : new Set<string | null>();
    const tail = turns.length ? turns[turns.length - 1] : null;
    const summarizableTurns = turns.filter(turn =>
        !verbatim.has(turn.key)
    && turn !== tail
    && !turn.pinned
    && turn.key !== null,
    );
    return { verbatimTurnKeys: verbatim, summarizableTurns };
}

export function extractTurnSourceText(
    chat: any[],
    turn: { items?: Array<{ index: number }> } | null | undefined,
    ignoreSymbol: string | symbol,
    stripMarkupForSummary: (content: unknown, invocations: readonly unknown[] | undefined) => string,
): string {
    const parts: string[] = [];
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

export interface ResolveSettingsDeps {
    CHAT_MEMORY_METADATA_KEY: string;
    CHAT_MEMORY_ROLES: readonly string[];
    getDefaultChatMemoryPrompt: () => string;
    getDefaultChatMemoryWrap: () => string;
}

export function resolveChatMemorySettings(
    oaiSettings: Record<string, any> | null | undefined,
    chatMetadata: Record<string, any> | null | undefined,
    deps: ResolveSettingsDeps,
): ChatMemorySettings {
    const { CHAT_MEMORY_METADATA_KEY: metaKey, CHAT_MEMORY_ROLES: roles, getDefaultChatMemoryPrompt: defaultPromptFn, getDefaultChatMemoryWrap: defaultWrapFn } = deps;
    const overrides = chatMetadata?.[metaKey] ?? {};
    const defaultPrompt = () => defaultPromptFn();
    const defaultWrap = () => defaultWrapFn();
    const keepTurnsRaw = overrides.keepTurns ?? oaiSettings?.chat_memory_keep_turns;
    const keepTurns = Number.isInteger(Number(keepTurnsRaw)) && Number(keepTurnsRaw) >= 1
        ? Number(keepTurnsRaw)
        : 5;
    const role = roles.includes(overrides.role)
        ? overrides.role
        : roles.includes(oaiSettings?.chat_memory_role)
            ? oaiSettings!.chat_memory_role
            : 'system';
    const globalPrompt = String(oaiSettings?.chat_memory_prompt ?? '') || defaultPrompt();
    const globalWrap = String(oaiSettings?.chat_memory_wrap ?? '') || defaultWrap();
    const globalMaxTokens = Number.isInteger(Number(oaiSettings?.chat_memory_max_tokens)) && Number(oaiSettings?.chat_memory_max_tokens) > 0
        ? Number(oaiSettings!.chat_memory_max_tokens)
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

export function appendChatMemoryHistory(memory: Record<string, any> | null | undefined, entry?: Record<string, any> | null): ChatMemoryHistoryEntry[] {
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

export function getChatMemoryMetadata(chatMetadata: Record<string, any> | null | undefined): ChatMemoryMetadata {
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

export function filterMemoryForBranch(
    memory: Record<string, any> | null | undefined,
    chat: any[],
    upToIndex: number,
): Record<string, any> | null {
    if (!memory || typeof memory !== 'object') {
        return null;
    }
    const survivingIds = new Set<string>();
    const list = Array.isArray(chat) ? chat : [];
    for (let i = 0; i <= Math.min(upToIndex, list.length - 1); i++) {
        const id = list[i]?.extra?.id;
        if (id !== undefined && id !== null) {
            survivingIds.add(id);
        }
    }
    const summaries = (Array.isArray(memory.summaries) ? memory.summaries : []).filter((record: any) =>
        Array.isArray(record?.messageIds)
    && record.messageIds.length > 0
    && record.messageIds.every((id: string) => survivingIds.has(id)),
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
