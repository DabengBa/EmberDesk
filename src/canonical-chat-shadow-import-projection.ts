import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { toSafeString } from './object-utils.ts';

export type ChatDirectories = { root: string; chats: string; groupChats: string; storage?: string };
export type ChatItem = { ownerType: 'character' | 'group'; ownerId: string; sourcePath: string; filePath: string };
export type ChatProjection = ReturnType<typeof parseJsonlProjection>;

function hashIdentity(...parts: unknown[]) {
    const hash = crypto.createHash('sha256');
    for (const part of parts) {
        hash.update(String(part));
        hash.update('\u0000');
    }
    return hash.digest('hex');
}

export function toSourcePath(directories: Pick<ChatDirectories, 'root'>, filePath: string) {
    return path.relative(directories.root, filePath).split(path.sep).join('/');
}

export function listJsonlFiles(root: string) {
    let entries = [];
    try {
        entries = fs.readdirSync(root, { withFileTypes: true });
    } catch {
        return [];
    }
    return entries
        .filter(entry => entry.isFile() && path.extname(entry.name).toLowerCase() === '.jsonl')
        .map(entry => path.join(root, entry.name))
        .sort((left, right) => left.localeCompare(right));
}

export function listChatProjectionFiles(directories: ChatDirectories) {
    const characterFiles: ChatItem[] = [];
    let characterDirectories: fs.Dirent[] = [];
    try {
        characterDirectories = fs.readdirSync(directories?.chats, { withFileTypes: true });
    } catch {
        characterDirectories = [];
    }
    for (const entry of characterDirectories) {
        if (!entry.isDirectory() || entry.isSymbolicLink()) {
            continue;
        }
        const root = path.join(directories.chats, entry.name);
        for (const filePath of listJsonlFiles(root)) {
            characterFiles.push({
                ownerType: 'character',
                ownerId: entry.name,
                sourcePath: toSourcePath(directories, filePath),
                filePath,
            });
        }
    }

    const groupFiles: ChatItem[] = listJsonlFiles(directories?.groupChats).map(filePath => ({
        ownerType: 'group',
        ownerId: path.parse(filePath).name,
        sourcePath: toSourcePath(directories, filePath),
        filePath,
    }));
    return [...characterFiles, ...groupFiles].sort((left, right) => left.sourcePath.localeCompare(right.sourcePath));
}

export function parseJsonlProjection(item: ChatItem) {
    const sourceJsonl = fs.readFileSync(item.filePath, 'utf8');
    const lines = sourceJsonl.split('\n');
    if (lines.length > 1 && lines[lines.length - 1] === '') {
        lines.pop();
    }
    if (lines.length === 0 || lines[0] === '') {
        throw new Error('Chat JSONL must contain a header.');
    }
    const parseLine = (line: string) => JSON.parse(line.endsWith('\r') ? line.slice(0, -1) : line);
    const header = parseLine(lines[0]);
    if (!header || typeof header !== 'object' || Array.isArray(header)) {
        throw new Error('Chat JSONL header must be an object.');
    }
    const messages = lines.slice(1).map((line, order) => ({
        order,
        payloadJson: line.endsWith('\r') ? line.slice(0, -1) : line,
        payload: parseLine(line),
    }));
    if (messages.some(message => !message.payload || typeof message.payload !== 'object' || Array.isArray(message.payload))) {
        throw new Error('Chat JSONL messages must be objects.');
    }
    const stat = fs.statSync(item.filePath);
    return {
        ...item,
        sourceJsonl,
        headerPayloadJson: lines[0].endsWith('\r') ? lines[0].slice(0, -1) : lines[0],
        messages,
        sourceMtimeMs: Number(stat.mtimeMs ?? 0),
        sourceSizeBytes: Number(stat.size ?? 0),
    };
}

export function buildSessionSourceKey(projection: ChatProjection) {
    return hashIdentity(
        projection.ownerType,
        projection.ownerId,
        projection.headerPayloadJson,
    );
}

function getMessageIdentityBase(message: ChatProjection['messages'][number]) {
    const payload = message.payload;
    return payload.id
        ?? payload.mesid
        ?? payload?.extra?.id
        ?? hashIdentity(payload.name ?? '', payload.send_date ?? '', message.payloadJson);
}

export function listStringLeaves(value: unknown, fieldPath: (string | number)[] = []): { value: string; fieldPath: (string | number)[] }[] {
    if (typeof value === 'string') {
        return [{ value, fieldPath }];
    }
    if (Array.isArray(value)) {
        return value.flatMap((entry, index) => listStringLeaves(entry, [...fieldPath, index]));
    }
    if (!value || typeof value !== 'object') {
        return [];
    }
    return Object.entries(value).flatMap(([key, entry]) => listStringLeaves(entry, [...fieldPath, key]));
}

export function isManagedAttachmentCandidate(value: string) {
    return /^(files|assets|user-images)\//.test(value);
}

export function attachmentLookupPath(leaf: ReturnType<typeof listStringLeaves>[number]) {
    return leaf.fieldPath[0] === 'mes' ? leaf.value : leaf.value.replace(/^\//, '');
}

export function getManagedMediaByCompatibilityPath(db: DatabaseSync) {
    try {
        return new Map(db.prepare(`
            SELECT compatibility_path, blob_id
            FROM media_references
            WHERE deleted_at_ms IS NULL
        `).all().map(row => [row.compatibility_path, row.blob_id]));
    } catch (error) {
        if (toSafeString((error as { message?: unknown } | null | undefined)?.message ?? '').includes('no such table: media_references')) {
            return new Map();
        }
        throw error;
    }
}

export function buildChatRecord(projection: ChatProjection, db: DatabaseSync, nowMs: number) {
    const sourceKey = buildSessionSourceKey(projection);
    const occurrenceByBase = new Map();
    const mediaByPath = getManagedMediaByCompatibilityPath(db);
    return {
        id: `chat-session-${sourceKey}`,
        ownerType: projection.ownerType,
        ownerId: projection.ownerId,
        sourceKey,
        sourcePath: projection.sourcePath,
        displayName: path.parse(projection.filePath).name,
        headerPayloadJson: projection.headerPayloadJson,
        sourceJsonl: projection.sourceJsonl,
        sourceMtimeMs: projection.sourceMtimeMs,
        sourceSizeBytes: projection.sourceSizeBytes,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
        messages: projection.messages.map(message => {
            const base = String(getMessageIdentityBase(message));
            const occurrence = occurrenceByBase.get(base) ?? 0;
            occurrenceByBase.set(base, occurrence + 1);
            const identityKey = hashIdentity(base, occurrence);
            const attachments = listStringLeaves(message.payload)
                .flatMap(leaf => {
                    const blobId = mediaByPath.get(attachmentLookupPath(leaf));
                    return typeof blobId === 'string' ? [{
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
                order: message.order,
                identityKey,
                payloadJson: message.payloadJson,
                payload: message.payload,
                createdAtMs: Number(message.payload.send_date ?? 0) || null,
                attachments,
            };
        }),
    };
}
