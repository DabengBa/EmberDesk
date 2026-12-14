import fs from 'node:fs';
import path from 'node:path';

import {
    explainCanonicalRolloutBlockers,
    getCanonicalStorageControlPlaneStatus,
    listCanonicalChatRepairs,
    listCanonicalSecretRepairs,
    listCanonicalManagedMediaRepairs,
    listCanonicalRepairs,
    listCanonicalWorldInfoRepairs,
    rebuildCanonicalChatStats,
    repairCanonicalProjection,
    repairCanonicalWorldInfoProjection,
    repairCanonicalSecretProjection,
    repairCanonicalChatProjection,
    runCanonicalAudit,
    runCanonicalSliceAudit,
    runCanonicalSliceRepair,
    runCanonicalWorldInfoAudit,
} from '../src/canonical-sqlite-operator.ts';
import { exportCanonicalStorageToFiles } from '../src/canonical-sqlite-export.ts';
import { collectCanonicalManagedMediaGarbage } from '../src/endpoints/canonical-managed-media-write-service.ts';
import {
    createCanonicalChatBackup,
    getCanonicalChatRestoreStatus,
    getCanonicalChatRestoreVersion,
    restoreCanonicalChatBackup,
} from '../src/endpoints/canonical-chat-backup-restore-service.ts';
import {
    formatListRepairs,
    formatListWorldInfoRepairs,
    formatListSecretRepairs,
    formatListManagedMediaRepairs,
    formatListChatRepairs,
    formatManagedMediaGc,
    formatRepairProjection,
    formatRebuild,
    formatStatus,
    formatBlockers,
    formatAudit,
    formatChatBackup,
    formatExportAll,
    formatChatRestore,
} from './canonical-sqlite-repair-formatters.mjs';

function getBackupFilePath(options) {
    if (!options.backupFile) {
        throw new Error('--backup-file is required for this command.');
    }
    return path.resolve(options.backupFile);
}

async function executeGroup1(options, { db, directories }) {
    let result;
    let formatter;
    switch (options.command) {
        case 'audit':
            result = await runCanonicalAudit({ handle: options.handle, directories, db });
            formatter = formatAudit;
            break;
        case 'audit-world-info':
            result = await runCanonicalWorldInfoAudit({ handle: options.handle, directories, db });
            formatter = formatAudit;
            break;
        case 'list-repairs':
            result = listCanonicalRepairs(db);
            formatter = formatListRepairs;
            break;
        case 'list-world-info-repairs':
            result = listCanonicalWorldInfoRepairs(db);
            formatter = formatListWorldInfoRepairs;
            break;
        case 'list-secret-repairs':
            result = listCanonicalSecretRepairs(db);
            formatter = formatListSecretRepairs;
            break;
        case 'list-managed-media-repairs':
            result = listCanonicalManagedMediaRepairs(db);
            formatter = formatListManagedMediaRepairs;
            break;
        case 'list-chat-repairs':
            result = listCanonicalChatRepairs(db);
            formatter = formatListChatRepairs;
            break;
        case 'repair-projection':
            result = await repairCanonicalProjection({
                db,
                directories,
                repairKeys: options.repairKeys.length ? options.repairKeys : null,
            });
            formatter = formatRepairProjection;
            break;
        case 'repair-world-info-projection':
            result = await repairCanonicalWorldInfoProjection({
                db,
                directories,
                repairKeys: options.repairKeys.length ? options.repairKeys : null,
            });
            formatter = formatRepairProjection;
            break;
    }
    return { result, formatter };
}

