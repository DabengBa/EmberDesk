import path from 'node:path';
import { createWireLogRecorder, normalizeWireLogOptions } from './wire-log-recorder.ts';
import type { DatabaseSync } from 'node:sqlite';
import { withCanonicalTransaction } from './canonical-sqlite.ts';
import type { CanonicalChatLocator } from './endpoints/canonical-chat-read-service.ts';
import { getCanonicalChatSession } from './endpoints/canonical-chat-store.ts';
import type { Directories } from './endpoints/chat-generation-routes-support.ts';
import { readSecret, SECRET_KEYS } from './endpoints/secrets.ts';
import { backgroundConnection } from './server-chat-memory.ts';
import { streamServerModel } from './server-generation-model-transport.ts';
import { readServerPromptSnapshot, record, ServerPromptError } from './server-prompt/snapshot.ts';
import { parseRuby, prepareRubyTask, rubyOutputEntry, rubySchedule, rubyTurns, type RubyTask } from './ruby-engine.ts';
import { publishRuby, readRuby, readRubyPreference, rubyTarget, saveRuby, saveRubyPreference } from './ruby-store.ts';

type Context = { db: DatabaseSync; handle: string; locator: CanonicalChatLocator; directories: Directories };
type Job = { taskId: string; turn: number; end: number; manual: boolean; retryFrom?: number };
type Event = Job & { id: number; name: string; from: number; status: string; model: string; presetId: string };
type Control = {
    enabled: boolean; presetId: string; start: number; toggles: Record<string, boolean>;
    history: Event[]; pending: Job[]; running: Event | null;
};
const active = new Map<string, AbortController>();

// Character owners are non-empty. The empty key is the per-user master switch.
export function rubyPreferences(db: DatabaseSync, handle: string, owner: string, enabled?: boolean) {
    return withCanonicalTransaction(db, () => {
        if (enabled !== undefined) {
            saveRubyPreference(db, owner, enabled);
            if (!enabled) {
                const sessions = db.prepare(`SELECT chat_id, control_json FROM ruby_chat_state JOIN chat_sessions ON chat_id=id
                    WHERE owner_type='character' AND (?='' OR owner_id=?)`).all(owner, owner);
                const update = db.prepare('UPDATE ruby_chat_state SET control_json=? WHERE chat_id=?');
                for (const session of sessions) {
                    const id = JSON.stringify([handle, session.chat_id]);
                    active.get(id)?.abort();
                    active.delete(id);
                    const control: Control = JSON.parse(String(session.control_json));
                    if (control.running) log(control, control.running, 'paused');
                    control.pending = [];
                    control.start = -1;
                    update.run(JSON.stringify(control), session.chat_id);
                }
            }
        }
        const global = readRubyPreference(db, '') === true;
        return { global, enabled: owner ? readRubyPreference(db, owner) === true : global };
    });
}

function load({ db, handle, locator }: Context) {
    const session = getCanonicalChatSession(db, locator);
    if (!session) throw new ServerPromptError('source_not_found', 'Missing chat');
    const snapshot = readServerPromptSnapshot(db, { userId: handle, locator, avatar: `${locator.ownerId}.png` });
    const config = parseRuby(snapshot.character);
    const stored = readRuby(db, locator);
    const global = readRubyPreference(db, '') === true;
    const allowed = global && readRubyPreference(db, locator.ownerId) === true;
    const turn = rubyTurns(snapshot.chat).length;
    const control: Control = stored ? stored.control as Control : {
        enabled: true, presetId: config.activePresetId, start: turn, toggles: {}, history: [], pending: [], running: null,
    };
    const preset = config.presets.find(item => item.id === control.presetId);
    const key = (task: RubyTask) => JSON.stringify([control.presetId, task.id]);
    const tasks = (preset?.tasks ?? []).map(task => ({ ...task, enabled: control.toggles[key(task)] ?? task.enabled }));
    const results = stored?.results ?? [];
    const connection = backgroundConnection(record(snapshot.settings.oai_settings));
    const id = JSON.stringify([handle, session.id]);
    return { snapshot, tasks, config, key, control, results, turn, connection, id, book: stored?.book ?? '', global, allowed, stored: !!stored };
}

function log(control: Control, event: Event, status: string) {
    control.history = [...control.history.slice(-49), { ...event, status }];
    control.running = null;
}

