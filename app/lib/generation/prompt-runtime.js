export { parseMesExamples } from '../workspace-runtime-helpers.ts';
export * from '../macros/substitute.js';
export { macros, MacroCategory } from '../macros/macro-system.js';
export { MacrosParser } from '../macros/legacy-macros.js';
export * from './character-card.js';
export * from './prompt-injections.js';
export * from './markdown.js';
export * from './response-data.js';
export * from '../chat/style-tags.ts';
export { extractReasoningFromData, removeReasoningFromString, updateReasoningUI, parseReasoningFromString } from '../chat/reasoning/reasoning.js';
export { CHAT_MEMORY_METADATA_KEY, filterMemoryForBranch, getChatMemoryMetadata } from '../chat/memory/chat-memory-core.js';
export { getChatMemoryView, runImmediateMemoryConsolidation, subscribeChatMemory, updateChatMemorySettings, regenerateChatMemoryTurn, retryChatMemoryTurn, setChatMemoryPinned } from '../chat/memory/chat-memory-service.js';
export { addCopyToCodeBlocks, addOneMessage, appendMediaToMessage, cleanUpMessage, formatGenerationTimer, getMediaDisplay, getMediaIndex, messageFormatting, processImageAttachment, replaceGenerationRecoveryMessage, saveReply, scrollChatToBottom, updateMessageBlock } from '../chat/messages/message-service.js';
export { getSystemMessageByType, sendSystemMessage, system_message_types, SAFETY_CHAT } from '../chat/messages/system-messages.js';
export { checkForCreatorNotesStyles, openGlobalStylesPreferenceDialog } from '../chat/messages/chat-creator-styles.js';
import { createPromptTokenUtilities } from './prompt-budget.js';
import { registerMacrosShellContext } from '../macros/shell-context.js';
import { registerReasoningShellContext } from '../chat/reasoning/shell-context.js';
import { main_api } from '../../compat/workspace-settings.ts';
import { amount_gen, chat_completion_sources, getChatCompletionModel, getOpenAIPresetService, max_context, oai_settings } from './openai/openai.js';

export { getOpenAIPresetService };

export const { getMaxContextTokens, getMaxResponseTokens, getMaxPromptTokens } = createPromptTokenUtilities(() => ({
    context: main_api === 'openai' ? oai_settings.openai_max_context : max_context,
    response: main_api === 'openai' ? oai_settings.openai_max_tokens : amount_gen,
}));

registerMacrosShellContext({ getMaxContextTokens, getMaxPromptTokens, getMaxResponseTokens });
registerReasoningShellContext({ chat_completion_sources, getChatCompletionModel, oai_settings });
