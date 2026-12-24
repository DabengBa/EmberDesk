import { toSafeString } from '../utils/string.ts';
/** Synchronous generation state shared by the shell and the typed lifecycle. */
export * from './shared-state-runtime.ts';
export * from './shared-state-commands.ts';
export * from './shared-state-facade.ts';

export type GenerationEntryIdentity = { chatId: unknown; chatReference: unknown; contextRevision: unknown };
export type GenerationEntryOptions = { preview?: unknown; regenerate?: boolean; depth?: number; backgroundGeneration?: boolean; quietToLoud?: boolean; signal?: AbortSignal };

interface QuietGenerationInput {
    quietPrompt: string | null; quietToLoud: boolean | null; skipWIAN: boolean | null;
    quietImage: string | null; quietName: string | null; responseLength: number | null;
    jsonSchema: object | null; backgroundGeneration: boolean | null;
    removeReasoning: boolean; trimToSentence: boolean;
    onOwnedCompletion?: (result: string, ownsRun: () => boolean) => Promise<void>;
}

/** Own quiet request configuration, result transformation and temporary settings cleanup. */
export async function runQuietGeneration(input: QuietGenerationInput, ports: {
    snapshot(kind: string, quietToLoud: boolean, background: boolean): Record<string, unknown>;
    remember(snapshot: Record<string, unknown>): void;
    saveLength(length: number): void;
    setupLengthHook(): () => void;
    isLengthCustomized(): boolean;
    restoreLength(): void;
    removeLengthHook(hook: () => void): void;
    generate(options: Record<string, unknown>): Promise<string>;
    trim: (value: string) => string;
    removeReasoning: (value: string) => string;
    isStopped(error: unknown): boolean;
}): Promise<string> {
    const quietToLoud = input.quietToLoud ?? false;
    const background = input.backgroundGeneration ?? false;
    const customized = typeof input.responseLength === 'number' && input.responseLength > 0;
    const snapshot = { ...ports.snapshot(background ? 'backgroundGeneration' : quietToLoud ? 'quietToLoud' : 'quietPrompt', quietToLoud, background), error: '' };
    const transform = (value: string) => {
        let result = input.trimToSentence ? ports.trim(value) : value;
        result = input.removeReasoning ? ports.removeReasoning(result) : result;
        return result;
    };
    let eventHook: (() => void) | null = null;
    try {
        const options = {
            quiet_prompt: input.quietPrompt ?? '', quietToLoud, backgroundGeneration: background,
            skipWIAN: input.skipWIAN ?? false, force_name2: true, quietImage: input.quietImage ?? null,
            quietName: input.quietName ?? null, jsonSchema: input.jsonSchema ?? null,
            onOwnedCompletion: input.onOwnedCompletion ? async (result: string, ownsRun: () => boolean) => {
                await input.onOwnedCompletion?.(transform(result), ownsRun);
            } : undefined,
        };
        ports.remember({ ...snapshot, phase: 'running' });
        if (customized) {
            ports.saveLength(input.responseLength as number);
            eventHook = ports.setupLengthHook();
        }
        const result = transform(await ports.generate(options));
        ports.remember({ ...snapshot, phase: 'completed' });
        return result;
    } catch (error) {
        ports.remember({
            ...snapshot, phase: ports.isStopped(error) ? 'stopped' : 'error',
            error: ports.isStopped(error) ? '' : toSafeString((error as { message?: unknown } | null)?.message ?? error ?? ''),
        });
        throw error;
    } finally {
        if (customized && ports.isLengthCustomized()) {
            ports.restoreLength();
            if (eventHook) ports.removeLengthHook(eventHook);
        }
    }
}

/** Own bootstrap admission, request identity, dispatch and regenerate failure cleanup. */
export async function runGenerationEntry<Options extends GenerationEntryOptions, Envelope, Snapshot, Result>(
    type: string, inputOptions: Options, dryRun: boolean,
    ports: {
        greetingPending: () => boolean;
        captureComposer(options: Options): Options;
        envelope(type: string, options: Options, dryRun: boolean, regenerate: boolean): Envelope;
        enter: () => { signal: AbortSignal; release(): void } | null;
        setPending(value: boolean): void;
        clearRestore(): void;
        identity(): GenerationEntryIdentity;
        bootstrap(): Promise<void>;
        execute: (envelope: Envelope) => Promise<Result>;
        takeRestore(): Snapshot | null;
        isStopped(error: unknown): boolean;
        restore(snapshot: Snapshot): Promise<boolean>;
        reportRestore: (restored: boolean) => void;
        endPipeline: () => void;
        unblock: (type: string) => void;
    },
): Promise<Result | undefined> {
    if (ports.greetingPending()) return;
    const policy = prepareGenerationEnvelope(type, inputOptions, dryRun);
    const options = policy.captureComposer ? ports.captureComposer(inputOptions) : inputOptions;
    const envelope = ports.envelope(type, options, dryRun, policy.regenerate);
    const entry = policy.foreground ? ports.enter() : null;
    if (policy.foreground && !entry) return;
    if (policy.foreground) ports.setPending(true);
    if (policy.regenerate) ports.clearRestore();
    let target: GenerationEntryIdentity | undefined;
    const ownsIdentity = () => {
        if (!target) return false;
        const current = ports.identity();
        return current.chatId === target.chatId && current.chatReference === target.chatReference
            && current.contextRevision === target.contextRevision;
    };
    try {
        target = ports.identity();
        await ports.bootstrap();
        if (entry?.signal.aborted || options.signal?.aborted || !ownsIdentity()) return;
        return await ports.execute(envelope);
    } catch (error) {
        const snapshot = policy.regenerate && ownsIdentity() ? ports.takeRestore() : null;
        if (snapshot) {
            if (!ports.isStopped(error)) {
                const restored = await ports.restore(snapshot);
                if (!ownsIdentity()) throw error;
                ports.reportRestore(restored);
            }
            ports.endPipeline();
            ports.unblock(type);
        }
        throw error;
    } finally {
        if (policy.foreground) {
            ports.setPending(false);
            entry?.release();
        }
    }
}

