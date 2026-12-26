/**
 * One adapter for the React list. It owns no DOM or selection state; the
 * existing engine and popup controllers still own execution and persistence.
 * Helpers live at module level and take the bridge context explicitly.
 */

interface RegexListRuleSummary {
    id: string;
    scriptName: string;
    disabled: boolean;
}

interface RegexListGroupSnapshot {
    type: 0 | 1 | 2;
    key: string;
    available: boolean;
    rules: RegexListRuleSummary[];
}

export interface RegexListSnapshot {
    groups: RegexListGroupSnapshot[];
}

export interface RegexListBridgeDeps {
    capture: (type: number) => any;
    read: (target: any) => any[];
    save: (scripts: any[], type: number, target: any) => Promise<unknown>;
    authorize: (target: any) => Promise<unknown>;
    edit: (id: string, type: number, target: any) => Promise<any>;
    confirm: (kind: string, toType: number | undefined, count: number) => Promise<boolean>;
    exportScripts: (scripts: any[]) => void;
    afterChange: () => Promise<unknown>;
}

interface RegexListBridgeState {
    snapshot: RegexListSnapshot;
    targets: Map<string, any>;
    listeners: Set<() => void>;
    busy: boolean;
}

interface RegexListBridgeContext extends RegexListBridgeDeps {
    state: RegexListBridgeState;
}

interface RegexListRuleRef {
    id: string;
    groupKey: string;
}

interface BoundRuleRef extends RegexListRuleRef {
    target: any;
}

export type RegexListAction =
    | { kind: 'reorder'; groupKey: string; ids: string[] }
    | { kind: 'export' | 'edit' | 'delete' | 'enable' | 'disable' | 'move'; refs: RegexListRuleRef[]; toType?: number; enabled?: boolean; authorize?: boolean };

async function attempt<T>(_ctx: RegexListBridgeContext, work: () => Promise<T>, stage: string, groupKey: string): Promise<T> {
    try {
        return await work();
    } catch (error) {
        if (error && typeof error === 'object') {
            const tagged = error as { stage?: string; groupKey?: string };
            tagged.stage ??= stage;
            tagged.groupKey ??= groupKey;
        }
        throw error;
    }
}

function conflict(message: string, groupKey: string): never {
    const error = new Error(message) as Error & { stage?: string; groupKey?: string };
    error.stage = 'conflict';
    error.groupKey = groupKey;
    throw error;
}

function refresh(ctx: RegexListBridgeContext): void {
    const { capture, read } = ctx;
    const { state } = ctx;
    const nextTargets = new Map<string, any>();
    const groups: RegexListGroupSnapshot[] = ([0, 2, 1] as const).map(type => {
        let target: any;
        try { target = capture(type); } catch { /* No selected character/preset. */ }
        const key = type === 0 ? 'global' : type === 1
            ? `character:${target?.avatar ?? ''}` : `preset:${JSON.stringify([target?.apiId, target?.name])}`;
        if (!target) return { type, key, available: false, rules: [] };
        nextTargets.set(key, target);
        const rules = read(target).map(rule => {
            rule.id ||= crypto.randomUUID();
            return { id: rule.id, scriptName: rule.scriptName, disabled: Boolean(rule.disabled) };
        });
        return { type, key, available: true, rules };
    });
    state.targets = nextTargets;
    state.snapshot = { groups };
    state.listeners.forEach(listener => listener());
}

function requireTarget(ctx: RegexListBridgeContext, key: string): any {
    const target = ctx.state.targets.get(key);
    if (!target) throw new Error('Regex target changed; select the rule again');
    return target;
}

function requireRule(ctx: RegexListBridgeContext, target: any, id: string): any {
    const matches = ctx.read(target).filter(rule => rule.id === id);
    if (matches.length !== 1) throw new Error('Regex rule changed or no longer exists');
    return matches[0];
}

function bindRefs(ctx: RegexListBridgeContext, action: { refs: RegexListRuleRef[] }): BoundRuleRef[] {
    return action.refs.map(ref => ({ ...ref, target: requireTarget(ctx, ref.groupKey) }));
}

function findDestination(ctx: RegexListBridgeContext, action: { toType?: number }): { target: any; key: string } {
    const group = ctx.state.snapshot.groups.find(item => item.type === action.toType && item.available);
    if (!group) throw new Error('Destination is not available');
    return { target: requireTarget(ctx, group.key), key: group.key };
}

function groupByTarget(refs: BoundRuleRef[]): Map<string, { target: any; ids: Set<string> }> {
    const grouped = new Map<string, { target: any; ids: Set<string> }>();
    refs.forEach(ref => {
        let bucket = grouped.get(ref.groupKey);
        if (!bucket) {
            bucket = { target: ref.target, ids: new Set() };
            grouped.set(ref.groupKey, bucket);
        }
        bucket.ids.add(ref.id);
    });
    return grouped;
}

