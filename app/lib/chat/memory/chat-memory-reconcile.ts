import type {
    ChatMemoryMetadata,
    ChatMemorySummaryRecord,
    ChatPartition,
    ChatTurn,
    TURN_SUMMARY_STATUS as TurnSummaryStatusMap,
} from './chat-memory-core-rules.ts';

export interface ReconcilePendingItem {
    turn: ChatTurn;
    contentHash: string;
    retries: number;
    record: ChatMemorySummaryRecord | null;
}

export interface ReconcileResult {
    partition: ChatPartition;
    summarizableTurns: ChatTurn[];
    verbatimTurnKeys: Set<string | null>;
    summaries: ChatMemorySummaryRecord[];
    activeSummaries: ChatMemorySummaryRecord[];
    pending: ReconcilePendingItem[];
    stats: {
        totalTurns: number;
        verbatimTurns: number;
        summarizedTurns: number;
    };
    changed?: boolean;
}

export interface ReconcileDeps {
    TURN_SUMMARY_STATUS: typeof TurnSummaryStatusMap;
    CHAT_MEMORY_MAX_AUTO_ATTEMPTS: number;
    computeTurnHash: (chat: any[], turn: ChatTurn) => string;
    computeMemoryWindow: (partition: ChatPartition, keepTurns: number) => {
        verbatimTurnKeys: Set<string | null>;
        summarizableTurns: ChatTurn[];
    };
    partitionChatTurns: (chat: any[]) => ChatPartition;
}

interface ClassifyOutcome {
    push: boolean;
    queue: boolean;
}

interface ReconcileContext {
    turnById: Map<string, ChatTurn>;
    hashOf: (turn: ChatTurn) => string;
    verbatimTurnKeys: Set<string | null>;
    summarizableKeys: Set<string | null>;
    deps: ReconcileDeps;
}

/** Reconciliation: matches stored summaries to turns and queues refresh work. */
function buildTurnById(partition: ChatPartition): Map<string, ChatTurn> {
    const turnById = new Map<string, ChatTurn>();
    for (const turn of partition.turns) {
        for (const id of turn.messageIds) {
            if (id !== null) {
                turnById.set(id, turn);
            }
        }
    }
    const leadingItems = partition.leading?.items ?? [];
    if (leadingItems.length) {
        // Leading-group messages (before the first user message) resolve to
        // a synthetic turn so leading summaries are anchored, not destroyed.
        const leadingTurn: ChatTurn = {
            items: leadingItems,
            index: -1,
            startIndex: leadingItems[0].index,
            key: leadingItems[0].id,
            messageIds: leadingItems.map(item => item.id),
            closed: true,
            pinned: partition.leading.pinned === true,
        };
        for (const id of leadingTurn.messageIds) {
            if (id !== null) {
                turnById.set(id, leadingTurn);
            }
        }
    }
    return turnById;
}

function classifyStale(
    record: ChatMemorySummaryRecord,
    next: ChatMemorySummaryRecord,
    turnHash: string,
    attempts: number,
    canQueue: boolean,
    deps: ReconcileDeps,
): ClassifyOutcome {
    const { TURN_SUMMARY_STATUS, CHAT_MEMORY_MAX_AUTO_ATTEMPTS } = deps;
    if (record.status === TURN_SUMMARY_STATUS.FAILED && record.lastAttemptHash === turnHash) {
        // Attempts already exhausted for this exact content version.
        return { push: true, queue: false };
    }
    if (record.status === TURN_SUMMARY_STATUS.FAILED || attempts >= CHAT_MEMORY_MAX_AUTO_ATTEMPTS) {
        // Content moved past the failed version (or attempt cap reached):
        // drop the failed record so the fresh version gets a clean budget.
        if (record.status !== TURN_SUMMARY_STATUS.FAILED) {
            next.status = TURN_SUMMARY_STATUS.FAILED;
            return { push: true, queue: false };
        }
        return { push: false, queue: false };
    }
    next.status = TURN_SUMMARY_STATUS.STALE;
    next.retries = attempts;
    return { push: true, queue: canQueue };
}

