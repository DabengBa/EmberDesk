import type { ServerPromptSnapshot } from './server-prompt/snapshot.ts';
import { toSafeString } from './object-utils.ts';

type RubyMessageItem = {
    id: string;
    enabled: boolean;
    position: 'beforeUser' | 'afterUser' | 'tail';
    role: 'system' | 'assistant' | 'user';
    content: string;
};

export type RubyTask = {
    id: string;
    name: string;
    enabled: boolean;
    outputKey: string;
    outputVarName: string;
    raw: Record<string, unknown>;
    cyclePositions: number[];
    promptKey: string;
    keywordScanEnabled: boolean;
    keywordScanKeywords: string[];
    useReferences: string[];
    useOutputs: string[];
    referencePool?: Array<{ entryKey: string; varName: string; label: string }>;
    jailbreak?: RubyMessageItem[];
    startup?: boolean;
    extraKeys?: string;
    outputConstant?: boolean;
    outputDisable?: boolean;
    selective?: boolean;
    selectiveKeysEnabled?: boolean;
    selectiveKeys?: string[];
    noRecursion?: boolean;
    position?: number;
    depth?: number;
    order?: number;
};

type RubyPreset = { id: string; name: string; tasks: RubyTask[] };
type ParsedRuby = { activePresetId: string; presets: RubyPreset[]; jailbreak: RubyMessageItem[] };

type Row = Record<string, unknown>;
const obj = (value: unknown): Row => value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {};
const text = (value: unknown): string => toSafeString(value ?? '');
const int = (value: unknown, fallback: number): number => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.trunc(n) : fallback;
};
const strings = (value: unknown): string[] => {
    if (Array.isArray(value)) return value.map(item => String(item ?? '').trim()).filter(Boolean);
    if (typeof value === 'string') return value.split(',').map(item => item.trim()).filter(Boolean);
    return [];
};
const cyclePositions = (raw: unknown): number[] => {
    const values = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : Number.isFinite(Number(raw)) && raw !== null && raw !== '' ? [raw] : [];
    return [...new Set(values.map(value => Number.parseInt(String(value), 10)).filter(value => Number.isFinite(value) && value > 0))].sort((a, b) => a - b);
};