function enqueue(state: ReturnType<typeof load>, manual?: RubyTask) {
    const { control, tasks, snapshot, turn } = state;
    for (const task of manual ? [manual] : tasks) {
        if (!manual && !rubySchedule(tasks, task, turn).due) continue;
        if ([control.running, ...control.pending].some(job => job?.taskId === task.id && job.turn === turn)) continue;
        control.pending.push({ taskId: task.id, turn, end: snapshot.chat.length, manual: !!manual });
    }
}

function claim(ctx: Context, id: string) {
    const { db, locator } = ctx;
    const state = load(ctx);
    const { control, snapshot, tasks, results, key, connection } = state;
    if (state.id !== id || !state.allowed || !control.enabled || control.running) return;
    while (control.pending.length) {
        const job = control.pending.shift()!;
        const task = tasks.find(item => item.id === job.taskId);
        if (!task || (!job.manual && !task.enabled)) continue;
        const chat = snapshot.chat.slice(0, job.end);
        const result = results.find(row => row.key === key(task));
        const since = job.retryFrom !== undefined ? job.retryFrom - 1 : job.manual ? (result && result.turn < job.turn ? result.turn : Math.max(0, job.turn - 20)) : Math.max(Math.min(control.start, job.turn), result?.turn ?? 0);
        const event = { ...job, id: (control.history.at(-1)?.id ?? 0) + 1, presetId: control.presetId, name: task.name, from: since + 1, model: connection?.connection.model ?? '', status: 'running' };
        const outputs: Record<string, string> = Object.create(null);
        for (const source of tasks) {
            const prior = results.find(row => row.key === key(source));
            const last = [...control.history].reverse().find(item => item.presetId === control.presetId && item.taskId === source.id);
            if (prior && !(last?.turn === job.turn && !['updated', 'keyword-miss'].includes(last.status))) outputs[source.outputVarName] = prior.content;
        }
        if (task.useOutputs.some(name => !outputs[name])) {
            log(control, event, 'dependency-missing');
            continue;
        }
        const prepared = prepareRubyTask({ ...snapshot, chat }, task, since, outputs, job.manual);
        if (prepared.status !== 'ready' || !prepared.messages.length || !task.outputKey.trim()) {
            log(control, event, !task.outputKey.trim() ? 'missing-output' : prepared.status === 'ready' ? 'no-new-text' : prepared.status);
            continue;
        }
        control.running = event;
        saveRuby(db, locator, control);
        return { event, task, key: key(task), target: rubyTarget(db, locator, task.outputKey), connection, messages: prepared.messages,
            settings: snapshot.settings, source: JSON.stringify(chat.slice(1)), config: JSON.stringify(state.config) };
    }
    saveRuby(db, locator, control);
    return;
}

async function drain(ctx: Context, id: string, controller: AbortController) {
    const { db, locator, directories } = ctx;
    while (!controller.signal.aborted) {
        const job = withCanonicalTransaction(db, () => claim(ctx, id));
        if (!job) return;
        let content = '';
        let failure = 'failed';
        const timeout = AbortSignal.timeout(120000);
        try {
            const apiKey = readSecret(directories, SECRET_KEYS.OPENAI) || undefined;
            if (job.connection && (apiKey || !job.connection.needsApiKey)) {
                const wire = record(job.settings.feature_settings).wire_log ?? record(job.settings.extension_settings).wire_log;
                const recorder = createWireLogRecorder({ ...normalizeWireLogOptions(wire), storeRoot: path.join(directories.root, 'wire-logs') });
                content = (await streamServerModel({ ...job.connection.connection, messages: job.messages, stream: false,
                    maxTokens: Number(record(job.settings.oai_settings).openai_max_tokens) || 2048,
                    diagnostics: { recorder, mode: 'standard', context: { type: 'ruby', source: 'openai', chatId: path.basename(locator.sourcePath) } },
                    apiKey, signal: AbortSignal.any([controller.signal, timeout]), emit() {} })).trim();
                failure = 'empty';
            }
        } catch { if (timeout.aborted) failure = 'timeout'; }
        if (controller.signal.aborted) return;
        withCanonicalTransaction(db, () => {
            const { control, snapshot, config, allowed, id: currentId } = load(ctx);
            if (id !== currentId || !allowed || !control.enabled || !control.running) return;
            const valid = JSON.stringify(snapshot.chat.slice(1, job.event.end)) === job.source && JSON.stringify(config) === job.config;
            const updated = valid && content && publishRuby(db, locator, { key: job.key, turn: job.event.turn,
                outputKey: job.task.outputKey, entry: rubyOutputEntry(job.task, content), target: job.target });
            log(control, job.event, !content ? failure : updated ? 'updated' : 'stale');
            saveRuby(db, locator, control);
        });
    }
}

