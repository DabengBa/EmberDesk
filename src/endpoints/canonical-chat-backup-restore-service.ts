/**
 * Canonical chat backup/restore public surface.
 *
 * Validation, restore journal, projection execution and orchestration live in
 * focused sibling modules; this module preserves the original import path and
 * exported names.
 */
/** @public Preserves the original backup/restore import surface. */
export {
    CANONICAL_CHAT_BACKUP_MANIFEST_VERSION,
    CANONICAL_CHAT_ATTACHMENT_MANIFEST_VERSION,
    getCanonicalChatRestoreVersion,
    createCanonicalChatBackup,
    getCanonicalChatRestoreStatus,
    restoreCanonicalChatBackup,
} from './canonical-chat-backup-restore-facade.ts';
