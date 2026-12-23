import { IGNORE_SYMBOL } from '../../constants.ts';
import { translate } from '../../i18n/runtime.ts';
import { createChatMemoryCore } from './chat-memory-shared.ts';

export const {
    CHAT_MEMORY_METADATA_KEY,
    TURN_SUMMARY_STATUS,
    CHAT_MEMORY_MAX_AUTO_ATTEMPTS,
    ensureChatMessageIds,
    partitionChatTurns,
    computeMemoryWindow,
    stripMarkupForSummary,
    extractTurnSourceText,
    computeTurnHash,
    resolveChatMemorySettings,
    getChatMemoryMetadata,
    appendChatMemoryHistory,
    reconcileChatMemory,
    renderSummaryWrap,
    applySummariesToCoreChat,
    filterMemoryForBranch,
} = createChatMemoryCore(translate, IGNORE_SYMBOL);

export type {
    ChatTurnItem,
    ChatTurn,
    ChatLeadingGroup,
    ChatPartition,
    ChatMemorySettings,
    ChatMemoryHistoryEntry,
    ChatMemorySummaryRecord,
    ChatMemoryMetadata,
    TurnSummaryStatus,
} from './chat-memory-core-rules.ts';
export type { ReconcileResult, ReconcilePendingItem } from './chat-memory-reconcile.ts';
export type { ApplySummariesOptions, ApplySummariesResult, SummarizedEntryInfo } from './chat-memory-apply.ts';
