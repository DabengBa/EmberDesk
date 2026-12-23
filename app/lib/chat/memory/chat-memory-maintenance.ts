import { getRequestHeaders } from '../../request-context.ts';
import { readStoredUiLocale } from '../../i18n/ui-locale.ts';
import { uuidv4 } from '../../utils/index.ts';
import {
    CHAT_MEMORY_MAX_AUTO_ATTEMPTS,
    TURN_SUMMARY_STATUS,
    computeTurnHash,
    ensureChatMessageIds,
    extractTurnSourceText,
    getChatMemoryMetadata,
    partitionChatTurns,
    reconcileChatMemory,
    type ChatMemorySummaryRecord,
    type ChatTurn,
} from './chat-memory-core.ts';
import {
    shell, state, maintenance, runtime, notify, serializeMutation, snapshotMemory,
    sessionToken, ownsSession, isMemoryEligibleChat, hasSummaryConnection, getSettings, saveMutation,
    getCurrentChatId,
    upsertSummaryRecord, flushMemorySave, writeBackSummaries,
    reconcileActiveChatMemory,
    type MaintenanceJob,
    type MutationResult,
    type SessionToken,
} from './chat-memory-state.ts';

interface SummaryRequestError extends Error {
    status?: number;
    code?: string;
}

/**
 * Background maintenance engine for chat summaries. It owns the serial job
 * queue, the summary request/verification/commit sequence and the bounded
 * retry kick. Shared state lives in chat-memory-state.ts and is imported by
 * reference so the facade observes the same live values.
 */

/** Request work against the persisted turn, not a browser-built model payload. */
async function requestTurnSummary(
    turn: ChatTurn,
    contentHash: string,
    signal: AbortSignal,
    shouldSend: () => boolean,
): Promise<string> {
    const body = JSON.stringify({
        avatar_url: state.characters[state.this_chid]?.avatar,
        file_name: getCurrentChatId(),
        turnKey: turn.key,
        messageIds: turn.messageIds,
        contentHash,
        locale: readStoredUiLocale(),
    });
    const isCurrent = (): boolean => !signal.aborted && shouldSend();
    const send = (): Promise<Response> => {
        if (!isCurrent()) throw new DOMException('Summary canceled', 'AbortError');
        return fetch('/api/chats/memory/summarize', { method: 'POST', headers: getRequestHeaders(), body, signal });
    };
    let response = await send();
    // Newly assigned message IDs or a debounced edit may not yet be saved.
    // Use the existing versioned save, then retry once with the same identity.
    if (response.status === 409 && (await response.json()).error === 'stale_summary_turn' && isCurrent()) {
        if (await shell().saveChatConditional(isCurrent)) response = await send();
    }
    if (!response.ok) {
        let errorCode: string | null = null;
        try {
            const payload = await response.json();
            if (typeof payload?.error === 'string') errorCode = payload.error;
        } catch { /* non-JSON error body */ }
        const error: SummaryRequestError = new Error(`Chat memory summary request failed: HTTP ${response.status}`);
        error.status = response.status;
        if (errorCode) error.code = errorCode;
        throw error;
    }
    const { text } = await response.json();
    if (typeof text !== 'string' || !text.trim()) {
        throw new Error('Chat memory summary request returned empty content');
    }
    return text.trim();
}

