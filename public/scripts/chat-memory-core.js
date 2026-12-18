import { IGNORE_SYMBOL } from '/react/login/workspace/foundation.js';
import { translate } from '/react/login/workspace/foundation.js';
import { createChatMemoryCore } from './chat-memory-shared.js';

export const { CHAT_MEMORY_METADATA_KEY, TURN_SUMMARY_STATUS, CHAT_MEMORY_MAX_AUTO_ATTEMPTS, ensureChatMessageIds, partitionChatTurns, computeMemoryWindow, stripMarkupForSummary, extractTurnSourceText, computeTurnHash, resolveChatMemorySettings, getChatMemoryMetadata, appendChatMemoryHistory, reconcileChatMemory, renderSummaryWrap, applySummariesToCoreChat, filterMemoryForBranch } = createChatMemoryCore(translate, IGNORE_SYMBOL);
