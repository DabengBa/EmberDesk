import type { ChatRouteContext } from './chat-route-context.ts';
import type { Request, Response } from 'express';

type WriteResult = { ok?: boolean; authorityCommitted?: boolean; reason?: string };
type CanonicalDb = Parameters<ChatRouteContext['writeCanonicalChatPayload']>[0]['db'];

export function validateChatVersion(value: unknown) {
    return typeof value === 'string' && /^[0-9a-f]{32}$/.test(value);
}


export function invalidateChatProjectionAudit(context: ChatRouteContext, request: Request, db: CanonicalDb, source: string) {
    context.invalidateCanonicalAuditStatus(db, {
        scope: context.getCanonicalStorageSlice('chats').auditScope,
        handle: context.getRequestHandle(request),
        reason: 'audit_stale_after_chat_projection_failure',
        source,
    });
}

export function handleCanonicalWriteResult(response: Response, result: WriteResult, fallback: () => unknown) {
    if (!result.ok && !result.authorityCommitted) {
        if (result.reason === 'conflict' || result.reason === 'operation_mismatch') {
            return response.status(409).send({ error: result.reason === 'conflict' ? 'chat_conflict' : 'chat_operation_mismatch' });
        }
        return fallback();
    }
    return null;
}