async function runTurnAction(turnKey: string, action: 'regenerate' | 'retry'): Promise<MutationResult> {
    const token = sessionToken();
    const eligibleTurn = (checkRetry = true): ChatTurn | null => {
        if (!ownsSession(token) || !isMemoryEligibleChat() || !getSettings().enabled) return null;
        const result = reconcileChatMemory(state.chat, getChatMemoryMetadata(state.chat_metadata), getSettings().keepTurns);
        const turn = result.summarizableTurns.find(item => item.key === turnKey);
        if (checkRetry && action === 'retry' && result.summaries.find(item => item.turnKey === turnKey)?.status !== TURN_SUMMARY_STATUS.FAILED) return null;
        return turn ?? null;
    };
    const turn = eligibleTurn();
    if (!turn) return { ok: false, error: 'Turn is no longer eligible' };
    const sourceHash = computeTurnHash(token.chat, turn);
    const sourceText = extractTurnSourceText(token.chat, turn);
    if (!sourceText.trim()) return { ok: false, error: 'Turn has no summarizable content' };
    try {
        const signal = maintenance.abort!.signal;
        const summaryText = await requestTurnSummary(turn, sourceHash, signal, () => {
            const current = eligibleTurn();
            return !!current
                && !runtime.foregroundStarting
                && !state.is_send_press
                && !state.generationPending
                && computeTurnHash(state.chat, current) === sourceHash
                && JSON.stringify(current.messageIds) === JSON.stringify(turn.messageIds);
        });
        const current = eligibleTurn();
        if (
            signal.aborted
            || runtime.foregroundStarting
            || state.is_send_press
            || state.generationPending
            || !current
            || computeTurnHash(state.chat, current) !== sourceHash
            || JSON.stringify(current.messageIds) !== JSON.stringify(turn.messageIds)
        ) {
            return { ok: false, error: 'Turn changed before summary completed' };
        }
        return await serializeMutation(token, async () => {
            const latest = eligibleTurn();
            if (
                signal.aborted
                || !latest
                || computeTurnHash(state.chat, latest) !== sourceHash
                || JSON.stringify(latest.messageIds) !== JSON.stringify(turn.messageIds)
            ) {
                return { ok: false, error: 'Turn changed before summary completed' };
            }
            const rollback = snapshotMemory();
            upsertSummaryRecord({
                id: uuidv4(),
                turnKey,
                turnIndex: turn.index,
                firstIndex: turn.startIndex,
                messageIds: turn.messageIds,
                contentHash: sourceHash,
                text: summaryText,
                status: TURN_SUMMARY_STATUS.ACTIVE,
                retries: 0,
                manual: false,
                stale: false,
                createdAt: Date.now(),
                updatedAt: Date.now(),
            });
            const saved = await saveMutation(action, turnKey, 'success', rollback);
            if (saved.ok && !eligibleTurn(false)) return { ok: false, error: 'Turn changed before save completed' };
            return saved;
        });
    } catch {
        if (ownsSession(token) && !maintenance.abort?.signal.aborted) {
            await serializeMutation(token, () => saveMutation(action, turnKey, 'failed', snapshotMemory()));
        }
        return { ok: false, error: 'Could not generate summary' };
    }
}

export function enqueueTurnAction(turnKey: string, action: 'regenerate' | 'retry'): Promise<MutationResult> {
    const token = sessionToken();
    return new Promise<MutationResult>(resolve => {
        const firstAuto = maintenance.queue.findIndex(job => !job.action);
        maintenance.queue.splice(firstAuto < 0 ? maintenance.queue.length : firstAuto, 0, { token, turnKey, action, resolve });
        notify();
        kickQueue();
    });
}

function buildShouldSend(token: SessionToken, job: MaintenanceJob, turn: ChatTurn, currentHash: string): boolean {
    if (
        !ownsSession(token)
        || !isMemoryEligibleChat()
        || !hasSummaryConnection()
        || !getSettings().enabled
        || runtime.foregroundStarting
        || state.is_send_press
        || state.generationPending
    ) {
        return false;
    }
    const current = reconcileChatMemory(state.chat, getChatMemoryMetadata(state.chat_metadata), getSettings().keepTurns);
    const candidate = current.summarizableTurns.find(item => item.key === job.turnKey);
    return !!candidate
        && computeTurnHash(state.chat, candidate) === currentHash
        && JSON.stringify(candidate.messageIds) === JSON.stringify(turn.messageIds);
}

