import { createGenerationRequestEnvelope } from '../../../public/scripts/chat-generation-command-service.js';
import * as generationCommandService from '../../../public/scripts/chat-generation-command-service.js';
import type { GenerationLease } from './attempt-executor';
import { getGenerationLifecycleService, getCurrentGenerationContextIdentity, shell, unblockGeneration, type ShellEnvelope } from './service-shell';
import { GenerationStreamSession } from './service-stream';
import { prepareOwnedGenerationStep } from './service-prepare';
import { assembleOwnedGenerationStep } from './service-assemble';
import { dispatchOwnedGenerationStep } from './service-dispatch';

export { GenerationStreamSession };
export { derivePreviewBudget } from './shared-state';
export { createPromptTokenUtilities } from './prompt-budget.js';

export { isUserStoppedGeneration } from './service-shell';

export { getCurrentGenerationContextIdentity };

export async function executeGenerationRequestInShell(generationEnvelope: ShellEnvelope) {
    const { type, options, dryRun } = generationEnvelope;
    const lifecycle = getGenerationLifecycleService();
    return lifecycle.run({
        foreground: generationCommandService.isForegroundGenerationEntry
            ? generationCommandService.isForegroundGenerationEntry(type, options, dryRun)
            : !(dryRun || options.depth || options.preview) && (type !== 'quiet' || (!options.backgroundGeneration && options.quietToLoud)),
        signal: options?.signal,
        execute: lease => executeOwnedGenerationRequestInShell(generationEnvelope, lease),
        onComplete: type === 'quiet' ? options?.onOwnedCompletion : undefined,
    });
}

function createGenerationState(generationEnvelope: ShellEnvelope, lease: GenerationLease) {
    const {
        type,
        options,
        dryRun: envelopeDryRun,
    } = generationEnvelope;
    const {
        automatic_trigger,
        force_name2: envelopeForceName2,
        quiet_prompt: envelopeQuietPrompt,
        quietToLoud,
        skipWIAN,
        signal,
        quietImage,
        quietName,
        jsonSchema = null,
        depth = 0,
        preview = null,
    } = options;
    return {
        generationEnvelope,
        lease,
        type,
        options,
        dryRun: envelopeDryRun,
        automatic_trigger,
        force_name2: envelopeForceName2,
        quiet_prompt: envelopeQuietPrompt,
        quietToLoud,
        skipWIAN,
        signal,
        quietImage,
        quietName,
        jsonSchema,
        depth,
        preview,
    };
}

export type GenerationState = ReturnType<typeof createGenerationState>;

async function executeOwnedGenerationRequestInShell(generationEnvelope: ShellEnvelope, lease: GenerationLease) {
    const state = createGenerationState(generationEnvelope, lease);
    return getGenerationLifecycleService().runOwnedRequest({
        ownsRun: () => lease.owns(),
        cancelled: prepared => {
            const current = getCurrentGenerationContextIdentity();
            const target = prepared.requestIdentity;
            if (prepared.entry.submissionSignal?.aborted
                && shell().state.abortController?.signal === prepared.entry.submissionSignal
                && current.chatId === target.chatId && current.chatReference === target.chatReference
                && current.contextRevision === target.contextRevision) unblockGeneration(state.type);
        },
        prepare: () => prepareOwnedGenerationStep(state),
        assemble: prepared => assembleOwnedGenerationStep(state, prepared),
        dispatch: (prepared, assembly) => dispatchOwnedGenerationStep(state, prepared, assembly),
    });
}

/** Preview the next normal request without sending it. */
export async function previewNextGenerationRequest({ round = 0 } = {}) {
    await shell().ensureGenerationRuntime?.();
    return executeGenerationRequestInShell(createGenerationRequestEnvelope({
        type: 'normal',
        options: { preview: { round: Number(round) || 0 } },
        dryRun: true,
        mainApi: shell().state.main_api,
    }) as ShellEnvelope);
}

export function updateEditArrowClasses() {
}
