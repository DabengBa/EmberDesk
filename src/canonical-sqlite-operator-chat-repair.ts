import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { sync as writeFileAtomicSync } from 'write-file-atomic';
import type { DatabaseSync } from 'node:sqlite';
import type { UserDirectoryList } from './user-types.ts';
import { withCanonicalTransaction } from './canonical-sqlite.ts';
import { listOpenCanonicalChatProjectionRepairs, resolveCanonicalChatProjectionRepair } from './endpoints/canonical-chat-store.ts';
import { resolveCanonicalChatProjectionPath } from './endpoints/canonical-chat-projection-path.ts';
import { recordImportLedgerEntry, removeImportLedgerEntry } from './canonical-import-ledger.ts';
import { toSafeString } from './object-utils.ts';

type ChatRepair = ReturnType<typeof listOpenCanonicalChatProjectionRepairs>[number];
type RepairResult = { repairKey: string; status: string; operation?: string | null; blocker?: string; reason?: string; errorClass?: string };

function getCanonicalChatProjectionPath(directories: UserDirectoryList, sourcePath: string, ownerType: string, ownerId: string) {
    return resolveCanonicalChatProjectionPath({ directories, ownerType, ownerId, sourcePath });
}

function findSession(txn: DatabaseSync, repair: ChatRepair) {
    return txn.prepare('SELECT source_jsonl FROM chat_sessions WHERE owner_type = ? AND owner_id = ? AND source_path = ?')
        .get(repair.ownerType, repair.ownerId, repair.sourcePath);
}

function removeProjectionFile(filePath: string, txn: DatabaseSync, sourcePath: string) {
    fs.rmSync(filePath, { force: true });
    removeImportLedgerEntry(txn, {
        sliceKey: 'chats',
        sourcePath,
    });
}

function writeProjectionFile(filePath: string, jsonl: string, txn: DatabaseSync, repair: ChatRepair, nowMs: number) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    writeFileAtomicSync(filePath, jsonl, 'utf8');
    recordImportLedgerEntry(txn, {
        sliceKey: 'chats',
        sourcePath: repair.sourcePath,
        contentHash: crypto.createHash('sha256').update(jsonl).digest('hex'),
        origin: 'projection',
        nowMs,
    });
}

function cleanupPreviousProjection({ txn, directories, repair, filePath }: {
    txn: DatabaseSync; directories: UserDirectoryList; repair: ChatRepair; filePath: string;
}) {
    if (repair.operation !== 'rename') {
        return;
    }
    const previousSourcePath = (repair.details as { previousSourcePath?: string } | null)?.previousSourcePath;
    if (!previousSourcePath) {
        return;
    }
    const previousPath = getCanonicalChatProjectionPath(directories, previousSourcePath, repair.ownerType, repair.ownerId);
    if (previousPath === filePath) {
        return;
    }
    const previous = txn.prepare('SELECT 1 FROM chat_sessions WHERE owner_type = ? AND owner_id = ? AND source_path = ?')
        .get(repair.ownerType, repair.ownerId, previousSourcePath);
    if (!previous) {
        removeProjectionFile(previousPath, txn, previousSourcePath);
    }
}

function applyChatProjectionRepair({ txn, directories, repair, operation, nowMs }: {
    txn: DatabaseSync; directories: UserDirectoryList; repair: ChatRepair; operation: string | null | undefined; nowMs: number;
}): RepairResult {
    const current = listOpenCanonicalChatProjectionRepairs(txn).find(item => item.repairKey === repair.repairKey);
    if (!current) {
        return { repairKey: repair.repairKey, status: 'repaired', operation };
    }
    repair = current;
    const filePath = getCanonicalChatProjectionPath(directories, repair.sourcePath, repair.ownerType, repair.ownerId);
    const currentSession = findSession(txn, repair);
    if (!currentSession && repair.operation !== 'delete') {
        return { repairKey: repair.repairKey, status: 'blocked', operation: repair.operation, blocker: 'missing_canonical_chat_session' };
    }
    if (!currentSession) {
        removeProjectionFile(filePath, txn, repair.sourcePath);
    } else {
        writeProjectionFile(filePath, currentSession.source_jsonl as string, txn, repair, nowMs);
        cleanupPreviousProjection({ txn, directories, repair, filePath });
    }

    resolveCanonicalChatProjectionRepair(txn, {
        repairKey: repair.repairKey,
        resolvedAtMs: nowMs,
    });
    return {
        repairKey: repair.repairKey,
        status: 'repaired',
        operation,
    };
}

export function repairSingleCanonicalChatProjection({ db, directories, repair, nowMs = Date.now() }: { db: DatabaseSync; directories: UserDirectoryList; repair: ChatRepair; nowMs?: number }): RepairResult {
    const operation = repair.operation;
    try {
        return withCanonicalTransaction(db, txn => applyChatProjectionRepair({ txn, directories, repair, operation, nowMs }));
    } catch (error) {
        return {
            repairKey: repair.repairKey,
            status: 'failed',
            operation,
            errorClass: toSafeString((error as { name?: unknown } | null)?.name ?? 'Error'),
        };
    }
}
