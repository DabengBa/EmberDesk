import type { DatabaseSync } from 'node:sqlite';
import type { CanonicalChatLocator } from './canonical-chat-read-service.ts';

import path from 'node:path';

import type { ChatRecord } from './canonical-chat-store-core.ts';
import {
    getCanonicalChatSession,
    getMessageIdentityBase,
    getManagedMediaByCompatibilityPath,
    hashIdentity,
    listStringLeaves,
    parsePayloadObject,
} from './canonical-chat-store-core.ts';
import { toSafeString } from '../object-utils.ts';

/**
 * Converts a route-visible full chat payload into an opaque canonical session record.
 * Unknown header/message fields remain in payload JSON unchanged.
 */
export function createCanonicalChatSessionRecord(db: DatabaseSync, {
    locator,
    payload,
    nowMs = Date.now(),
}: { locator: CanonicalChatLocator; payload: unknown; nowMs?: number }): ChatRecord {
    if (!locator || !['character', 'group'].includes(locator.ownerType)
        || !locator.ownerId || !locator.sourcePath) {
        throw new Error('Canonical chat locator is invalid.');
    }
    if (!Array.isArray(payload) || payload.length === 0) {
        throw new Error('Canonical chat payload must include a header.');
    }

    const header = parsePayloadObject(payload[0], 'header');
    const existing = getCanonicalChatSession(db, locator);
    const sourceKey = existing?.source_key ?? hashIdentity(
        locator.ownerType,
        locator.ownerId,
        locator.sourcePath,
    );
    const mediaByPath = getManagedMediaByCompatibilityPath(db);
    const occurrences = new Map<string, number>();
    const headerPayloadJson = JSON.stringify(header);
    const messages = payload.slice(1).map((value, order) => {
        const message = parsePayloadObject(value, 'message');
        const payloadJson = JSON.stringify(message);
        const base = toSafeString(getMessageIdentityBase(message, payloadJson));
        const occurrence = occurrences.get(base) ?? 0;
        occurrences.set(base, occurrence + 1);
        const identityKey = hashIdentity(base, occurrence);
        const attachments = listStringLeaves(message).flatMap(leaf => {
            const blobId = mediaByPath.get(leaf.value) ?? mediaByPath.get(leaf.value.replace(/^\//, ''));
            return blobId ? [{
                blobId,
                role: 'attachment',
                compatibility: {
                    path: leaf.value,
                    fieldPath: leaf.fieldPath,
                },
            }] : [];
        });

        return {
            id: `chat-message-${hashIdentity(sourceKey, identityKey)}`,
            order,
            identityKey,
            payloadJson,
            payload: message,
            createdAtMs: Number(message.send_date ?? 0) || null,
            attachments,
        };
    });
    const sourceJsonl = [headerPayloadJson, ...messages.map(message => message.payloadJson)].join('\n');

    return {
        id: existing?.id ?? `chat-session-${sourceKey}`,
        ownerType: locator.ownerType,
        ownerId: String(locator.ownerId),
        sourceKey,
        sourcePath: String(locator.sourcePath),
        displayName: path.posix.parse(String(locator.sourcePath)).name,
        headerPayloadJson,
        sourceJsonl,
        sourceMtimeMs: Number(nowMs),
        sourceSizeBytes: Buffer.byteLength(sourceJsonl),
        createdAtMs: Number(existing?.created_at_ms ?? nowMs),
        updatedAtMs: Number(nowMs),
        messages,
    };
}
