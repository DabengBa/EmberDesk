import path from 'node:path';

import { getCanonicalMigrationStatus } from './canonical-sqlite-migrations.ts';
import { classifyImportCandidate, resolveAuditDriftReason } from './canonical-import-ledger.ts';
import { countMissingCharacterAvatarBlobs } from './canonical-avatar-blobs.ts';
import { listOpenProjectionRepairs } from './canonical-sqlite-rollout-contract.ts';
import { persistCanonicalAuditStatus } from './canonical-sqlite-shadow-import.ts';
import {
    listCharacterAvatarFiles,
    getStoredCanonicalRow,
    listCanonicalRows,
    buildCanonicalCharacterRecord,
    buildCanonicalChatStatsRecord,
    isSameCharacterRecord,
    isSameChatStatsRecord,
    buildAuditEntry,
} from './canonical-sqlite-shadow-import-records.ts';
import type { AuditOptions, MigrationStatus, AuditEntry } from './canonical-sqlite-shadow-import-records.ts';
import { toSafeString } from './object-utils.ts';

function migrationBlockedResult(handle: string, migrationStatus: MigrationStatus, reason: 'migration_blocked' | 'migration_not_applied') {
    return {
        ok: false,
        handle,
        hasDrift: false,
        blocking: true,
        reason,
        migrationStatus,
        entries: [],
    };
}

