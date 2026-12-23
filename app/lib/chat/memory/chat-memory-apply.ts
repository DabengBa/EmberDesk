import type { ChatMemorySummaryRecord, TranslateFn } from './chat-memory-core-rules.ts';
import type { RenderSummaryWrapFn } from './chat-memory-summary-render.ts';

interface SummaryReplacement {
    lo: number;
    hi: number;
    summary: ChatMemorySummaryRecord;
    matchedIds: string[];
}

interface SummaryReplacementGroup {
    lo: number;
    hi: number;
    members: SummaryReplacement[];
}

export interface ApplySummariesOptions {
    role?: string;
    wrap?: string;
    name1?: string;
    name2?: string;
    includeTurns?: boolean;
}

interface ApplySummariesInternalSettings {
    role: string;
    wrap: string;
    name1: string;
    name2: string;
    includeTurns: boolean;
    translate: TranslateFn;
    renderSummaryWrap: RenderSummaryWrapFn;
}

export interface SummarizedEntryInfo {
    identifier: string;
    role: string;
    turnIndex: number;
    turnKey: string;
    summaryId: string;
    text: string;
    coveredCount: number;
    stale: boolean;
    manual: boolean;
    grouped: boolean;
}

export interface ApplySummariesResult {
    items: any[];
    summarized: SummarizedEntryInfo[];
}

/** Summary application: collapses summarized turn ranges into wire messages. */
function buildReplacements(items: any[], activeSummaries: ChatMemorySummaryRecord[]): SummaryReplacement[] {
    const replacements: SummaryReplacement[] = [];
    for (const summary of activeSummaries) {
        const covered = new Set<string>(Array.isArray(summary.messageIds) ? summary.messageIds.filter((id): id is string => typeof id === 'string' && id.length > 0) : []);
        if (!covered.size) {
            continue;
        }
        let lo = -1;
        let hi = -1;
        const matchedIds: string[] = [];
        for (let i = 0; i < items.length; i++) {
            const id = items[i]?.extra?.id;
            if (id !== undefined && id !== null && covered.has(id)) {
                if (lo === -1) {
                    lo = i;
                }
                hi = i;
                matchedIds.push(id);
            }
        }
        if (lo !== -1) {
            replacements.push({ lo, hi, summary, matchedIds });
        }
    }
    return replacements.sort((a, b) => a.lo - b.lo);
}

function groupReplacements(replacements: SummaryReplacement[]): SummaryReplacementGroup[] {
    // Drop overlapping coverage before grouping (e.g. two records anchoring
    // one merged turn) — reconcile converges the records later.
    const clean: SummaryReplacement[] = [];
    let claimCursor = 0;
    for (const rep of replacements) {
        if (rep.lo >= claimCursor) {
            clean.push(rep);
            claimCursor = rep.hi + 1;
        }
    }
    // Merge adjacent covered ranges into ONE aggregated wire message: a run
    // of back-to-back summarized turns (no verbatim message between them)
    // collapses into a single pseudo message with per-turn labels inside a
    // single wrap — saves per-message framing and repeat wrap overhead.
    const groups: SummaryReplacementGroup[] = [];
    for (const rep of clean) {
        const last = groups.at(-1);
        if (last && rep.lo === last.hi + 1) {
            last.members.push(rep);
            last.hi = rep.hi;
        } else {
            groups.push({ lo: rep.lo, hi: rep.hi, members: [rep] });
        }
    }
    return groups;
}

function renderTurns(
    members: SummaryReplacement[],
    wrap: string,
    name1: string,
    name2: string,
    renderSummaryWrap: RenderSummaryWrapFn,
): Array<{ key: string; text: string }> {
    return members.map(({ summary }) => ({
        key: summary.turnKey ?? summary.id,
        text: renderSummaryWrap(wrap, {
            summary: String(summary.text ?? ''),
            turnIndex: summary.turnIndex ?? 0,
            name1,
            name2,
        }),
    }));
}