function classifySameContent(
    record: ChatMemorySummaryRecord,
    next: ChatMemorySummaryRecord,
    attempts: number,
    canQueue: boolean,
    deps: ReconcileDeps,
): ClassifyOutcome {
    const { TURN_SUMMARY_STATUS, CHAT_MEMORY_MAX_AUTO_ATTEMPTS } = deps;
    const hasText = typeof record.text === 'string' && record.text.trim().length > 0;
    let queue = false;
    if (hasText && record.status !== TURN_SUMMARY_STATUS.FAILED) {
        // Usable summary for this exact content — mask or expand per window.
        next.status = next._expanded ? TURN_SUMMARY_STATUS.EXPANDED : TURN_SUMMARY_STATUS.ACTIVE;
    } else if (record.status === TURN_SUMMARY_STATUS.PENDING) {
        next.status = TURN_SUMMARY_STATUS.PENDING; // re-queued in pass 2
    } else if (record.status === TURN_SUMMARY_STATUS.FAILED || attempts >= CHAT_MEMORY_MAX_AUTO_ATTEMPTS) {
        next.status = TURN_SUMMARY_STATUS.FAILED;
    } else {
        // Failed attempt (or textless record) with retry budget left.
        next.status = TURN_SUMMARY_STATUS.STALE;
        next.retries = attempts;
        queue = canQueue;
    }
    return { push: true, queue };
}

function classifyRecord(
    record: ChatMemorySummaryRecord,
    next: ChatMemorySummaryRecord,
    turn: ChatTurn,
    values: ReconcileContext & { turnHash: string; sameContent: boolean; attempts: number },
): ClassifyOutcome {
    const { turnHash, sameContent, attempts, verbatimTurnKeys, summarizableKeys, deps } = values;
    const { TURN_SUMMARY_STATUS } = deps;
    const expanded = verbatimTurnKeys.has(turn.key) || turn.pinned;
    const canQueue = summarizableKeys.has(turn.key);
    next.stale = !sameContent;

    if (next.manual) {
        // User-edited text is never auto-overwritten; it keeps masking with
        // a `stale` flag the UI can surface.
        next.status = expanded ? TURN_SUMMARY_STATUS.EXPANDED : TURN_SUMMARY_STATUS.ACTIVE;
        return { push: true, queue: false };
    }
    if (!sameContent) {
        return classifyStale(record, next, turnHash, attempts, canQueue, deps);
    }
    next.stale = false;
    next._expanded = expanded;
    const outcome = classifySameContent(record, next, attempts, canQueue, deps);
    delete next._expanded;
    return outcome;
}

function reconcileRecords(
    memory: ChatMemoryMetadata,
    _chat: any[],
    context: ReconcileContext,
): { summaries: ChatMemorySummaryRecord[]; pending: ReconcilePendingItem[] } {
    const { turnById, hashOf } = context;
    const summaries: ChatMemorySummaryRecord[] = [];
    const pending: ReconcilePendingItem[] = [];
    const resolvedTurnKeys = new Set<string | null>();
    for (const record of memory.summaries) {
        if (!record || typeof record !== 'object') {
            continue;
        }
        const coveredIds = Array.isArray(record.messageIds) ? record.messageIds : [];
        const matchedCoveredId = coveredIds.find((id): id is string => id !== null && turnById.has(id));
        const turn = turnById.get(record.turnKey)
            ?? (matchedCoveredId ? turnById.get(matchedCoveredId) : undefined)
            ?? null;
        if (!turn || turn.messageIds.some(id => id === null)) {
            continue; // anchored turn gone entirely
        }
        if (resolvedTurnKeys.has(turn.key)) {
            continue; // another record already claimed this (merged) turn
        }
        resolvedTurnKeys.add(turn.key);
        // Positional bookkeeping drifts on every merge/delete — refresh from
        // the resolved turn so identifiers and {{turnIndex}} stay honest.
        const next: ChatMemorySummaryRecord = { ...record, turnIndex: turn.index, firstIndex: turn.startIndex };
        const turnHash = hashOf(turn);
        const sameContent = turnHash === record.contentHash;
        // Attempts are counted per content version: `lastAttemptHash` is the
        // hash of the content the worker last tried to summarize.
        const attempts = record.lastAttemptHash === turnHash && Number.isInteger(record.retries)
            ? (record.retries as number)
            : 0;
        const outcome = classifyRecord(record, next, turn, {
            ...context, turnHash, sameContent, attempts,
        });
        if (outcome.push) {
            summaries.push(next);
        }
        if (outcome.queue) {
            pending.push({ turn, contentHash: turnHash, retries: attempts, record: next });
        }
    }
    return { summaries, pending };
}

