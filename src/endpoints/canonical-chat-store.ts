/**
 * Canonical chat store public surface.
 *
 * Session reading/identity, record conversion and transactional persistence
 * live in focused sibling modules; this module preserves the original import
 * path and exported names.
 */
export {
    getCanonicalChatSession,
    listCanonicalChatSessions,
    calculateCanonicalCharacterChatStats,
    syncCanonicalCharacterChatStats,
    serializeCanonicalChatSession,
    hasCanonicalChatProjectionTombstone,
    getCanonicalChatOperation,
    getCanonicalChatMessagePayloads,
    recordCanonicalChatProjectionRepair,
    listOpenCanonicalChatProjectionRepairs,
    resolveCanonicalChatProjectionRepair,
} from './canonical-chat-store-core.ts';
export { createCanonicalChatSessionRecord } from './canonical-chat-store-record.ts';
export {
    persistCanonicalChatSessionInTransaction,
    upsertCanonicalChatSession,
    importCanonicalChatProjection,
    createCanonicalChatSession,
    saveCanonicalChatSessionIfCurrent,
    renameCanonicalChatSession,
    deleteCanonicalChatSession,
    deleteCanonicalChatSessionIfCurrent,
    retargetCanonicalChatSessionsOwner,
    deleteCanonicalChatSessionsForOwner,
} from './canonical-chat-store-persistence.ts';
