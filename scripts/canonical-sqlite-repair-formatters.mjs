export function formatListRepairs(repairs) {
    const lines = [
        'Canonical SQLite repairs',
        `open: ${repairs.length}`,
    ];
    for (const repair of repairs) {
        lines.push(`- ${repair.repairKey} | ${repair.details.operation ?? 'unknown'} | ${repair.avatarFilename} | ${repair.reason}`);
    }
    return `${lines.join('\n')}\n`;
}

export function formatListWorldInfoRepairs(repairs) {
    const lines = [
        'Canonical SQLite World Info repairs',
        `open: ${repairs.length}`,
    ];
    for (const repair of repairs) {
        lines.push(`- ${repair.repairKey} | ${repair.details.operation ?? 'unknown'} | ${repair.worldName} | ${repair.reason}`);
    }
    return `${lines.join('\n')}\n`;
}

export function formatListSecretRepairs(repairs) {
    const lines = [
        'Canonical SQLite secret repairs',
        `open: ${repairs.length}`,
    ];
    for (const repair of repairs) {
        lines.push(`- ${repair.repairKey} | ${repair.operation} | ${repair.key} | ${repair.errorClass}`);
    }
    return `${lines.join('\n')}\n`;
}

export function formatListManagedMediaRepairs(repairs) {
    const lines = [
        'Canonical SQLite managed media repairs',
        `open: ${repairs.length}`,
    ];
    for (const repair of repairs) {
        lines.push(`- ${repair.repairKey} | ${repair.operation} | ${repair.details.compatibilityPath ?? ''} | ${repair.reason}`);
    }
    return `${lines.join('\n')}\n`;
}

export function formatListChatRepairs(repairs) {
    const lines = [
        'Canonical SQLite chat repairs',
        `open: ${repairs.length}`,
    ];
    for (const repair of repairs) {
        lines.push(`- ${repair.repairKey} | ${repair.operation} | ${repair.sourcePath} | ${repair.reason}`);
    }
    return `${lines.join('\n')}\n`;
}

export function formatManagedMediaGc(result) {
    const lines = [
        'Canonical SQLite managed media GC',
        `mode: ${result.dryRun ? 'dry-run' : 'apply'}`,
        `candidates: ${result.candidateCount}`,
        `deleted: ${result.deletedCount}`,
    ];
    for (const candidate of result.candidates ?? []) {
        lines.push(`- ${candidate.relativePath}`);
    }
    return `${lines.join('\n')}\n`;
}

export function formatRepairProjection(result) {
    const repaired = result.results.filter(item => item.status === 'repaired').length;
    const blocked = result.results.filter(item => item.status === 'blocked').length;
    const lines = [
        'Canonical SQLite repair-projection',
        `repaired: ${repaired}`,
        `blocked: ${blocked}`,
    ];
    for (const item of result.results) {
        lines.push(`- ${item.repairKey} | ${item.status} | ${item.operation ?? 'unknown'}${item.blocker ? ` | ${item.blocker}` : ''}`);
    }
    return `${lines.join('\n')}\n`;
}

export function formatRebuild(result) {
    const lines = [
        'Canonical SQLite rebuild-chat-stats',
        `rebuilt: ${result.rebuilt.length}`,
    ];
    for (const item of result.rebuilt) {
        lines.push(`- ${item.avatarFilename} | chats=${item.chatCount} | bytes=${item.chatSizeBytes}`);
    }
    return `${lines.join('\n')}\n`;
}

export function formatStatus(result) {
    const lines = [
        'Canonical SQLite control-plane status',
        `handle: ${result.handle ?? ''}`,
        `phase: ${result.phase}`,
        `status: ${result.ok ? 'ready' : 'blocked'}`,
    ];
    for (const slice of result.slices) {
        lines.push(`- ${slice.key} | ${slice.ready ? 'ready' : 'blocked'} | repairs=${slice.openRepairCount} | audit=${slice.audit.blocking ? 'blocking' : 'ok'}`);
        for (const blocker of slice.rollback.blockers) {
            lines.push(`  blocker: ${blocker.code}`);
        }
    }
    return `${lines.join('\n')}\n`;
}

export function formatBlockers(result) {
    const lines = [
        'Canonical SQLite blockers',
        `phase: ${result.phase}`,
        `status: ${result.ok ? 'clear' : 'blocked'}`,
    ];
    for (const blocker of result.blockers) {
        lines.push(`- ${blocker.code}`);
    }
    return `${lines.join('\n')}\n`;
}

export function formatAudit(result) {
    const driftCount = result.entries.filter(entry => entry.status === 'drift').length;
    const errorCount = result.entries.filter(entry => entry.status === 'error').length;
    const lines = [
        'Canonical SQLite audit',
        `status: ${result.ok ? 'clean' : 'blocked'}`,
        `entries: ${result.entries.length}`,
        `drift: ${driftCount}`,
        `error: ${errorCount}`,
    ];
    if (result.reason) {
        lines.push(`reason: ${result.reason}`);
    }
    return `${lines.join('\n')}\n`;
}

export function formatChatBackup(result) {
    return [
        'Canonical chat backup',
        `file: ${result.backupFile}`,
        `sessions: ${result.sessionCount}`,
        `open repairs: ${result.openRepairCount}`,
    ].join('\n') + '\n';
}

export function formatExportAll(result) {
    const lines = ['Canonical SQLite export', `status: ${result.ok ? 'ok' : 'partial'}`];
    for (const slice of result.slices) {
        const exported = slice.results.filter(entry => entry.status === 'exported').length;
        const failed = slice.results.filter(entry => entry.status === 'error').length;
        lines.push(`- ${slice.slice}: exported=${exported} skipped=${slice.results.length - exported - failed} errors=${failed}`);
        for (const entry of slice.results.filter(item => item.status === 'error' || item.status === 'json_fallback')) {
            lines.push(`    ${entry.status}: ${entry.path ?? entry.avatar ?? entry.name ?? entry.sessionId ?? ''} ${entry.reason ?? entry.error ?? ''}`.trimEnd());
        }
    }
    if (result.manifestPath) {
        lines.push(`manifest: ${result.manifestPath}`);
    }
    return `${lines.join('\n')}\n`;
}

export function formatChatRestore(result) {
    return [
        'Canonical chat restore',
        `status: ${result.status}`,
        `restore id: ${result.restoreId ?? ''}`,
        `commit state: ${result.commitState ?? 'unknown'}`,
        ...(result.reasonCode ? [`reason: ${result.reasonCode}`] : []),
        ...(result.guidance ? [result.guidance] : []),
        ...(result.journalWritten === false ? ['Warning: restore journal write failed; status may be stale.'] : []),
    ].join('\n') + '\n';
}
