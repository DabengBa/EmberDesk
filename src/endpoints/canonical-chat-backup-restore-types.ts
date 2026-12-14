import type { listCanonicalChatSessions } from './canonical-chat-store.ts';

export const CANONICAL_CHAT_BACKUP_MANIFEST_VERSION = 2;
export const CANONICAL_CHAT_ATTACHMENT_MANIFEST_VERSION = 1;
export const RESTORE_ID_PATTERN = /^chat-restore-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export type CanonicalChatSessionRowSnapshot = ReturnType<typeof listCanonicalChatSessions>[number];
