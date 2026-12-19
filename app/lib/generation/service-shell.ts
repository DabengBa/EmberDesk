import { getGenerationLifecycleService as getLegacyGenerationLifecycleService, requireGenerationShellContext } from '../../../public/scripts/generation-shell-context.js';
export { requireGenerationShellContext };
import type { createGenerationLifecycleService } from './attempt-executor';
import { formatMessageHistoryItem as formatHistoryItem } from '../chat/history-ops.js';
import { getComposerSnapshot } from '../../stores/composer-store';
import { isUserStoppedGenerationError } from './shared-state';

export function shell() {
    return requireGenerationShellContext();
}

// The lifecycle is installed from the typed workspace bundle through a legacy JS registry.
export function getGenerationLifecycleService(): ReturnType<typeof createGenerationLifecycleService> {
    return getLegacyGenerationLifecycleService() as ReturnType<typeof createGenerationLifecycleService>;
}

// Generation options are populated by the legacy shell and provider extensions.
export type ShellEnvelope = Omit<ReturnType<typeof import('./shared-state').createGenerationRequestEnvelope>, 'options'> & { options: any };

export const addChatsSeparator = (...args: any[]) => shell().addChatsSeparator(...args);
export const cleanUpMessage = (...args: any[]) => shell().cleanUpMessage(...args);
export const clearGenerationAttemptMessage = (...args: any[]) => shell().clearGenerationAttemptMessage(...args);
export const clearGenerationAutoRecoveryStatus = (...args: any[]) => shell().clearGenerationAutoRecoveryStatus(...args);
export const deactivateSendButtons = (...args: any[]) => shell().deactivateSendButtons(...args);
export const deleteLastMessage = (...args: any[]) => shell().deleteLastMessage(...args);
export const doChatInject = (...args: any[]) => shell().doChatInject(...args);
export const extractImagesFromData = (...args: any[]) => shell().extractImagesFromData(...args);
export const extractJsonFromData = (...args: any[]) => shell().extractJsonFromData(...args);
export const extractMessageFromData = (...args: any[]) => shell().extractMessageFromData(...args);
export const extractTitleFromData = (...args: any[]) => shell().extractTitleFromData(...args);
export const flushWIInjections = (...args: any[]) => shell().flushWIInjections(...args);
export const formatMessageHistoryItem = (item: any) => formatHistoryItem(item, shell().state.system_message_types.NARRATOR);
export const getBiasStrings = (...args: any[]) => shell().getBiasStrings(...args);
export const getCharacterCardFields = (...args: any[]) => shell().getCharacterCardFields(...args);
export const getExtensionPrompt = (...args: any[]) => shell().getExtensionPrompt(...args);
export const getExtensionPromptRoleByName = (...args: any[]) => shell().getExtensionPromptRoleByName(...args);
export const getGenerationLifecycleStatusLabels = (...args: any[]) => shell().getGenerationLifecycleStatusLabels(...args);
export const getMaxPromptTokens = (...args: any[]) => shell().getMaxPromptTokens(...args);
export const isAssistantRecoveryMessageId = (...args: any[]) => shell().isAssistantRecoveryMessageId(...args);
export const isStreamingEnabled = (...args: any[]) => shell().isStreamingEnabled(...args);

export const pingServer = (...args: any[]) => shell().pingServer(...args);
export const rememberMainChatStreamingTransportProcessorTerminal = (...args: any[]) => shell().rememberMainChatStreamingTransportProcessorTerminal(...args);
export const removeDepthPrompts = (...args: any[]) => shell().removeDepthPrompts(...args);
export const removeMacros = (...args: any[]) => shell().removeMacros(...args);
export const removeRegenerateTurnTail = (...args: any[]) => shell().removeRegenerateTurnTail(...args);
export const restoreRegenerateTurnTail = (...args: any[]) => shell().restoreRegenerateTurnTail(...args);
export const replaceAssistantRecoveryMessage = (...args: any[]) => shell().replaceAssistantRecoveryMessage(...args);
export const saveChatConditional = (...args: any[]) => shell().saveChatConditional(...args);
export const saveReply = (...args: any[]) => shell().saveReply(...args);
export const scheduleMainChatMessageListPanelRefresh = (...args: any[]) => shell().scheduleMainChatMessageListPanelRefresh(...args);
export const sendGenerationRequest = (...args: any[]) => shell().sendGenerationRequest(...args);
export const sendMessageAsUser = (...args: any[]) => shell().sendMessageAsUser(...args);
export const sendStreamingRequest = (...args: any[]) => shell().sendStreamingRequest(...args);
export const setExtensionPrompt = (...args: any[]) => shell().setExtensionPrompt(...args);
export const setGenerationProgress = (...args: any[]) => shell().setGenerationProgress(...args);
export const setInContextMessages = (...args: any[]) => shell().setInContextMessages(...args);
export const showGenerationAutoRecoveryStatus = (...args: any[]) => shell().showGenerationAutoRecoveryStatus(...args);
export const showGenerationFailureRecovery = (...args: any[]) => shell().showGenerationFailureRecovery(...args);
export const showStopButton = (...args: any[]) => shell().showStopButton(...args);
export const substituteParams = (...args: any[]) => shell().substituteParams(...args);
export const unblockGeneration = (...args: any[]) => shell().unblockGeneration(...args);
export const unshallowCharacter = (...args: any[]) => shell().unshallowCharacter(...args);
export const Generate = (...args: any[]) => shell().Generate(...args);

export const getStoppingStrings = (...args: any[]) => shell().getStoppingStrings(...args);

export const mountReactMainChatMessageListPanel = (...args: any[]) => shell().mountReactMainChatMessageListPanel(...args);
export const processImageAttachment = (...args: any[]) => shell().processImageAttachment(...args);
export const scrollChatToBottom = (...args: any[]) => shell().scrollChatToBottom(...args);
export const appendFileContent = (...args: any[]) => shell().appendFileContent(...args);
export const extractReasoningFromData = (...args: any[]) => shell().extractReasoningFromData(...args);
export const extractReasoningSignatureFromData = (...args: any[]) => shell().extractReasoningSignatureFromData(...args);
export const getRegexedString = (...args: any[]) => shell().getRegexedString(...args);
export const getTokenCountAsync = (...args: any[]) => shell().getTokenCountAsync(...args);
export const hasPendingFileAttachment = (...args: any[]) => shell().hasPendingFileAttachment(...args);

export const sendSystemMessage = (...args: any[]) => shell().sendSystemMessage(...args);
export const buildUserMessage = (...args: any[]) => shell().buildUserMessage(...args);
export const buildChatCompletionRequest = (...args: any[]) => shell().buildChatCompletionRequest(...args);
export const prepareOpenAIMessages = (...args: any[]) => shell().prepareOpenAIMessages(...args);
export const renderStoryString = (...args: any[]) => shell().renderStoryString(...args);
export const setOpenAIMessages = (...args: any[]) => shell().setOpenAIMessages(...args);
export const countOccurrences = (...args: any[]) => shell().countOccurrences(...args);
export const isOdd = (...args: any[]) => shell().isOdd(...args);
export const delay = (...args: any[]) => shell().delay(...args);

export function isUserStoppedGeneration(exception: unknown) {
    return isUserStoppedGenerationError(exception, Boolean(shell().state.abortController?.signal?.aborted));
}

export function getCurrentGenerationContextIdentity() {
    return { chatId: shell().state.characters?.[shell().state.this_chid]?.chat ?? null, chatReference: shell().state.chat, contextRevision: getComposerSnapshot().contextRevision };
}
