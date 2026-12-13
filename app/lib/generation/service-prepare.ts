import type { GenerationState } from './service';
import toastr from '../../../public/scripts/notifications.js';
import { t } from '../../../public/scripts/i18n.js';
import { getComposerSnapshot, clearComposerValue } from '../../../public/scripts/main-chat-composer-service.js';
import { resolvePipelineModel, resolvePreviewPipelineModel } from '../../../public/scripts/reply-pipeline.js';
import {
    shell, getGenerationLifecycleService, getCurrentGenerationContextIdentity, setExtensionPrompt,
    unblockGeneration, setGenerationProgress, unshallowCharacter, pingServer, substituteParams,
    deactivateSendButtons, removeRegenerateTurnTail, getBiasStrings, hasPendingFileAttachment,
    removeMacros, sendSystemMessage, sendMessageAsUser, buildUserMessage,
} from './service-shell';

export async function prepareOwnedGenerationStep(state: GenerationState) {
    const { type, dryRun, depth, preview, signal, quiet_prompt, automatic_trigger, force_name2, quietToLoud, skipWIAN, quietImage, options, lease } = state;
    const prepared = await getGenerationLifecycleService().prepareOwnedGeneration({
        type, dryRun, depth, preview, regenerate: options?.regenerate === true,
        signal, composerSubmission: options.composerSubmission, quietPrompt: quiet_prompt, automatic: automatic_trigger,
    }, {
        entry: {
            getController: () => shell().state.abortController,
            setController: controller => { shell().state.abortController = controller; },
            getComposer: getComposerSnapshot,
            setSignal: submissionSignal => lease.setSignal(submissionSignal),
        },
        promptContext: { globalPrompts: () => shell().state.extension_prompts, set: (...args) => setExtensionPrompt(...args) },
        identity: getCurrentGenerationContextIdentity,
        chat: () => shell().state.chat,
        currentComposer: getComposerSnapshot,
        ownsRun: () => lease.owns(),
        unblock: () => unblockGeneration(type),
        chatId: () => shell().state.characters?.[shell().state.this_chid]?.chat ?? null,
        characterName: () => shell().state.name2,
        start: () => { setGenerationProgress(0); shell().state.generation_started = new Date(); },
        preparation: (entry, promptContext, isStale) => ({
            unshallow: () => unshallowCharacter(shell().state.this_chid),
            emitStarted: () => shell().emitGenerationEvent('GENERATION_STARTED', type, { automatic_trigger, force_name2, quiet_prompt, quietToLoud, skipWIAN, signal, quietImage, depth, regenerate: entry.isRegenerate, promptContext }, entry.dryRun),
            commands: async () => false,
            emitAfterCommands: () => shell().emitGenerationEvent('GENERATION_AFTER_COMMANDS', type, { automatic_trigger, force_name2, quiet_prompt, quietToLoud, skipWIAN, signal, quietImage, regenerate: entry.isRegenerate, promptContext }, entry.dryRun),
            ping: pingServer, isStale, unblock: () => unblockGeneration(type),
            serverUnreachable: () => {
                toastr.error(t`Verify that the server is running and accessible.`, t`ST Server cannot be reached`);
                throw new Error('Server unreachable');
            },
            markTainted: () => { shell().state.chat_metadata.tainted = true; },
        }),
        preflight: {
            substitute: substituteParams,
            hasBackendConnection: () => shell().state.online_status !== 'no_connection',
            clearSending: () => { shell().state.is_send_press = false; },
        },
        composer: {
            isSending: () => shell().state.is_send_press,
            setSending: value => { shell().state.is_send_press = value; },
            currentValue: () => getComposerSnapshot().value,
            clear: expected => clearComposerValue({ expected }),
            onBusy: () => console.warn('Regenerate skipped: a generation is already in flight'),
        },
        deactivate: deactivateSendButtons,
        remove: removeRegenerateTurnTail,
        bias: getBiasStrings,
        userInput: (isStale, entry) => ({
            hasAttachment: hasPendingFileAttachment,
            removeMacros,
            emptyText: () => shell().state.oai_settings.send_if_empty,
            sendSystem: bias => sendSystemMessage(shell().state.system_message_types.GENERIC, ' ', { bias }),
            sendUser: (text, bias) => sendMessageAsUser(text, bias, null, false, undefined, { signal: entry.submissionSignal }),
            buildUser: (text, bias) => buildUserMessage(text, bias),
            isStale,
        }),
        isOpenAI: () => shell().state.main_api === 'openai',
        policy: {
            canUseTools: () => shell().state.ToolManager.canPerformToolCalls(type),
            recurseLimit: () => shell().state.ToolManager.RECURSE_LIMIT,
            liveModel: resolvePipelineModel,
            previewModel: model => resolvePreviewPipelineModel(model, 0),
        },
    });
    if (!prepared || prepared.kind === 'terminal') return prepared;
    return { kind: 'ready' as const, state: prepared };
}

export type PreparedGeneration = Extract<Awaited<ReturnType<typeof prepareOwnedGenerationStep>>, { kind: 'ready' }>['state'];