const cleanText = (value: string): string => value
    .replace(/<\s*statusblock\b[\s\S]*?<\s*\/\s*statusblock\s*>/gi, '')
    .replace(/<\s*options\b[\s\S]*?<\s*\/\s*options\s*>/gi, '')
    .replace(/<\s*other\b[\s\S]*?<\s*\/\s*other\s*>/gi, '')
    .replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, '')
    .replace(/<\s*thinking\b[\s\S]*?<\s*\/\s*thinking\s*>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .trim();

const extractText = (value: unknown): string => {
    const source = text(value);
    for (const tag of ['content', 'maintext', 'text', 'body', 'message']) {
        const match = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i').exec(source);
        if (match) return cleanText(match[1]!);
    }
    return cleanText(source);
};

function messageItems(raw: unknown): RubyMessageItem[] {
    return (Array.isArray(raw) ? raw : []).map((value, index) => {
        const row = obj(value);
        return {
            id: text(row.id) || `custom_${index}`,
            enabled: row.enabled !== false,
            position: row.position === 'afterUser' || row.position === 'tail' ? row.position : 'beforeUser',
            role: row.role === 'assistant' || row.role === 'user' ? row.role : 'system',
            content: text(row.content),
        };
    });
}

function taskFrom(raw: unknown, referencePool: RubyTask['referencePool'], jailbreak: RubyMessageItem[], startup = false, fallback = 1): RubyTask {
    const row = obj(raw);
    const id = startup ? 'startup' : text(row.id) || String(fallback);
    const outputVarName = text(row.outputVarName) || (startup ? 'startupOutput' : `task_${id}_Output`);
    const cycles = cyclePositions(row.cyclePositions ?? row.cyclePosition ?? row.triggerFloor ?? row.triggerFloors);
    return {
        id,
        name: text(row.displayName) || text(row.name) || (startup ? '开局分析' : `任务#${id}`),
        enabled: startup ? !!row.enabled : row.enabled !== false,
        outputKey: text(row.outputKey),
        outputVarName,
        raw: { ...row },
        cyclePositions: startup && cycles.length === 0 ? [1, 2] : cycles,
        promptKey: text(row.promptKey),
        keywordScanEnabled: !!row.keywordScanEnabled,
        keywordScanKeywords: strings(row.keywordScanKeywords),
        useReferences: Array.isArray(row.useReferences) ? row.useReferences.map(String) : [],
        useOutputs: Array.isArray(row.useOutputs) ? row.useOutputs.map(String) : [],
        referencePool,
        jailbreak,
        ...(startup ? { startup: true } : {}),
        extraKeys: text(row.extraKeys),
        outputConstant: !!row.outputConstant,
        outputDisable: !!row.outputDisable,
        selective: !!row.selective,
        selectiveKeysEnabled: !!row.selectiveKeysEnabled,
        selectiveKeys: row.selectiveKeysEnabled && Array.isArray(row.selectiveKeys) ? row.selectiveKeys.map(value => String(value ?? '').trim()).filter(Boolean) : [],
        noRecursion: !!row.noRecursion,
        position: int(row.position, 0),
        depth: int(row.depth, 4),
        order: int(row.order, 100),
    };
}

export function parseRuby(character: object): ParsedRuby {
    const root = obj(character);
    const data = obj(root.data);
    const ruby = obj(obj(data.extensions).RubyAnalyzer);
    const jailbreak = messageItems(obj(ruby.jailbreak).items);
    const presetsRaw = Array.isArray(ruby.presets) ? ruby.presets : [];
    if (presetsRaw.length === 0) return { activePresetId: '', presets: [], jailbreak };

    const requested = text(ruby.activePresetId);
    const selectedIndex = Math.max(0, presetsRaw.findIndex(value => text(obj(value).id) === requested));
    const presets = presetsRaw.map((value, presetIndex) => {
        const preset = obj(value);
        const poolRaw = obj(preset).referencePool;
        const referencePool = (Array.isArray(poolRaw) ? poolRaw : []).map(row => {
            const entry = obj(row);
            return { entryKey: text(entry.entryKey), varName: text(entry.varName), label: text(entry.label) || text(entry.entryKey) || text(entry.varName) };
        }).filter(row => row.entryKey && row.varName);
        const tasks: RubyTask[] = [];
        if (preset.startupTask !== undefined) {
            tasks.push(taskFrom(preset.startupTask, referencePool, jailbreak, true));
        }
        const regular = Array.isArray(preset.tasks) ? preset.tasks : [];
        const reserved = new Set(regular.map(row => text(obj(row).id)));
        let fallback = 1;
        for (const task of regular) {
            while (reserved.has(String(fallback))) fallback++;
            tasks.push(taskFrom(task, referencePool, jailbreak, false, fallback++));
        }
        return { id: text(preset.id) || (presetIndex === 0 ? '' : String(presetIndex)), name: text(preset.name) || text(preset.id), tasks };
    });
    const active = presets[selectedIndex]!;
    return { activePresetId: active.id, presets, jailbreak };
}

export function rubyTurns(chat: readonly object[]): Array<{ text: string }> {
    const turns: Array<{ text: string }> = [];
    for (const value of chat.slice(1)) {
        const row = obj(value);
        if (row.is_user === true || row.is_system) continue;
        const raw = row.mes ?? row.content ?? row.maintext ?? row.text ?? row.body ?? row.message;
        const cleaned = extractText(raw);
        if (cleaned) turns.push({ text: cleaned });
    }
    return turns;
}

export function rubySchedule(tasks: RubyTask[], task: RubyTask, turn: number): { due: boolean; next: number } {
    const cycleLength = tasks.filter(item => item.enabled).reduce((max, item) => Math.max(max, ...item.cyclePositions), 0);
    const positions = task.cyclePositions;
    if (!task.enabled || cycleLength <= 0 || positions.length === 0 || turn <= 0) return { due: false, next: 0 };
    const position = ((turn - 1) % cycleLength) + 1;
    const due = positions.includes(position);
    if (due) return { due: true, next: turn };
    const distance = Math.min(...positions.map(value => (value - position + cycleLength) % cycleLength));
    return { due: false, next: turn + distance };
}

type BookEntry = Record<string, unknown>;
const entryKeys = (entry: BookEntry): string[] => {
    const raw = entry.key ?? entry.keys;
    if (Array.isArray(raw)) return raw.map(String);
    if (typeof raw === 'string') return [raw];
    return [];
};
function resolveEntry(snapshot: ServerPromptSnapshot, key: string, preferChat: boolean) {
    const order = preferChat ? ['chat', 'character'] : ['character', 'chat'];
    for (const scope of order) {
        const matches = snapshot.books.filter(book => book.scope === scope).flatMap(book => book.entries)
            .filter(entry => entry.comment === key || entryKeys(entry).some(raw => raw.split(',').some(part => part.trim() === key.trim())));
        if (matches.length > 1) return null;
        if (matches.length) return text(matches[0]?.content).trim();
    }
    return '';
}

function scanLines(snapshot: ServerPromptSnapshot, since: number): string {
    const charName = text(obj(snapshot.character).name) || text(obj(obj(snapshot.character).data).name) || '角色';
    const lines: string[] = [];
    const rows = snapshot.chat.slice(1);
    let ordinal = 0;
    for (const value of rows) {
        const row = obj(value);
        if (row.is_system) continue;
        if (ordinal < since) {
            ordinal += rubyTurns([{}, value]).length;
            continue;
        }
        const cleaned = extractText(row.mes ?? row.content ?? row.maintext ?? row.text ?? row.body ?? row.message);
        if (cleaned) lines.push(`【${text(row.name) || charName}】${cleaned}`);
    }
    return lines.join('\n\n');
}

export function prepareRubyTask(
    snapshot: ServerPromptSnapshot,
    task: RubyTask,
    since: number,
    outputs: Record<string, string>,
    manual: boolean,
): { status: string; messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> } {
    const body = scanLines(snapshot, since);
    if (body.length > 200_000) return { status: 'too-long', messages: [] };
    if (!body) return { status: manual ? 'ready' : 'no-new-text', messages: [] };
    if (!manual && task.keywordScanEnabled && task.keywordScanKeywords.length > 0) {
        const lower = body.toLowerCase();
        if (!task.keywordScanKeywords.some(keyword => lower.includes(keyword.toLowerCase()))) return { status: 'keyword-miss', messages: [] };
    }
    if (!task.promptKey.trim()) return { status: 'missing-prompt', messages: [] };
    const prompt = resolveEntry(snapshot, task.promptKey, false);
    if (prompt === null) return { status: 'ambiguous', messages: [] };
    if (/^\s*\/(ruby|run|trigger)\b/im.test(prompt)) return { status: 'unsupported', messages: [] };
    if (!prompt) return { status: 'missing-prompt', messages: [] };

    const pool = task.referencePool ?? [];
    const variables: Record<string, string> = { CHAR_NAME: text(obj(snapshot.character).name) || text(obj(obj(snapshot.character).data).name) || '角色', recentMessages: body };
    for (const name of task.useReferences) {
        const reference = pool.find(row => row.varName === name);
        if (!reference) return { status: 'dependency-missing', messages: [] };
        const value = resolveEntry(snapshot, reference.entryKey, true);
        if (!value) return { status: value === null ? 'ambiguous' : 'dependency-missing', messages: [] };
        variables[name] = value;
    }
    for (const name of task.useOutputs) {
        variables[name] = outputs[name] ?? '（未设定）';
    }
    let userPrompt = prompt;
    if (!prompt.includes('{{recentMessages}}')) userPrompt = `【本次正文（增量）】\n${body}\n\n[任务指令]\n${prompt}`;
    for (const [key, value] of Object.entries(variables)) userPrompt = userPrompt.split(`{{${key}}}`).join(value || '（未设定）');

    const items = (task.jailbreak ?? []).filter(item => item.enabled && item.content.trim());
    const messages: Array<{ role: RubyMessageItem['role']; content: string }> = [];
    const push = (position: RubyMessageItem['position']) => {
        for (const item of items.filter(row => row.position === position)) {
            messages.push({ role: item.role, content: item.content.split('{{taskType}}').join(task.name).split('{{TASK_TYPE}}').join(task.name) });
        }
    };
    push('beforeUser');
    messages.push({ role: 'user', content: userPrompt });
    push('afterUser');
    push('tail');
    return { status: 'ready', messages };
}

export function rubyOutputEntry(task: RubyTask, content: string): Record<string, unknown> {
    const extra = strings(task.extraKeys ?? '');
    const keys = [task.outputKey, ...extra].filter(Boolean);
    const selective = !!task.selective;
    return {
        key: keys.length ? keys : [task.outputKey].filter(Boolean),
        content: content.trim(),
        constant: !!task.outputConstant,
        comment: task.outputKey,
        disable: !!task.outputDisable,
        position: task.position ?? 0,
        ...(task.position === 4 ? { depth: task.depth ?? 4 } : {}),
        order: task.order ?? 100,
        selective,
        ...(selective ? { selectiveLogic: 0, keysecondary: task.selectiveKeysEnabled ? (task.selectiveKeys ?? []) : [] } : {}),
        ...(task.noRecursion ? { excludeRecursion: true, preventRecursion: true } : {}),
    };
}
