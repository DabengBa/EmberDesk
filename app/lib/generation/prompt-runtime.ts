export { parseMesExamples } from '../workspace-runtime-helpers.ts';
export * from '../macros/substitute.ts';
export { macros, MacroCategory } from '../macros/macro-system.ts';
export { MacrosParser } from '../macros/legacy-macros.ts';
export * from './character-card.ts';
export * from './prompt-injections.ts';
export * from './markdown.ts';
export * from './response-data.ts';
export * from '../chat/style-tags.ts';
export { extractReasoningFromData, removeReasoningFromString, updateReasoningUI, parseReasoningFromString } from '../chat/reasoning/reasoning.ts';
export { CHAT_MEMORY_METADATA_KEY, filterMemoryForBranch, getChatMemoryMetadata } from '../chat/memory/chat-memory-core.ts';
export { getChatMemoryView, runImmediateMemoryConsolidation, subscribeChatMemory, updateChatMemorySettings, regenerateChatMemoryTurn, retryChatMemoryTurn, setChatMemoryPinned } from '../chat/memory/chat-memory-service.ts';
export { addCopyToCodeBlocks, addOneMessage, appendMediaToMessage, cleanUpMessage, formatGenerationTimer, getMediaDisplay, getMediaIndex, messageFormatting, processImageAttachment, replaceGenerationRecoveryMessage, saveReply, scrollChatToBottom, updateMessageBlock } from '../chat/messages/message-service.ts';
export { getSystemMessageByType, sendSystemMessage, system_message_types, SAFETY_CHAT } from '../chat/messages/system-messages.ts';
export { checkForCreatorNotesStyles, openGlobalStylesPreferenceDialog } from '../chat/messages/chat-creator-styles.ts';
import { createPromptTokenUtilities } from './prompt-budget.ts';
import { registerMacrosShellContext } from '../macros/shell-context.ts';
import { registerReasoningShellContext } from '../chat/reasoning/shell-context.ts';
import { main_api } from '../settings/workspace-settings.ts';
import { amount_gen, chat_completion_sources, getChatCompletionModel, getOpenAIPresetService, max_context, oai_settings } from './openai/openai.ts';

export { getOpenAIPresetService };

export const { getMaxContextTokens, getMaxResponseTokens, getMaxPromptTokens } = createPromptTokenUtilities(() => ({
    context: main_api === 'openai' ? oai_settings.openai_max_context : max_context,
    response: main_api === 'openai' ? oai_settings.openai_max_tokens : amount_gen,
}));

registerMacrosShellContext({ getMaxContextTokens, getMaxPromptTokens, getMaxResponseTokens });
registerReasoningShellContext({ chat_completion_sources, getChatCompletionModel, oai_settings });