export async function auditCanonicalShadowImport({
    handle,
    directories,
    db,
    buildSnapshotRow,
    auditedAtMs = Date.now(),
    projection = 'sync',
}: AuditOptions) {
    const migrationStatus = getCanonicalMigrationStatus(db);
    if (!migrationStatus.ok) {
        return migrationBlockedResult(handle, migrationStatus, 'migration_blocked');
    }

    if (migrationStatus.currentVersion !== migrationStatus.targetVersion) {
        return migrationBlockedResult(handle, migrationStatus, 'migration_not_applied');
    }

    // With projection 'off' the PNG files are export surfaces: file-side drift
    // (out-of-band edits, stale copies, missing projections, snapshot parse
    // errors) stays informational. Open projection repairs stay blocking —
    // they mark canonical writes whose export surface could not be produced.
    const suppressFileSide = projection === 'off';
    const suppressDetails = suppressFileSide
        ? { projection_mode: 'off', suppressed: true }
        : {};

    const entries: AuditEntry[] = [];
    const avatarFiles = listCharacterAvatarFiles(directories);
    const avatarFileSet = new Set(avatarFiles);

    for (const avatarFilename of avatarFiles) {
        const storedRow = getStoredCanonicalRow(db, avatarFilename);
        try {
            const snapshotRow = await buildSnapshotRow(avatarFilename, directories);
            const importClassification = snapshotRow.sourceHash
                ? classifyImportCandidate(db, {
                    sliceKey: 'characters',
                    sourcePath: path.relative(directories.root, path.join(directories.characters, avatarFilename)),
                    contentHash: snapshotRow.sourceHash,
                })
                : 'candidate';

            const characterRecord = buildCanonicalCharacterRecord(snapshotRow, storedRow?.id ?? null);
            const chatStatsRecord = buildCanonicalChatStatsRecord(directories, snapshotRow, storedRow?.id ?? null, auditedAtMs, db);

            if (!storedRow) {
                entries.push(buildAuditEntry({
                    handle,
                    avatarFilename,
                    characterId: null,
                    status: 'drift',
                    driftTypes: ['missing_db_character'],
                    details: {
                        expected_avatar_filename: avatarFilename,
                        import_classification: importClassification,
                        ...suppressDetails,
                    },
                    auditedAtMs,
                }));
                continue;
            }

            const driftTypes = [];
            const details: Record<string, unknown> = { import_classification: importClassification };

            if (!isSameCharacterRecord(storedRow, characterRecord)) {
                if (storedRow.deleted_at_ms != null) {
                    driftTypes.push('deleted_projection_still_present');
                    details.deleted_projection = {
                        deleted_at_ms: Number(storedRow.deleted_at_ms),
                        avatar_filename: storedRow.avatar_filename,
                    };
                }

                if (storedRow.card_json !== characterRecord.card_json || storedRow.shallow_json !== characterRecord.shallow_json) {
                    driftTypes.push('payload_mismatch');
                    details.payload = {
                        expected_card_json: characterRecord.card_json,
                        actual_card_json: storedRow.card_json,
                        expected_shallow_json: characterRecord.shallow_json,
                        actual_shallow_json: storedRow.shallow_json,
                    };
                }

                if (storedRow.world_name !== characterRecord.world_name) {
                    driftTypes.push('world_binding_mismatch');
                    details.world_binding = {
                        expected_world_name: characterRecord.world_name,
                        actual_world_name: storedRow.world_name,
                    };
                }
            }

            if (!isSameChatStatsRecord(storedRow, chatStatsRecord)) {
                driftTypes.push('chat_stats_mismatch');
                details.chat_stats = {
                    expected_chat_count: chatStatsRecord.chat_count,
                    actual_chat_count: Number(storedRow.chat_count ?? 0),
                    expected_chat_size_bytes: chatStatsRecord.chat_size_bytes,
                    actual_chat_size_bytes: Number(storedRow.chat_size_bytes ?? 0),
                    expected_date_last_chat_ms: chatStatsRecord.date_last_chat_ms,
                    actual_date_last_chat_ms: Number(storedRow.date_last_chat_ms ?? 0),
                };
            }

            if (driftTypes.length === 0) {
                entries.push(buildAuditEntry({
                    handle,
                    avatarFilename,
                    characterId: characterRecord.id,
                    status: 'clean',
                    driftTypes: [],
                    details: {},
                    auditedAtMs,
                }));
                continue;
            }

            // chat_stats_mismatch compares canonical stats against their
            // authoritative source — it stays blocking even when the PNG
            // projection is off; every other drift type here is file-side.
            const fileSideOnly = !driftTypes.includes('chat_stats_mismatch');
            entries.push(buildAuditEntry({
                handle,
                avatarFilename,
                characterId: characterRecord.id,
                status: 'drift',
                driftTypes,
                details: { ...details, ...(fileSideOnly ? suppressDetails : {}) },
                auditedAtMs,
            }));
        } catch (error) {
            entries.push(buildAuditEntry({
                handle,
                avatarFilename,
                characterId: storedRow?.id ?? null,
                status: 'error',
                driftTypes: ['audit_error'],
                details: {
                    errorMessage: toSafeString((error as { message?: unknown } | null | undefined)?.message ?? error ?? ''),
                    ...suppressDetails,
                },
                auditedAtMs,
            }));
        }
    }

    for (const storedRow of listCanonicalRows(db)) {
        const avatarFilename = String(storedRow.avatar_filename ?? '');
        if (!avatarFilename || avatarFileSet.has(avatarFilename)) {
            continue;
        }

        entries.push(buildAuditEntry({
            handle,
            avatarFilename,
            characterId: storedRow.id ? String(storedRow.id) : null,
            status: 'drift',
            driftTypes: [storedRow.deleted_at_ms == null ? 'missing_projection_file' : 'deleted_db_row_without_projection_cleanup'],
            details: {
                deleted_at_ms: storedRow.deleted_at_ms == null ? null : Number(storedRow.deleted_at_ms),
                ...suppressDetails,
            },
            auditedAtMs,
        }));
    }

    for (const repair of listOpenProjectionRepairs(db)) {
        entries.push(buildAuditEntry({
            handle,
            avatarFilename: repair.avatarFilename,
            characterId: repair.characterId,
            status: 'drift',
            driftTypes: ['open_projection_repair'],
            details: {
                repairKey: repair.repairKey,
                repairType: repair.repairType,
                repairReason: repair.reason,
                repairDetails: repair.details,
            },
            auditedAtMs,
        }));
    }

    const active = entries.filter(entry => !(suppressFileSide && entry.details?.suppressed));
    const hasDrift = active.some(entry => entry.status === 'drift' || entry.status === 'error');
    const result = {
        ok: !hasDrift,
        handle,
        hasDrift,
        blocking: hasDrift,
        avatarBlobMissing: countMissingCharacterAvatarBlobs(db),
        ...(hasDrift ? { reason: resolveAuditDriftReason(true, entries) } : {}),
        entries,
    };
    persistCanonicalAuditStatus(db, result, { auditedAtMs });
    return result;
}
