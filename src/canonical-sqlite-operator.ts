import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { UserDirectoryList } from './user-types.ts';

import { sync as writeFileAtomicSync } from 'write-file-atomic';

import { AVATAR_HEIGHT, AVATAR_WIDTH, DEFAULT_AVATAR_PATH } from './constants.ts';
import { avatarToPngSized } from './image-processing.ts';
import { serverDirectory } from './server-directory.ts';
import { withCanonicalTransaction } from './canonical-sqlite.ts';
import { auditCanonicalShadowImport } from './canonical-sqlite-shadow-import.ts';
import {
    listOpenProjectionRepairs,
} from './canonical-sqlite-rollout-contract.ts';
import {
    getCanonicalCharacter,
    resolveProjectionRepair,
} from './endpoints/character-store.ts';
import {
    buildCharacterFileSnapshotRow,
} from './endpoints/character-file-snapshot.ts';
import { getCharaCardV2 } from './endpoints/character-card-v2.ts';
import { parse as parseCharacterCard, write as writeCharacterCard } from './character-card-parser.ts';
import { listOpenWorldInfoProjectionRepairs } from './endpoints/world-info-store.ts';
import { getDefaultCanonicalStorageSliceRegistry } from './canonical-storage-slice-registry.ts';

export type CharacterRepair = ReturnType<typeof listOpenProjectionRepairs>[number];
export type WorldRepair = ReturnType<typeof listOpenWorldInfoProjectionRepairs>[number];
export type RepairResult = { repairKey: string; status: string; operation?: string | null; blocker?: string; reason?: string; errorClass?: string };
export type RepairOptions = { db: DatabaseSync; directories: UserDirectoryList; repairKeys?: string[] | null; nowMs?: number };
export type AuditOptions = { handle: string; directories: UserDirectoryList; db: DatabaseSync; auditedAtMs?: number };
export type Registry = ReturnType<typeof getDefaultCanonicalStorageSliceRegistry>;

export { explainCanonicalRolloutBlockers, getCanonicalStorageControlPlaneStatus } from './canonical-sqlite-operator-status.ts';
export * from './canonical-sqlite-operator-runners.ts';



export function createSnapshotBuilder() {
    return (avatar: string, directories: Parameters<typeof auditCanonicalShadowImport>[0]['directories']) => buildCharacterFileSnapshotRow({
        avatar,
        directories: directories as UserDirectoryList,
        readCharacterData: filePath => parseCharacterCard(filePath, 'png'),
        getCharaCardV2: getCharaCardV2 as Parameters<typeof buildCharacterFileSnapshotRow>[0]['getCharaCardV2'],
    });
}

function getCharacterDirectoryPath(directories: UserDirectoryList, avatarFilename: string) {
    return path.join(directories.characters, avatarFilename);
}

function parseAvatarInternalName(avatarFilename: string) {
    return path.parse(avatarFilename).name;
}

function toJsonData(payload: object) {
    if (typeof (payload as { json_data?: unknown })?.json_data === 'string') {
        return (payload as { json_data: string }).json_data;
    }
    return JSON.stringify(payload);
}

async function normalizeImageToPngBuffer(sourcePath: string) {
    const resolvedSourcePath = path.isAbsolute(sourcePath)
        ? sourcePath
        : path.resolve(serverDirectory, sourcePath);
    try {
        return await avatarToPngSized(resolvedSourcePath, AVATAR_WIDTH, AVATAR_HEIGHT);
    } catch {
        return fs.readFileSync(resolvedSourcePath);
    }
}

async function resolveProjectionSourceImage({ repair, directories }: { repair: CharacterRepair; directories: UserDirectoryList }): Promise<{ ok: true; sourcePath: string } | { ok: false; blocker: string }> {
    const detailSource = typeof repair.details?.sourceImage === 'string' ? repair.details.sourceImage : null;
    const targetPath = repair.avatarFilename ? getCharacterDirectoryPath(directories, repair.avatarFilename) : null;

    if (detailSource && detailSource !== 'buffer' && fs.existsSync(detailSource)) {
        return { ok: true, sourcePath: detailSource };
    }
    if (targetPath && fs.existsSync(targetPath)) {
        return { ok: true, sourcePath: targetPath };
    }
    if (repair.details?.sourceAvatarPath && fs.existsSync(repair.details.sourceAvatarPath)) {
        return { ok: true, sourcePath: repair.details.sourceAvatarPath };
    }
    if (repair.details?.operation === 'create' || repair.reason === 'projection_failed') {
        return { ok: true, sourcePath: DEFAULT_AVATAR_PATH };
    }

    return {
        ok: false,
        blocker: 'missing_projection_source_image',
    };
}

