export { parseMesExamples } from '../lib/workspace-runtime-helpers';
export * from '../lib/macros/substitute.js';
export { macros, MacroCategory } from '../lib/macros/macro-system.js';
export { MacrosParser } from '../lib/macros/legacy-macros.js';
export * from '../lib/generation/character-card.js';
export * from '../lib/generation/prompt-injections.js';
export * from '../lib/generation/markdown.js';
export * from '../lib/generation/response-data.js';
export * from '../lib/chat/style-tags';
export { extractReasoningFromData, removeReasoningFromString, updateReasoningUI, parseReasoningFromString } from '../lib/chat/reasoning/reasoning.js';
export { CHAT_MEMORY_METADATA_KEY, filterMemoryForBranch, getChatMemoryMetadata } from '../lib/chat/memory/chat-memory-core.js';
export { getChatMemoryView, runImmediateMemoryConsolidation, subscribeChatMemory, updateChatMemorySettings, regenerateChatMemoryTurn, retryChatMemoryTurn, setChatMemoryPinned } from '../lib/chat/memory/chat-memory-service.js';
export { addCopyToCodeBlocks, addOneMessage, appendMediaToMessage, cleanUpMessage, formatGenerationTimer, getMediaDisplay, getMediaIndex, messageFormatting, processImageAttachment, replaceGenerationRecoveryMessage, saveReply, scrollChatToBottom, updateMessageBlock } from '../lib/chat/messages/message-service.js';
export { getSystemMessageByType, sendSystemMessage, system_message_types, SAFETY_CHAT } from '../lib/chat/messages/system-messages.js';
export { checkForCreatorNotesStyles, openGlobalStylesPreferenceDialog } from '../lib/chat/messages/chat-creator-styles.js';
import { createPromptTokenUtilities } from '../lib/generation/prompt-budget.js';
import { registerMacrosShellContext } from '../lib/macros/shell-context.js';
import { registerReasoningShellContext } from '../lib/chat/reasoning/shell-context.js';
import { main_api } from './workspace-settings';
import { amount_gen, chat_completion_sources, getChatCompletionModel, getOpenAIPresetService, max_context, oai_settings } from '/scripts/openai.js';

export { getOpenAIPresetService };

export const { getMaxContextTokens, getMaxResponseTokens, getMaxPromptTokens } = createPromptTokenUtilities(() => ({
    context: main_api === 'openai' ? oai_settings.openai_max_context : max_context,
    response: main_api === 'openai' ? oai_settings.openai_max_tokens : amount_gen,
}));

registerMacrosShellContext({ getMaxContextTokens, getMaxPromptTokens, getMaxResponseTokens });
registerReasoningShellContext({ chat_completion_sources, getChatCompletionModel, oai_settings });
