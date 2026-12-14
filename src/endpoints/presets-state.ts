import type { DatabaseSync } from 'node:sqlite';
import type { Request } from 'express';

import { canonicalSqliteManager } from '../canonical-sqlite.ts';
import { runCanonicalMigrations } from '../canonical-sqlite-migrations.ts';
import { getPersistedCanonicalAuditStatus } from '../canonical-sqlite-shadow-import.ts';
import { ensureCanonicalSliceBackend } from '../canonical-backend.ts';
import { getCanonicalStorageSlice } from '../canonical-storage-slice-registry.ts';
import { listCanonicalPresets, PRESETS_OPENAI_API_ID } from './presets-store.ts';

export type PresetRequest = Request & { user: Request['user'] & { handle?: string } };
export type PresetBody = { name: string; apiId?: unknown; preset?: unknown; expectedRevision?: unknown };

type PresetWriteState =
    | { ok: true; db: DatabaseSync; handle: string; reason?: never; rows?: never }
    | { ok: false; reason: string; db?: DatabaseSync; handle?: string; rows?: ReturnType<typeof listCanonicalPresets> };

type PresetReadState =
    | { ok: true; rows: ReturnType<typeof listCanonicalPresets>; reason?: never; db?: DatabaseSync; handle?: string }
    | { ok: false; reason: string; rows?: ReturnType<typeof listCanonicalPresets>; db?: DatabaseSync; handle?: string };


function getRequestHandle(request: PresetRequest): string {
    return request.user?.profile?.handle ?? request.user?.handle ?? 'default-user';
}

function canReadCanonicalFeatureFlags() {
    if (globalThis.COMMAND_LINE_ARGS != null) {
        return true;
    }
    return Object.keys(process.env).some(key => key.startsWith('EMBERDESK_FEATURES_STORAGE_CANONICALSQLITE_'));
}

type PresetsSliceGate = { phase: 'writes' | 'reads' };

async function openPresetsSliceGate(request: PresetRequest, { phase }: PresetsSliceGate) {
    if (!canReadCanonicalFeatureFlags()) {
        return { ok: false as const, reason: 'canonical_flags_unavailable' };
    }

    const slice = getCanonicalStorageSlice('presets');
    const featureFlags = slice.getFeatureFlags();
    if (!featureFlags.enabled) {
        return { ok: false as const, reason: 'canonical_storage_disabled' };
    }

    const handle = getRequestHandle(request);
    await ensureCanonicalSliceBackend('presets', request.user.directories, handle);
    if (phase === 'writes' && !featureFlags.writes) {
        return { ok: false as const, reason: 'canonical_writes_disabled' };
    }
    if (phase === 'reads' && !featureFlags.reads) {
        return { ok: false as const, reason: 'canonical_reads_disabled' };
    }

    const db = canonicalSqliteManager.open({
        handle,
        directories: request.user.directories,
        featureFlags: {
            enabled: true,
            strict: !!featureFlags.strict,
        },
    });
    if (!db) {
        return { ok: false as const, reason: 'canonical_storage_unavailable' };
    }

    const migrationStatus = runCanonicalMigrations(db, { strict: !!featureFlags.strict });
    if (!migrationStatus.ok) {
        return { ok: false as const, reason: 'migration_blocked' };
    }

    const auditStatus = getPersistedCanonicalAuditStatus(db, { scope: slice.auditScope });
    if (auditStatus.blocking) {
        return { ok: false as const, reason: auditStatus.reason ?? 'presets_audit_blocked' };
    }

    const rollback = slice.getRollbackBlockers({
        db,
        featureFlags,
        phase,
        persistedAuditStatus: auditStatus,
    });
    if (!rollback.ok) {
        return { ok: false as const, reason: rollback.blockers[0]?.code ?? 'presets_slice_blocked' };
    }

    return { ok: true as const, db, handle };
}

/**
 * Resolves the canonical presets backend for a mutation. Preset JSON files
 * under `Open AI Settings/` are a one-shot migration input only — they are
 * never a runtime fallback.
 * @returns {Promise<{ok: true, db: object, handle: string} | {ok: false, reason: string}>}
 */
export async function getCanonicalPresetsWriteState(request: PresetRequest): Promise<PresetWriteState> {
    const gate = await openPresetsSliceGate(request, { phase: 'writes' });
    if (!gate.ok) return { ok: false as const, reason: gate.reason ?? 'canonical_storage_unavailable' };
    return { ok: true as const, db: gate.db, handle: gate.handle };
}

/**
 * Read-side counterpart of `getCanonicalPresetsWriteState`: open repairs or
 * writes-off must not hide readable preset lists.
 * @returns {Promise<{ok: true, rows: object[]} | {ok: false, reason: string}>}
 */
export async function getCanonicalPresetsReadState(request: PresetRequest): Promise<PresetReadState> {
    const gate = await openPresetsSliceGate(request, { phase: 'reads' });
    if (!gate.ok) {
        return { ok: false as const, reason: gate.reason ?? 'canonical_storage_unavailable' };
    }
    return { ok: true as const, rows: listCanonicalPresets(gate.db, { apiId: PRESETS_OPENAI_API_ID }) };
}