function buildGroup(
    group: SummaryReplacementGroup,
    items: any[],
    settings: ApplySummariesInternalSettings,
): { message: Record<string, any>; summarized: SummarizedEntryInfo[] } {
    const { role, wrap, name1, name2, includeTurns, translate, renderSummaryWrap } = settings;
    const members = group.members;
    const single = members.length === 1;
    const turnIndices = members.map(m => m.summary.turnIndex ?? 0);
    const wireId = single
        ? `chatSummary-turn-${turnIndices[0]}`
        : `chatSummary-turns-${turnIndices[0]}-${turnIndices.at(-1)}`;
    const body = buildBody(members, single, translate);
    const meta = {
        summaryId: single ? members[0].summary.id : null,
        summaryIds: members.map(m => m.summary.id),
        turnKey: single ? members[0].summary.turnKey : null,
        turnKeys: members.map(m => m.summary.turnKey),
        turnIndex: turnIndices[0],
        turnIndices,
        coveredIds: members.flatMap(m => m.matchedIds),
        ...(includeTurns ? { turns: renderTurns(members, wrap, name1, name2, renderSummaryWrap) } : {}),
    };
    const roleName = role === 'assistant' ? name2 : role === 'user' ? name1 : '';
    const message = {
        name: roleName,
        is_user: role === 'user',
        is_system: false,
        // Assistant-role summaries get the character avatar + name prefix
        // under DEFAULT names_behavior, matching a real assistant row.
        force_avatar: role === 'assistant',
        mes: renderSummaryWrap(wrap, { summary: body, turnIndex: meta.turnIndex, name1, name2 }),
        send_date: items[group.lo]?.send_date,
        extra: {
            ...(role === 'system' ? { type: 'narrator' } : {}),
            chatMemorySummary: meta,
        },
    };
    const summarized: SummarizedEntryInfo[] = members.map(({ summary, matchedIds }) => ({
        identifier: wireId,
        role,
        turnIndex: summary.turnIndex ?? 0,
        turnKey: summary.turnKey,
        summaryId: summary.id,
        text: String(summary.text ?? ''),
        coveredCount: matchedIds.length,
        stale: !!summary.stale,
        manual: !!summary.manual,
        grouped: !single,
    }));
    return { message, summarized };
}

function buildBody(members: SummaryReplacement[], single: boolean, translate: TranslateFn): string {
    if (single) {
        return String(members[0].summary.text ?? '');
    }
    return members.map(m => translate('Turn ${0}: ${1}')
        .replace('${0}', String((m.summary.turnIndex ?? 0) + 1))
        .replace('${1}', String(m.summary.text ?? ''))).join('\n');
}

function applySummaries(
    coreChat: any[],
    activeSummaries: ChatMemorySummaryRecord[],
    settings: ApplySummariesInternalSettings,
): ApplySummariesResult {
    const items = Array.isArray(coreChat) ? coreChat : [];
    if (!items.length || !Array.isArray(activeSummaries) || !activeSummaries.length) {
        return { items, summarized: [] };
    }
    const replacements = buildReplacements(items, activeSummaries);
    if (!replacements.length) {
        return { items, summarized: [] };
    }
    const groups = groupReplacements(replacements);
    const summarized: SummarizedEntryInfo[] = [];
    const next: any[] = [];
    let cursor = 0;
    for (const group of groups) {
        for (let i = cursor; i < group.lo; i++) {
            next.push(items[i]);
        }
        const built = buildGroup(group, items, settings);
        next.push(built.message);
        summarized.push(...built.summarized);
        cursor = group.hi + 1;
    }
    for (let i = cursor; i < items.length; i++) {
        next.push(items[i]);
    }
    return { items: next, summarized };
}

/** Dependencies are injected to preserve the original closure semantics. */
export function createApplySummariesToCoreChat({ translate, renderSummaryWrap }: {
    translate: TranslateFn;
    renderSummaryWrap: RenderSummaryWrapFn;
}): (coreChat: any[], activeSummaries: ChatMemorySummaryRecord[], options?: ApplySummariesOptions) => ApplySummariesResult {
    return function applySummariesToCoreChat(
        coreChat: any[],
        activeSummaries: ChatMemorySummaryRecord[],
        { role = 'system', wrap = '', name1 = '', name2 = '', includeTurns = false }: ApplySummariesOptions = {},
    ): ApplySummariesResult {
        return applySummaries(coreChat, activeSummaries, { role, wrap, name1, name2, includeTurns, translate, renderSummaryWrap });
    };
}
