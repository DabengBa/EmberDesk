import { getGenerationFailureDecision, getGenerationSuccessFinalization } from './shared-state.ts';
import { createGenerationCommandPlan, GENERATION_SERVICE_OWNER } from './shared-state-commands.ts';

/**
 * Execute a planned generation attempt sequence without knowing about DOM,
 * provider payloads, React, or the browser shell.
 *
 * @param {object} input
 * @returns {Promise<unknown>}
 */
let installedAttemptExecutor: ((input: unknown) => Promise<unknown>) | null = null;

/** Install the bundle-owned executor before browser generation starts. */
export function installGenerationAttemptExecutor(executor: unknown) {
    if (typeof executor !== 'function') throw new TypeError('Generation attempt executor must be a function.');
    if (installedAttemptExecutor && installedAttemptExecutor !== executor) throw new Error('Generation attempt executor already installed.');
    installedAttemptExecutor = executor as (input: unknown) => Promise<unknown>;
}

export async function executeGenerationAttempts(input: unknown = {}) {
    if (!installedAttemptExecutor) throw new Error('Generation attempt executor is not installed.');
    return installedAttemptExecutor(input);
}

/**
 * Pure success/failure/abort outcome simulation used by unit matrix proof (PM).
 * Does not perform network I/O.
 *
 * @param {object} plan - createGenerationCommandPlan result
 * @param {{ outcome: 'success'|'failure'|'abort', attemptIndex?: number, failure?: unknown, hasActiveRecoveryMessage?: boolean }} scenario
 */
export function simulateGenerationCommandOutcome(plan: ReturnType<typeof createGenerationCommandPlan>, scenario: { outcome?: 'success' | 'failure' | 'abort'; attemptIndex?: number; failure?: unknown; hasActiveRecoveryMessage?: boolean } = {}) {
    const {
        outcome = 'success',
        attemptIndex = 0,
        failure = null,
        hasActiveRecoveryMessage = false,
    } = scenario;
    const attempts = Array.isArray(plan?.attempts) ? plan.attempts : [];
    const attempt = attempts[attemptIndex] ?? attempts[0] ?? { label: 'primary', status: '', fallbackProvider: false };
    const isLastAttempt = attemptIndex >= attempts.length - 1;

    if (outcome === 'success') {
        const finalization = getGenerationSuccessFinalization({
            hasActiveRecoveryMessage,
            type: plan?.command?.lifecycleType,
        });
        return {
            owner: GENERATION_SERVICE_OWNER,
            outcome: 'success',
            attempt,
            attemptIndex,
            shouldAutoRecover: Boolean(plan?.shouldAutoRecover),
            producesVisibleRow: Boolean(plan?.producesVisibleRow),
            finalization,
            failureDecision: null,
        };
    }

    const effectiveFailure = outcome === 'abort'
        ? (failure ?? new Error('Generation was aborted.'))
        : (failure ?? new TypeError('Failed to fetch'));

    const failureDecision = getGenerationFailureDecision({
        shouldAutoRecover: Boolean(plan?.shouldAutoRecover),
        failure: effectiveFailure,
        isIntermediateAttempt: !isLastAttempt,
    });

    return {
        owner: GENERATION_SERVICE_OWNER,
        outcome,
        attempt,
        attemptIndex,
        shouldAutoRecover: Boolean(plan?.shouldAutoRecover),
        producesVisibleRow: Boolean(plan?.producesVisibleRow),
        finalization: null,
        failureDecision,
        nextAttemptIndex: failureDecision.action === 'retry' ? attemptIndex + 1 : null,
    };
}