async function executeGroup2(options, { db, directories }) {
    let result;
    let formatter;
    switch (options.command) {
        case 'repair-secret-projection':
            result = await repairCanonicalSecretProjection({
                db,
                directories,
                repairKeys: options.repairKeys.length ? options.repairKeys : null,
            });
            formatter = formatRepairProjection;
            break;
        case 'repair-managed-media-projection':
            result = await runCanonicalSliceRepair({
                sliceKey: 'managed_media',
                db,
                directories,
                repairKeys: options.repairKeys.length ? options.repairKeys : null,
            });
            formatter = formatRepairProjection;
            break;
        case 'repair-chat-projection':
            result = await repairCanonicalChatProjection({
                db,
                directories,
                repairKeys: options.repairKeys.length ? options.repairKeys : null,
            });
            formatter = formatRepairProjection;
            break;
        case 'export-all':
            result = exportCanonicalStorageToFiles({
                db,
                directories,
                handle: options.handle,
                sliceKeys: options.slice ? [options.slice] : null,
                outDir: options.outDir,
            });
            formatter = formatExportAll;
            break;
        case 'backup-chat': {
            const backupFile = getBackupFilePath(options);
            const backup = createCanonicalChatBackup({ db });
            fs.writeFileSync(backupFile, JSON.stringify(backup, null, 2), {
                encoding: 'utf8',
                flag: 'wx',
            });
            result = {
                ok: true,
                backupFile,
                sessionCount: backup.sessions.length,
                openRepairCount: backup.projectionState.openRepairCount,
            };
            formatter = formatChatBackup;
            break;
        }
    }
    return { result, formatter };
}

async function executeGroup3(options, { db, directories }) {
    let result;
    let formatter;
    switch (options.command) {
        case 'restore-chat': {
            const backupFile = getBackupFilePath(options);
            let backup;
            try {
                backup = JSON.parse(fs.readFileSync(backupFile, 'utf8'));
            } catch (error) {
                throw new Error(`Unable to read canonical chat backup: ${String(error?.message ?? error ?? '')}`);
            }
            result = await restoreCanonicalChatBackup({
                db,
                backup,
                handle: options.handle,
                directories,
                expectedVersion: getCanonicalChatRestoreVersion(db),
                ...(options.restoreId == null ? {} : { restoreId: options.restoreId }),
            });
            formatter = formatChatRestore;
            break;
        }
        case 'chat-restore-status':
            result = getCanonicalChatRestoreStatus(db, options.restoreId);
            formatter = formatChatRestore;
            break;
        case 'gc-managed-media':
            result = await collectCanonicalManagedMediaGarbage({
                handle: options.handle,
                directories,
                db,
                dryRun: !options.apply,
            });
            formatter = formatManagedMediaGc;
            break;
        case 'rebuild-chat-stats':
            result = rebuildCanonicalChatStats({
                db,
                directories,
                avatars: options.avatars.length ? options.avatars : null,
            });
            formatter = formatRebuild;
            break;
    }
    return { result, formatter };
}

async function executeGroup4(options, { db, directories, featureFlags }) {
    let result;
    let formatter;
    switch (options.command) {
        case 'explain-blockers':
            result = explainCanonicalRolloutBlockers({
                db,
                featureFlags,
                phase: options.phase,
                sliceKey: options.slice,
            });
            formatter = formatBlockers;
            break;
        case 'status':
            result = getCanonicalStorageControlPlaneStatus({
                handle: options.handle,
                directories,
                db,
                featureFlags,
                phase: options.phase,
                sliceKeys: options.slice ? [options.slice] : null,
            });
            formatter = formatStatus;
            break;
        case 'audit-slice':
            result = await runCanonicalSliceAudit({
                sliceKey: options.slice ?? 'characters',
                handle: options.handle,
                directories,
                db,
            });
            formatter = formatAudit;
            break;
        case 'repair-slice':
            result = await runCanonicalSliceRepair({
                sliceKey: options.slice ?? 'characters',
                db,
                directories,
                repairKeys: options.repairKeys.length ? options.repairKeys : null,
            });
            formatter = formatRepairProjection;
            break;
    }
    return { result, formatter };
}

export async function executeRepairCommand(options, context) {
    switch (options.command) {
        case 'audit':
        case 'audit-world-info':
        case 'list-repairs':
        case 'list-world-info-repairs':
        case 'list-secret-repairs':
        case 'list-managed-media-repairs':
        case 'list-chat-repairs':
        case 'repair-projection':
        case 'repair-world-info-projection':
            return executeGroup1(options, context);
        case 'repair-secret-projection':
        case 'repair-managed-media-projection':
        case 'repair-chat-projection':
        case 'export-all':
        case 'backup-chat':
            return executeGroup2(options, context);
        case 'restore-chat':
        case 'chat-restore-status':
        case 'gc-managed-media':
        case 'rebuild-chat-stats':
            return executeGroup3(options, context);
        case 'explain-blockers':
        case 'status':
        case 'audit-slice':
        case 'repair-slice':
            return executeGroup4(options, context);
        default:
            throw new Error(`Unknown command: ${options.command}`);
    }
}