function getVerifiedTurn(
    token: SessionToken,
    signal: AbortSignal,
    job: MaintenanceJob,
    turn: ChatTurn,
    currentHash: string,
): ChatTurn | null {
    if (!ownsSession(token) || signal.aborted || runtime.foregroundStarting || state.is_send_press || state.generationPending) {
        return null;
    }
    const verify = reconcileChatMemory(state.chat, getChatMemoryMetadata(state.chat_metadata), getSettings().keepTurns);
    const verifyTurn = verify.partition.turns.find(candidate => candidate.key === job.turnKey);
    if (!verifyTurn || !verify.summarizableTurns.includes(verifyTurn) || JSON.stringify(verifyTurn.messageIds) !== JSON.stringify(turn.messageIds)) {
        return null;
    }
    return computeTurnHash(state.chat, verifyTurn) === currentHash ? verifyTurn : null;
}

async function commitAutoSummary(
    token: SessionToken,
    job: MaintenanceJob,
    {
        signal,
        turn,
        verifyTurn,
        currentHash,
        text,
        record,
    }: {
        signal: AbortSignal;
        turn: ChatTurn;
        verifyTurn: ChatTurn;
        currentHash: string;
        text: string;
        record: ChatMemorySummaryRecord | null;
    },
): Promise<void> {
    const saved = await serializeMutation<MutationResult | undefined>(token, async () => {
        const latest = reconcileActiveChatMemory({ persist: false });
        const eligible = latest?.summarizableTurns.find(item => item.key === job.turnKey);
        if (
            signal.aborted
            || !eligible
            || computeTurnHash(state.chat, eligible) !== currentHash
            || JSON.stringify(eligible.messageIds) !== JSON.stringify(turn.messageIds)
        ) {
            return undefined;
        }
        const rollback = snapshotMemory();
        upsertSummaryRecord({
            id: record?.id ?? uuidv4(),
            turnKey: job.turnKey,
            turnIndex: verifyTurn.index,
            firstIndex: verifyTurn.startIndex,
            messageIds: verifyTurn.messageIds,
            contentHash: currentHash,
            lastAttemptHash: currentHash,
            text,
            status: TURN_SUMMARY_STATUS.ACTIVE,
            retries: 0,
            manual: false,
            stale: false,
            createdAt: record?.createdAt ?? Date.now(),
            updatedAt: Date.now(),
        });
        return saveMutation('automatic', job.turnKey, 'success', rollback);
    });
    if (saved?.ok === false && ownsSession(token)) {
        maintenance.queue = maintenance.queue.filter(item => item.action || !ownsSession(item.token));
    }
}

async function recordAutoFailure(token: SessionToken, job: MaintenanceJob, turn: ChatTurn, currentHash: string): Promise<void> {
    const currentTurn = partitionChatTurns(state.chat).turns.find(item => item.key === job.turnKey);
    if (!currentTurn || computeTurnHash(state.chat, currentTurn) !== currentHash || JSON.stringify(currentTurn.messageIds) !== JSON.stringify(turn.messageIds)) {
        return;
    }
    console.error('Chat memory summary failed');
    const saved = await serializeMutation<MutationResult | undefined>(token, async () => {
        const latest = reconcileActiveChatMemory({ persist: false });
        const eligible = latest?.summarizableTurns.find(item => item.key === job.turnKey);
        if (
            !eligible
            || computeTurnHash(state.chat, eligible) !== currentHash
            || JSON.stringify(eligible.messageIds) !== JSON.stringify(turn.messageIds)
        ) {
            return undefined;
        }
        const rollback = snapshotMemory();
        const target: ChatMemorySummaryRecord = getChatMemoryMetadata(state.chat_metadata).summaries
            .find(item => item.turnKey === job.turnKey) ?? {
            id: uuidv4(),
            turnKey: job.turnKey,
            turnIndex: turn.index,
            firstIndex: turn.startIndex,
            messageIds: turn.messageIds,
            contentHash: currentHash,
            text: '',
            manual: false,
            createdAt: Date.now(),
        };
        const retries = target.lastAttemptHash === currentHash ? (target.retries ?? 0) + 1 : 1;
        upsertSummaryRecord({
            ...target,
            lastAttemptHash: currentHash,
            retries,
            status: retries >= CHAT_MEMORY_MAX_AUTO_ATTEMPTS ? TURN_SUMMARY_STATUS.FAILED : TURN_SUMMARY_STATUS.STALE,
            stale: true,
            updatedAt: Date.now(),
        });
        return saveMutation('automatic', job.turnKey, 'failed', rollback);
    });
    if (saved?.ok === false && ownsSession(token)) {
        maintenance.queue = maintenance.queue.filter(item => item.action || !ownsSession(item.token));
    }
}

