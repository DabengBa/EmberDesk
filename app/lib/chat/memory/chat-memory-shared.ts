import { stripPipelineMarkup } from './pipeline-markup.ts';
import {
    CHAT_MEMORY_METADATA_KEY, CHAT_MEMORY_HISTORY_LIMIT, TURN_SUMMARY_STATUS,
    CHAT_MEMORY_MAX_AUTO_ATTEMPTS, CHAT_MEMORY_ROLES,
    getDefaultChatMemoryPrompt as promptWith,
    getDefaultChatMemoryWrap as wrapWith,
    ensureChatMessageIds, partitionChatTurns, computeMemoryWindow,
    extractTurnSourceText as extractSource,
    resolveChatMemorySettings as resolveSettings,
    getChatMemoryMetadata, appendChatMemoryHistory, filterMemoryForBranch,
    type ChatTurn,
    type TranslateFn,
} from './chat-memory-core-rules.ts';
import { createReconcileChatMemory } from './chat-memory-reconcile.ts';
import { createApplySummariesToCoreChat } from './chat-memory-apply.ts';
import { createRenderSummaryWrap } from './chat-memory-summary-render.ts';
import { createTurnHash } from './chat-memory-turn-hash.ts';

/** Browser-independent chat memory rules; translations and ignore key are supplied by the caller. */
export function createChatMemoryCore(translate: TranslateFn = (text: string) => text, IGNORE_SYMBOL: string | symbol = '') {
    const getDefaultChatMemoryPrompt = (): string => promptWith(translate);
    const getDefaultChatMemoryWrap = (): string => wrapWith(translate);
    const stripMarkupForSummary = (content: unknown, invocations: readonly unknown[] | undefined): string =>
        stripPipelineMarkup(typeof content === 'string' ? content : '', invocations);
    const { computeTurnHash } = createTurnHash({ ignoreSymbol: IGNORE_SYMBOL, stripMarkupForSummary });
    const renderSummaryWrap = createRenderSummaryWrap(getDefaultChatMemoryWrap);
    const reconcileChatMemory = createReconcileChatMemory({
        TURN_SUMMARY_STATUS, CHAT_MEMORY_MAX_AUTO_ATTEMPTS,
        computeTurnHash, computeMemoryWindow, partitionChatTurns,
    });
    const applySummariesToCoreChat = createApplySummariesToCoreChat({ translate, renderSummaryWrap });
    const extractTurnSourceText = (chat: any[], turn: ChatTurn | null | undefined): string =>
        extractSource(chat, turn, IGNORE_SYMBOL, stripMarkupForSummary);
    const resolveChatMemorySettings = (
        oaiSettings: Record<string, any> | null | undefined,
        chatMetadata: Record<string, any> | null | undefined,
    ) => resolveSettings(oaiSettings, chatMetadata, {
        CHAT_MEMORY_METADATA_KEY, CHAT_MEMORY_ROLES, getDefaultChatMemoryPrompt, getDefaultChatMemoryWrap,
    });

    return {
        CHAT_MEMORY_METADATA_KEY, CHAT_MEMORY_HISTORY_LIMIT, TURN_SUMMARY_STATUS,
        CHAT_MEMORY_MAX_AUTO_ATTEMPTS, getDefaultChatMemoryPrompt, getDefaultChatMemoryWrap,
        CHAT_MEMORY_ROLES, ensureChatMessageIds, partitionChatTurns,
        computeMemoryWindow,
        stripMarkupForSummary, extractTurnSourceText, computeTurnHash,
        resolveChatMemorySettings, getChatMemoryMetadata, appendChatMemoryHistory,
        reconcileChatMemory, renderSummaryWrap, applySummariesToCoreChat, filterMemoryForBranch,
    };
}