function queueMissingTurns(
    summaries: ChatMemorySummaryRecord[],
    summarizableTurns: ChatTurn[],
    pending: ReconcilePendingItem[],
    hashOf: (turn: ChatTurn) => string,
    deps: ReconcileDeps,
): void {
    const { TURN_SUMMARY_STATUS } = deps;
    const recordsByKey = new Map(summaries.map(record => [record.turnKey, record]));
    for (const turn of summarizableTurns) {
        const existing = turn.key !== null ? recordsByKey.get(turn.key) : undefined;
        const turnHash = hashOf(turn);
        if (!existing) {
            pending.push({ turn, contentHash: turnHash, retries: 0, record: null });
        } else if (existing.status === TURN_SUMMARY_STATUS.PENDING && existing.contentHash === turnHash) {
            // PENDING survives reloads but the queue does not — re-queue.
            pending.push({ turn, contentHash: turnHash, retries: existing.retries ?? 0, record: existing });
        }
        // Stale records were already queued (or failed-capped) in pass 1.
    }
}

function buildResult(
    partition: ChatPartition,
    summarizableTurns: ChatTurn[],
    verbatimTurnKeys: Set<string | null>,
    summaries: ChatMemorySummaryRecord[],
    activeSummaries: ChatMemorySummaryRecord[],
    pending: ReconcilePendingItem[],
): ReconcileResult {
    return {
        partition,
        summarizableTurns,
        verbatimTurnKeys,
        summaries,
        activeSummaries,
        pending,
        stats: {
            totalTurns: partition.turns.length,
            verbatimTurns: partition.turns.filter(turn => verbatimTurnKeys.has(turn.key)).length,
            summarizedTurns: activeSummaries.length,
        },
    };
}

/** Dependencies are injected to preserve the original closure semantics. */
export function createReconcileChatMemory(deps: ReconcileDeps): (
    chat: any[],
    memory: ChatMemoryMetadata,
    keepTurns: number,
) => ReconcileResult {
    const { computeTurnHash, computeMemoryWindow, partitionChatTurns } = deps;
    return function reconcileChatMemory(chat: any[], memory: ChatMemoryMetadata, keepTurns: number): ReconcileResult {
        const partition = partitionChatTurns(chat);
        const { verbatimTurnKeys, summarizableTurns } = computeMemoryWindow(partition, keepTurns);
        const summarizableKeys = new Set(summarizableTurns.map(turn => turn.key));
        const turnById = buildTurnById(partition);
        const hashCache = new Map<ChatTurn, string>();
        const hashOf = (turn: ChatTurn): string => {
            if (!hashCache.has(turn)) {
                hashCache.set(turn, computeTurnHash(chat, turn));
            }
            return hashCache.get(turn)!;
        };
        const context: ReconcileContext = { turnById, hashOf, verbatimTurnKeys, summarizableKeys, deps };
        const { summaries, pending } = reconcileRecords(memory, chat, context);
        queueMissingTurns(summaries, summarizableTurns, pending, hashOf, deps);
        const activeSummaries = summaries.filter(record => record.status === deps.TURN_SUMMARY_STATUS.ACTIVE);
        return buildResult(partition, summarizableTurns, verbatimTurnKeys, summaries, activeSummaries, pending);
    };
}