async function processActionJob(job: MaintenanceJob): Promise<void> {
    if (!ownsSession(job.token)) {
        job.resolve?.({ ok: false, error: 'Chat changed before summary started' });
        return;
    }
    runtime.actionRunning = { token: job.token, turnKey: job.turnKey };
    maintenance.abort = new AbortController();
    notify();
    try {
        job.resolve?.(await runTurnAction(job.turnKey, job.action!));
    } catch {
        job.resolve?.({ ok: false, error: 'Could not generate summary' });
    } finally {
        runtime.actionRunning = null;
        maintenance.abort = null;
        notify();
    }
}

async function processAutoJob(job: MaintenanceJob): Promise<void> {
    if (!ownsSession(job.token)) return;
    if (!isMemoryEligibleChat() || !hasSummaryConnection() || !getSettings().enabled) return;
    const token = sessionToken();
    const memory = getChatMemoryMetadata(state.chat_metadata);
    const result = reconcileChatMemory(state.chat, memory, getSettings().keepTurns);
    writeBackSummaries(result.summaries);

    const turn = result.partition.turns.find(candidate => candidate.key === job.turnKey);
    if (!turn || !result.summarizableTurns.includes(turn)) return;
    const record = result.summaries.find(item => item.turnKey === job.turnKey) ?? null;
    const currentHash = computeTurnHash(state.chat, turn);
    if (record?.status === TURN_SUMMARY_STATUS.ACTIVE && record.contentHash === currentHash) return;
    if (!extractTurnSourceText(state.chat, turn).trim()) return;

    maintenance.abort = new AbortController();
    try {
        const signal = maintenance.abort.signal;
        const text = await requestTurnSummary(turn, currentHash, signal, () => buildShouldSend(token, job, turn, currentHash));
        const verifyTurn = getVerifiedTurn(token, signal, job, turn, currentHash);
        if (!verifyTurn) return;
        await commitAutoSummary(token, job, { signal, turn, verifyTurn, currentHash, text, record });
    } catch (error) {
        const err = error as SummaryRequestError | undefined;
        if (!ownsSession(token) || err?.name === 'AbortError') return;
        if (err?.code === 'invalid_summary_connection' || !hasSummaryConnection()) {
            // Pause automatic summarization until a valid backend connection is restored
            // rather than burning retry budgets across every queued turn.
            maintenance.queue = maintenance.queue.filter(item => item.action || !ownsSession(item.token));
            return;
        }
        await recordAutoFailure(token, job, turn, currentHash);
    }
}

async function runMaintenanceLoop(): Promise<void> {
    while (maintenance.queue.length) {
        // Foreground generation always wins; the retry kick resumes the
        // queue once it unblocks regardless of which event path fired.
        if (runtime.foregroundStarting || state.is_send_press || state.generationPending) {
            scheduleRetryKick();
            return;
        }
        const job = maintenance.queue.shift()!;
        if (job.action) {
            await processActionJob(job);
            continue;
        }
        if (!hasSummaryConnection()) {
            maintenance.queue = maintenance.queue.filter(item => item.action);
            return;
        }
        await processAutoJob(job);
    }
}

/**
 * Re-arms the queue while foreground generation is active. GENERATION_ENDED
 * can fire before `is_send_press` clears (and may not fire at all when a
 * generation dies before the stop button shows), so events alone cannot be
 * relied on to resume work — a bounded poll closes the gap.
 */