function wake(ctx: Context, id: string) {
    if (active.has(id)) return;
    const controller = new AbortController();
    active.set(id, controller);
    void drain(ctx, id, controller).catch(() => console.warn('Ruby analysis interrupted')).finally(() => {
        if (active.get(id) === controller) active.delete(id);
    });
}

export function scheduleRuby(ctx: Context) {
    command(ctx, { action: 'committed' });
}

export function rubyCommand(ctx: Context, input: Record<string, unknown>) {
    if (input.action === 'committed') return null;
    return command(ctx, input);
}

function command(ctx: Context, input: Record<string, unknown>) {
    const { db, locator } = ctx;
    const state = withCanonicalTransaction(db, () => {
        const current = load(ctx);
        const { control, config, tasks, turn, id, key } = current;
        const action = input.action;
        const task = tasks.find(row => row.id === input.taskId);
        if (!config.presets.length || !current.allowed) return action === 'status' ? current : null;
        const initialize = !current.stored || control.start < 0;
        if (initialize) control.start = action === 'committed' ? Math.max(0, turn - 1) : turn;
        if (control.running && !active.has(id)) log(control, control.running, 'interrupted');
        if (action === 'enable' || action === 'pause' || action === 'preset' || action === 'toggle') {
            if (input.presetId !== undefined && !config.presets.some(p => p.id === input.presetId)) return null;
            if (action === 'toggle') {
                if (!task || typeof input.enabled !== 'boolean') return null;
                control.toggles[key(task)] = input.enabled;
                if (!input.enabled) {
                    control.pending = control.pending.filter(job => job.taskId !== task.id);
                    if (control.running?.taskId === task.id) {
                        active.get(id)?.abort();
                        active.delete(id);
                        log(control, control.running, 'paused');
                    }
                }
                saveRuby(db, locator, control);
                return current;
            }
            if (typeof input.presetId === 'string') control.presetId = input.presetId;
            if (action === 'enable' || action === 'pause') {
                control.enabled = action === 'enable';
            }
            active.get(id)?.abort();
            active.delete(id);
            if (control.running) log(control, control.running, 'paused');
            control.pending = [];
            if (action === 'enable' || action === 'preset') control.start = input.recent === true ? Math.max(turn - 20, 0) : turn;
            if (action === 'enable' && input.recent === true) {
                for (const item of config.presets.find(p => p.id === control.presetId)?.tasks ?? []) {
                    if (control.toggles[key(item)] ?? item.enabled) enqueue(current, item);
                }
            }
        } else if (action === 'run' || action === 'retry') {
            if (!control.enabled || !task) return null;
            if (action === 'retry') {
                const last = [...control.history].reverse().find(item => item.presetId === control.presetId && item.taskId === task.id);
                if (!last || !['failed', 'timeout', 'empty', 'interrupted', 'stale'].includes(last.status)) return null;
                if (last.end > current.snapshot.chat.length || control.running?.taskId === task.id || control.pending.some(item => item.taskId === task.id)) return null;
                control.pending.push({ taskId: task.id, end: last.end, turn: last.turn, retryFrom: last.from, manual: true });
            } else enqueue(current, task);
        } else if (action === 'committed') {
            if (!control.enabled) return current;
            enqueue(current);
        } else if (action !== 'status') return null;
        if (action !== 'status' || initialize || current.control.history.at(-1)?.status === 'interrupted') saveRuby(db, locator, control);
        return current;
    });
    if (!state) return null;
    if (state.allowed && state.control.pending.length) wake(ctx, state.id);
    if (input.action === 'committed') return;
    const { config, control, tasks, turn, results, key, connection, book, allowed, global } = load(ctx);
    return { available: !!config.presets.length, enabled: allowed && control.enabled, allowed, global, model: connection?.connection.model ?? '', presetId: control.presetId,
        presets: config.presets.map(({ id, name }) => ({ id, name })), book, results, history: control.history,
        running: !!control.running || !!control.pending.length,
        tasks: tasks.map(task => {
            const previous = [...control.history].reverse().find(item => item.presetId === control.presetId && item.taskId === task.id);
            const status = control.running?.taskId === task.id ? 'running' : control.pending.some(job => job.taskId === task.id) ? 'waiting' : previous?.status ?? 'idle';
            return { id: task.id, name: task.name, enabled: task.enabled, status,
                last: results.find(item => item.key === key(task))?.turn ?? 0, next: rubySchedule(tasks, task, turn + 1).next };
        }) };
}