export function prepareGenerationEnvelope(type: unknown, options: {
    composerSubmission?: unknown; depth?: unknown; regenerate?: unknown; preview?: unknown;
    quietToLoud?: unknown; backgroundGeneration?: unknown;
} = {}, dryRun = false): { captureComposer: boolean; regenerate: boolean; foreground: boolean } {
    const quiet = toSafeString(type ?? '') === 'quiet';
    return {
        captureComposer: !options.composerSubmission && type !== 'quiet' && !options.depth && !options.regenerate && (!dryRun || Boolean(options.preview)),
        regenerate: options.regenerate === true && type === 'normal' && !options.depth && !dryRun && !options.preview,
        foreground: !dryRun && !options.depth && !options.preview && (!quiet || (!options.backgroundGeneration && Boolean(options.quietToLoud))),
    };
}

export interface RegenerateMessage {
    is_user?: boolean;
    is_system?: boolean;
    extra?: { type?: string; api?: string; tool_invocations?: unknown };
}

export function isRegenerateRemovableMessage(message: unknown, { narratorType = 'narrator' }: { narratorType?: string } = {}): boolean {
    if (!message || typeof message !== 'object') return false;
    const row = message as RegenerateMessage;
    if (row.is_user) return false;
    if (row.is_system) return Array.isArray(row.extra?.tool_invocations);
    return row.extra?.type !== narratorType && row.extra?.api !== 'manual';
}

export function findRegenerateTurnStart(chat: unknown, options: { narratorType?: string } = {}): number {
    if (!Array.isArray(chat)) return 0;
    let start = chat.length;
    while (start > 0 && isRegenerateRemovableMessage(chat[start - 1], options)) start--;
    return start;
}

export function collectRegenerateTurn(chat: unknown, { chatId = null, narratorType = 'narrator' }: { chatId?: string | null; narratorType?: string } = {}) {
    const insertIndex = findRegenerateTurnStart(chat, { narratorType });
    const messages = Array.isArray(chat) ? chat.slice(insertIndex).map(message => structuredClone(message)) : [];
    return { chatId: chatId ?? null, insertIndex, messages };
}

export function canRegenerateLastReply(input: { busy: boolean; connected: boolean; hasCharacter: boolean; chat: unknown }): boolean {
    return !input.busy && input.connected && input.hasCharacter && Array.isArray(input.chat) && input.chat.length > 0;
}

// Synchronous generation policies shared by the typed lifecycle and browser facades.
export interface GenerationPolicyInput {
    kind?: string; mainApi?: string; dryRun?: boolean; depth?: number;
    quietPrompt?: boolean; quietToLoud?: boolean; backgroundGeneration?: boolean;
}
export interface GenerationPolicyOptions {
    fallbackReady?: boolean;
    statusLabels?: { primaryRetry?: string; fallback?: string };
}
interface GenerationPolicyAttempt { label: string; status: string; fallbackProvider: boolean }
type GenerationFallbackSettings = { fallback_provider_model?: unknown } | null | undefined;

/**
 * The fallback attempt reuses the primary URL and API key; the model is the only
 * override. A non-empty fallback model means fallback is enabled.
 * @param {object} settings Chat completion settings
 * @returns {string} Configured fallback model name, or '' when fallback is off
 */
export function getFallbackOpenAIModel(settings: GenerationFallbackSettings) {
    return toSafeString(settings?.fallback_provider_model ?? '').trim();
}

export function hasFallbackProviderSettings(settings: GenerationFallbackSettings) {
    return Boolean(getFallbackOpenAIModel(settings));
}

