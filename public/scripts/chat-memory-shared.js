import { stripPipelineMarkup } from './reply-pipeline-core.js';
import {
    CHAT_MEMORY_METADATA_KEY, CHAT_MEMORY_HISTORY_LIMIT, TURN_SUMMARY_STATUS,
    CHAT_MEMORY_MAX_AUTO_ATTEMPTS, CHAT_MEMORY_ROLES,
    getDefaultChatMemoryPrompt as promptWith,
    getDefaultChatMemoryWrap as wrapWith,
    ensureChatMessageIds, partitionChatTurns, computeMemoryWindow,
    extractTurnSourceText as extractSource,
    resolveChatMemorySettings as resolveSettings,
    getChatMemoryMetadata, appendChatMemoryHistory, filterMemoryForBranch,
} from './chat-memory-core-rules.js';
import { createReconcileChatMemory } from './chat-memory-reconcile.js';
import { createApplySummariesToCoreChat } from './chat-memory-apply.js';
import { createRenderSummaryWrap } from './chat-memory-summary-render.js';
import { createTurnHash } from './chat-memory-turn-hash.js';

/** Browser-independent chat memory rules; translations and ignore key are supplied by the caller. */
export function createChatMemoryCore(translate, IGNORE_SYMBOL) {
    const getDefaultChatMemoryPrompt = () => promptWith(translate);
    const getDefaultChatMemoryWrap = () => wrapWith(translate);
    const stripMarkupForSummary = (content, invocations) => stripPipelineMarkup(typeof content === 'string' ? content : '', invocations);
    const { computeTurnHash } = createTurnHash({ ignoreSymbol: IGNORE_SYMBOL, stripMarkupForSummary });
    const renderSummaryWrap = createRenderSummaryWrap(getDefaultChatMemoryWrap);
    const reconcileChatMemory = createReconcileChatMemory({
        TURN_SUMMARY_STATUS, CHAT_MEMORY_MAX_AUTO_ATTEMPTS,
        computeTurnHash, computeMemoryWindow, partitionChatTurns,
    });
    const applySummariesToCoreChat = createApplySummariesToCoreChat({ translate, renderSummaryWrap });
    const extractTurnSourceText = (chat, turn) => extractSource(chat, turn, IGNORE_SYMBOL, stripMarkupForSummary);
    const resolveChatMemorySettings = (oaiSettings, chatMetadata) => resolveSettings(oaiSettings, chatMetadata, {
        CHAT_MEMORY_METADATA_KEY, CHAT_MEMORY_ROLES, getDefaultChatMemoryPrompt, getDefaultChatMemoryWrap,
    });

    return {
        CHAT_MEMORY_METADATA_KEY, CHAT_MEMORY_HISTORY_LIMIT, TURN_SUMMARY_STATUS,
        CHAT_MEMORY_MAX_AUTO_ATTEMPTS, getDefaultChatMemoryPrompt, getDefaultChatMemoryWrap,
        CHAT_MEMORY_ROLES, ensureChatMessageIds, partitionChatTurns,
        /** @type {(partition: { turns: object[] }, keepTurns: number) => { verbatimTurnKeys: Set<string>, summarizableTurns: object[] }} */
        computeMemoryWindow,
        stripMarkupForSummary, extractTurnSourceText, computeTurnHash,
        resolveChatMemorySettings, getChatMemoryMetadata, appendChatMemoryHistory,
        reconcileChatMemory, renderSummaryWrap, applySummariesToCoreChat, filterMemoryForBranch,
    };
}