async function saveToggleGroup(
    ctx: RegexListBridgeContext,
    action: { kind: string; enabled?: boolean; authorize?: boolean },
    target: any,
    ids: Set<string>,
    key: string,
): Promise<void> {
    const rules = ctx.read(target);
    const next = action.kind === 'delete' ? rules.filter(rule => !ids.has(rule.id))
        : rules.map(rule => ids.has(rule.id) ? { ...rule, disabled: !action.enabled } : rule);
    await attempt(ctx, () => ctx.save(next, target.type, target), 'save', key);
    if (action.kind === 'enable' && action.authorize === true) {
        await attempt(ctx, () => ctx.authorize(target), 'authorize', key);
    }
}

async function moveOneRule(
    ctx: RegexListBridgeContext,
    _action: RegexListAction,
    ref: BoundRuleRef,
    destination: any,
    destinationKey: string,
): Promise<void> {
    if (ref.target.type === destination.type) return;
    const rule = requireRule(ctx, ref.target, ref.id);
    if (ctx.read(destination).some(item => item.id === ref.id)) throw new Error('A rule with this ID already exists at the destination');
    const before = JSON.stringify(rule);
    // Never delete the only persisted copy. A partial failure leaves a copy at
    // the destination and reports Not saved.
    await attempt(ctx, () => ctx.save([...ctx.read(destination), structuredClone(rule)], destination.type, destination), 'save', destinationKey);
    await attempt(ctx, () => ctx.authorize(destination), 'authorize', destinationKey);
    // Controllers outside this list (e.g. /regex-toggle) can mutate the same
    // rule while the awaits above run. If the live source no longer matches
    // what was copied, keep it — deleting it would silently discard the change.
    const live = requireRule(ctx, ref.target, ref.id);
    if (JSON.stringify(live) !== before) {
        conflict('Regex rule changed while moving; the destination copy was kept', ref.groupKey);
    }
    await attempt(ctx, () => ctx.save(ctx.read(ref.target).filter(item => item.id !== ref.id), ref.target.type, ref.target), 'save', ref.groupKey);
}

async function runReorder(ctx: RegexListBridgeContext, action: { kind: 'reorder'; groupKey: string; ids: string[] }): Promise<void> {
    const target = requireTarget(ctx, action.groupKey);
    const rules = ctx.read(target);
    const ids = new Set(action.ids);
    if (ids.size !== rules.length || action.ids.length !== rules.length || rules.some(rule => !ids.has(rule.id))) {
        conflict('Regex list changed; reorder it again', action.groupKey);
    }
    await attempt(ctx, () => ctx.save(action.ids.map(id => requireRule(ctx, target, id)), target.type, target), 'save', action.groupKey);
}

async function runRefs(
    ctx: RegexListBridgeContext,
    action: Exclude<RegexListAction, { kind: 'reorder' }>,
): Promise<'saved' | 'cancelled' | 'unchanged' | undefined> {
    // Capture identities before a confirmation/editor/network await, then
    // re-read data immediately before each individual write.
    const refs = bindRefs(ctx, action);
    refs.forEach(ref => requireRule(ctx, ref.target, ref.id));
    if (!refs.length) return 'unchanged';
    if (action.kind === 'export') {
        ctx.exportScripts(refs.map(ref => requireRule(ctx, ref.target, ref.id)));
        return 'unchanged';
    }
    if (action.kind === 'edit') return await ctx.edit(refs[0].id, refs[0].target.type, refs[0].target);
    if (action.kind === 'move') {
        const destination = findDestination(ctx, action);
        if (!await ctx.confirm(action.kind, action.toType, refs.length)) return 'cancelled';
        for (const ref of refs) await moveOneRule(ctx, action, ref, destination.target, destination.key);
        return undefined;
    }
    if (['delete', 'move'].includes(action.kind) && !await ctx.confirm(action.kind, action.toType, refs.length)) return 'cancelled';
    for (const [key, group] of groupByTarget(refs)) {
        group.ids.forEach(id => requireRule(ctx, group.target, id));
        await saveToggleGroup(ctx, action, group.target, group.ids, key);
    }
    return undefined;
}

async function execute(ctx: RegexListBridgeContext, action: RegexListAction): Promise<'saved' | 'cancelled' | 'unchanged'> {
    if (ctx.state.busy) throw new Error('A regex operation is still pending');
    ctx.state.busy = true;
    try {
        if (action.kind === 'reorder') {
            await runReorder(ctx, action);
        } else {
            const early = await runRefs(ctx, action);
            if (early !== undefined) return early;
        }
        await ctx.afterChange();
        return 'saved';
    } finally {
        ctx.state.busy = false;
        refresh(ctx);
    }
}

export function createRegexListBridge(deps: RegexListBridgeDeps) {
    const ctx: RegexListBridgeContext = {
        ...deps,
        state: { snapshot: { groups: [] }, targets: new Map(), listeners: new Set(), busy: false },
    };
    return {
        getSnapshot: (): RegexListSnapshot => ctx.state.snapshot,
        subscribe: (listener: () => void) => {
            ctx.state.listeners.add(listener);
            return () => { ctx.state.listeners.delete(listener); };
        },
        execute: (action: RegexListAction) => execute(ctx, action),
        refresh: () => refresh(ctx),
    };
}