export function isRecoverableGenerationFailure(failure: unknown) {
    const detail = failure as { code?: unknown; message?: unknown; error?: { message?: unknown }; emptyReply?: boolean; name?: string } | null | undefined;
    if (detail?.code === 'REPLY_PIPELINE_TOOLS_UNSUPPORTED') return false;
    const message = toSafeString(
        detail?.message
        ?? detail?.error?.message
        ?? failure
        ?? '',
    ).toLowerCase();

    if (!message && detail?.emptyReply !== true) {
        return false;
    }

    if (detail?.emptyReply === true) {
        return true;
    }

    const nonRecoverablePatterns = [
        'generation was aborted',
        'clicked stop button',
        'unsupported api',
        'no character selected',
        'server unreachable',
    ];

    if (nonRecoverablePatterns.some(pattern => message.includes(pattern))) {
        return false;
    }

    if (detail?.name === 'AbortError') {
        return true;
    }

    const recoverablePatterns = [
        'failed to fetch',
        'network',
        'provider',
        'stream',
        'unexpected token',
        'got response status',
        'timeout',
        'connection closed',
        '502',
        '503',
        '429',
    ];

    return recoverablePatterns.some(pattern => message.includes(pattern)) || Boolean(detail?.error);
}

export function isMainChatVisibleGeneration({ type, mainApi, dryRun, depth }: { type?: string; mainApi?: string; dryRun?: boolean; depth?: number } = {}) {
    if (mainApi !== 'openai' || dryRun || (depth !== undefined && depth > 0)) {
        return false;
    }

    return ['normal', undefined].includes(type);
}


const PRIMARY_ATTEMPT = Object.freeze({
    label: 'primary',
    status: '',
    fallbackProvider: false,
});

function cloneAttempt(attempt: GenerationPolicyAttempt): GenerationPolicyAttempt {
    return { ...attempt };
}

function createAttemptTrace(attempts: GenerationPolicyAttempt[]) {
    return attempts.map((attempt, index) => ({
        index,
        label: attempt.label,
        fallbackProvider: Boolean(attempt.fallbackProvider),
        recovery: index > 0,
    }));
}

export function hasFallbackProviderForGeneration({ settings }: { settings?: GenerationFallbackSettings } = {}) {
    return hasFallbackProviderSettings(settings);
}

export function buildGenerationLifecycleAttempts({ fallbackReady = false, statusLabels = {} }: GenerationPolicyOptions = {}) {
    const attempts = [
        cloneAttempt(PRIMARY_ATTEMPT),
        {
            label: 'primary_retry',
            status: statusLabels.primaryRetry ?? '',
            fallbackProvider: false,
        },
    ];

    if (fallbackReady) {
        attempts.push({
            label: 'fallback',
            status: statusLabels.fallback ?? '',
            fallbackProvider: true,
        });
    }

    return attempts;
}

export function createGenerationLifecyclePlan({
    type,
    mainApi,
    dryRun = false,
    depth = 0,
    fallbackReady = false,
    statusLabels = {},
}: GenerationPolicyOptions & { type?: string; mainApi?: string; dryRun?: boolean; depth?: number } = {}) {
    const shouldAutoRecover = isMainChatVisibleGeneration({ type, mainApi, dryRun, depth });
    const attempts = shouldAutoRecover
        ? buildGenerationLifecycleAttempts({ fallbackReady, statusLabels })
        : [cloneAttempt(PRIMARY_ATTEMPT)];

    return {
        shouldAutoRecover,
        attempts,
        trace: createAttemptTrace(attempts),
    };
}

export function createQuietGenerationLifecycleContract({
    quietToLoud = false,
    backgroundGeneration = false,
}: { quietToLoud?: boolean; backgroundGeneration?: boolean } = {}) {
    return {
        requestFamily: backgroundGeneration
            ? 'backgroundGeneration'
            : quietToLoud
                ? 'quietToLoud'
                : 'quietPrompt',
        autoRecover: false,
        usesStreamingTransport: false,
        bindsVisibleMessageRow: false,
        finalizationStrategy: 'return-generated-text',
        rollbackStrategy: 'caller-owned',
    };
}

export function getGenerationFailureDecision({
    shouldAutoRecover = false,
    failure,
    isIntermediateAttempt = false,
}: { shouldAutoRecover?: boolean; failure?: unknown; isIntermediateAttempt?: boolean } = {}) {
    const recoverable = Boolean(shouldAutoRecover && isRecoverableGenerationFailure(failure));

    if (recoverable && isIntermediateAttempt) {
        return {
            action: 'retry',
            recoverable,
            shouldEnsureRecoveryMessage: true,
            shouldRestoreAttemptMessage: true,
            shouldShowFailureRecovery: false,
            shouldThrow: false,
        };
    }

    if (recoverable) {
        return {
            action: 'final_recovery',
            recoverable,
            shouldEnsureRecoveryMessage: true,
            shouldRestoreAttemptMessage: true,
            shouldShowFailureRecovery: true,
            shouldThrow: true,
        };
    }

    return {
        action: 'propagate',
        recoverable,
        shouldEnsureRecoveryMessage: false,
        shouldRestoreAttemptMessage: false,
        shouldShowFailureRecovery: false,
        shouldThrow: true,
    };
}

export function getGenerationSuccessFinalization({
    hasActiveRecoveryMessage = false,
    type,
}: { hasActiveRecoveryMessage?: boolean; type?: string } = {}) {
    if (hasActiveRecoveryMessage) {
        return {
            action: 'replace_recovery_message',
            type,
        };
    }

    return {
        action: 'save_reply',
        type,
    };
}