async function writeProjectionFile({ directories, avatarFilename, payload, sourcePath }: { directories: UserDirectoryList; avatarFilename: string; payload: object; sourcePath: string }) {
    const outputPath = getCharacterDirectoryPath(directories, avatarFilename);
    const inputImage = await normalizeImageToPngBuffer(sourcePath);
    const outputImage = writeCharacterCard(inputImage, toJsonData(payload));
    writeFileAtomicSync(outputPath, outputImage);
    return outputPath;
}

function moveChatsIfNeeded({ oldInternalName, newInternalName, directories }: { oldInternalName: string; newInternalName: string; directories: UserDirectoryList }) {
    const oldChatsPath = path.join(directories.chats, oldInternalName);
    const newChatsPath = path.join(directories.chats, newInternalName);
    if (fs.existsSync(oldChatsPath) && !fs.existsSync(newChatsPath)) {
        fs.cpSync(oldChatsPath, newChatsPath, { recursive: true });
        fs.rmSync(oldChatsPath, { recursive: true, force: true });
    }
}

export function toRequestedRepairKeySet(repairKeys: unknown) {
    return Array.isArray(repairKeys) && repairKeys.length > 0
        ? new Set(repairKeys.map(String))
        : null;
}

export function buildMissingRepairResults(requested: Set<string> | null, openRepairs: { repairKey: unknown }[] | null | undefined): RepairResult[] {
    if (!requested) {
        return [];
    }

    const openRepairKeys = new Set((openRepairs ?? []).map(repair => String(repair.repairKey)));
    return Array.from(requested)
        .filter(repairKey => !openRepairKeys.has(repairKey))
        .map(repairKey => ({
            repairKey,
            status: 'blocked',
            blocker: 'repair_not_found',
        }));
}

function deleteProjectionForRepair({ repair, directories }: { repair: CharacterRepair; directories: UserDirectoryList }) {
    const avatarPath = getCharacterDirectoryPath(directories, repair.avatarFilename);
    if (fs.existsSync(avatarPath)) {
        fs.rmSync(avatarPath, { force: true });
    }
    if (repair.details?.deleteChats) {
        const chatsDirectoryName = repair.details?.chatsDirectoryName ?? parseAvatarInternalName(repair.avatarFilename);
        const chatsPath = path.join(directories.chats, chatsDirectoryName);
        fs.rmSync(chatsPath, { recursive: true, force: true });
    }
}

export async function repairSingleProjection({ db, directories, repair, nowMs = Date.now() }: { db: DatabaseSync; directories: UserDirectoryList; repair: CharacterRepair; nowMs?: number }): Promise<RepairResult> {
    const operation = repair.details?.operation ?? null;

    if (operation === 'delete') {
        deleteProjectionForRepair({ repair, directories });
        withCanonicalTransaction(db, txnDb => {
            resolveProjectionRepair(txnDb, {
                repairKey: repair.repairKey,
                resolvedAtMs: nowMs,
            });
        });
        return { repairKey: repair.repairKey, status: 'repaired', operation };
    }

    const payload = getCanonicalCharacter(db, repair.avatarFilename, { includeChatStats: true });
    if (!payload) {
        return {
            repairKey: repair.repairKey,
            status: 'blocked',
            operation,
            blocker: 'missing_canonical_row',
        };
    }

    const sourceImage = await resolveProjectionSourceImage({ repair, directories });
    if (!sourceImage.ok) {
        return {
            repairKey: repair.repairKey,
            status: 'blocked',
            operation,
            blocker: sourceImage.blocker,
        };
    }

    await writeProjectionFile({
        directories,
        avatarFilename: repair.avatarFilename,
        payload,
        sourcePath: sourceImage.sourcePath,
    });

    if (operation === 'rename') {
        const oldAvatarName = repair.details?.oldAvatarName;
        if (oldAvatarName) {
            const oldAvatarPath = getCharacterDirectoryPath(directories, oldAvatarName);
            if (fs.existsSync(oldAvatarPath)) {
                fs.rmSync(oldAvatarPath, { force: true });
            }
        }

        if (repair.details?.oldInternalName && repair.details?.newInternalName) {
            moveChatsIfNeeded({
                oldInternalName: repair.details.oldInternalName,
                newInternalName: repair.details.newInternalName,
                directories,
            });
        }
    }

    withCanonicalTransaction(db, txnDb => {
        resolveProjectionRepair(txnDb, {
            repairKey: repair.repairKey,
            resolvedAtMs: nowMs,
        });
    });
    return { repairKey: repair.repairKey, status: 'repaired', operation };
}