function scheduleRetryKick(): void {
    if (maintenance.retryTimer) {
        return;
    }
    maintenance.retryTimer = setTimeout(() => {
        maintenance.retryTimer = null;
        if (maintenance.queue.length) {
            kickQueue();
        }
    }, 1500);
}

export function clearRetryKick(): void {
    if (maintenance.retryTimer) {
        clearTimeout(maintenance.retryTimer);
        maintenance.retryTimer = null;
    }
}

export function kickQueue(): void {
    if (maintenance.running) {
        return;
    }
    maintenance.running = true;
    notify();
    runMaintenanceLoop()
        .catch(error => console.error('Chat memory maintenance loop failed', error))
        .finally(() => {
            maintenance.running = false;
            maintenance.abort = null;
            notify();
            if (maintenance.queue.length && !maintenance.retryTimer) kickQueue();
        });
}

/**
 * Reconciles the active chat and queues turns that need (re)generation.
 */
export function scheduleMemoryMaintenance({ immediate = false }: { immediate?: boolean } = {}): void {
    if (!isMemoryEligibleChat() || !getSettings().enabled) {
        return;
    }
    ensureChatMessageIds(state.chat, uuidv4);
    const chatId = getCurrentChatId();
    if (maintenance.chatId !== chatId) {
        for (const job of maintenance.queue.splice(0)) {
            if (job.action && ownsSession(job.token)) maintenance.queue.push(job);
            else job.resolve?.({ ok: false, error: 'Chat changed before summary started' });
        }
        maintenance.chatId = chatId;
    }
    const result = reconcileActiveChatMemory({ persist: true });
    if (!result) {
        return;
    }
    if (result.changed) {
        // Status flips (e.g. deletion pulling an old turn back into the
        // window) persist even when no new job was queued.
        flushMemorySave();
    }
    if (!hasSummaryConnection()) {
        return;
    }
    const queued = new Set(maintenance.queue.map(job => job.turnKey));
    let dirty = false;
    for (const job of result.pending) {
        const turnKey = job.turn.key;
        if (!turnKey || queued.has(turnKey)) {
            continue;
        }
        maintenance.queue.push({ turnKey, token: sessionToken() });
        queued.add(turnKey);
        if (job.record) {
            job.record.status = TURN_SUMMARY_STATUS.PENDING;
        } else {
            // Placeholder record so the queued state survives a reload.
            upsertSummaryRecord({
                id: uuidv4(),
                turnKey,
                turnIndex: job.turn.index,
                firstIndex: job.turn.startIndex,
                messageIds: job.turn.messageIds,
                contentHash: job.contentHash,
                lastAttemptHash: job.contentHash,
                text: '',
                status: TURN_SUMMARY_STATUS.PENDING,
                retries: 0,
                manual: false,
                stale: false,
                createdAt: Date.now(),
                updatedAt: Date.now(),
            });
        }
        dirty = true;
    }
    if (immediate) {
        // Retry failed records: clear their attempt budget and re-queue.
        const memory = getChatMemoryMetadata(state.chat_metadata);
        for (const record of memory.summaries) {
            if (record.status !== TURN_SUMMARY_STATUS.FAILED || queued.has(record.turnKey)) {
                continue;
            }
            const turn = result.partition.turns.find(candidate => candidate.key === record.turnKey);
            if (!turn || !result.summarizableTurns.includes(turn)) {
                continue;
            }
            record.retries = 0;
            record.status = TURN_SUMMARY_STATUS.PENDING;
            maintenance.queue.push({ turnKey: record.turnKey, token: sessionToken() });
            queued.add(record.turnKey);
            dirty = true;
        }
    }
    if (dirty) {
        flushMemorySave();
    }
    kickQueue();
}

/** Manual "summarize now" — immediate maintenance pass over the active chat. */
export function runImmediateMemoryConsolidation(): void {
    scheduleMemoryMaintenance({ immediate: true });
}
