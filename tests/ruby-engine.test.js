import { DatabaseSync } from 'node:sqlite';

import { prepareRubyTask, parseRuby, rubyOutputEntry, rubySchedule, rubyTurns } from '../src/ruby-engine.ts';
import { runCanonicalMigrations } from '../src/canonical-sqlite-migrations.ts';
import { getCanonicalCharacter, upsertCanonicalCharacter } from '../src/endpoints/character-store.ts';
import { read as readCardPng, write as writeCardPng } from '../src/character-card-parser.ts';

const card = () => ({
    name: '北境角色',
    description: 'desc',
    data: {
        name: '北境角色',
        extensions: {
            RubyAnalyzer: {
                activePresetId: 'missing-id',
                jailbreak: { items: [
                    { id: 'a', enabled: true, position: 'beforeUser', role: 'system', content: 'before {{taskType}}' },
                    { id: 'b', enabled: true, position: 'tail', role: 'assistant', content: 'tail' },
                    { id: 'c', enabled: false, position: 'beforeUser', role: 'system', content: 'off' },
                ] },
                presets: [{
                    id: 'main', name: '主方案',
                    startupTask: { enabled: true, displayName: '开局', cyclePositions: [1], promptKey: '开局指令', outputKey: '开局结果' },
                    referencePool: [{ entryKey: '设定集', varName: 'extraRef', label: '设定' }],
                    tasks: [{
                        id: 1, displayName: '战报', enabled: true, cyclePositions: '8',
                        promptKey: '写战报', outputKey: '北境战报', keywordScanEnabled: true, keywordScanKeywords: '北境, 远征军',
                        useReferences: ['extraRef'], useOutputs: ['task_2_Output'], customField: 'keep-me',
                    }, {
                        id: 2, name: '后继', enabled: true, cyclePositions: [8], promptKey: '后继指令', outputKey: '后继结果',
                    }],
                }],
            },
        },
    },
    customTopLevel: { keep: true },
});

test('tasks without ids keep separate schedules and output variables', () => {
    const sample = card();
    const preset = sample.data.extensions.RubyAnalyzer.presets[0];
    preset.tasks.forEach(item => delete item.id);
    const [, first, second] = parseRuby(sample).presets[0].tasks;
    expect(first.id).not.toBe(second.id);
    expect(first.outputVarName).not.toBe(second.outputVarName);
});

test('ambiguous instructions and external script tasks are not sent', () => {
    const task = parseRuby(card()).presets[0].tasks[1];
    const state = snapshot();
    state.books[0].entries.push({ key: ['写战报'], content: 'other' });
    expect(prepareRubyTask(state, task, 0, {}, false).status).toBe('ambiguous');
    state.books[0].entries.pop();
    state.books[0].entries[0].content = '/ruby read report';
    expect(prepareRubyTask(state, task, 0, {}, false).status).toBe('unsupported');
});

const snapshot = (overrides = {}) => ({
    version: 'v1',
    character: { name: '北境角色', data: { name: '北境角色', extensions: { world: '角色书' } }, avatar: 'ruby.png' },
    settings: {},
    preset: {},
    chat: [
        { user_name: 'Rin', chat_metadata: {} },
        { name: 'Rin', is_user: true, mes: '去边境' },
        { name: '北境角色', is_user: false, mes: '<content>北境战报：远征军出发。</content><statusblock>hide</statusblock>' },
    ],
    books: [
        { name: '角色书', scope: 'character', entries: [
            { uid: 1, key: ['写战报'], content: '写关于{{recentMessages}}的报告，参考{{extraRef}}，前文{{task_2_Output}}，角色{{CHAR_NAME}}' },
        ] },
        { name: '聊天书', scope: 'chat', entries: [
            { uid: 2, key: ['设定集'], content: '边境设定' },
            { uid: 3, key: ['北境'], content: '北境 lore' },
        ] },
    ],
    ...overrides,
});

test('parseRuby falls back to first preset and normalizes tasks, startup and jailbreak', () => {
    const parsed = parseRuby(card());
    expect(parsed.activePresetId).toBe('main');
    expect(parsed.presets).toHaveLength(1);
    const [startup, report, second] = parsed.presets[0].tasks;
    expect(startup).toMatchObject({ id: 'startup', name: '开局', startup: true, promptKey: '开局指令', outputKey: '开局结果' });
    expect(report).toMatchObject({
        id: '1', name: '战报', enabled: true, outputKey: '北境战报', outputVarName: 'task_1_Output',
        cyclePositions: [8], promptKey: '写战报', keywordScanEnabled: true, keywordScanKeywords: ['北境', '远征军'],
        useReferences: ['extraRef'], useOutputs: ['task_2_Output'],
    });
    expect(report.raw.customField).toBe('keep-me');
    expect(second.outputVarName).toBe('task_2_Output');
    expect(parsed.jailbreak.map(item => item.id)).toEqual(['a', 'b', 'c']);
    expect(parseRuby({ name: 'plain' })).toMatchObject({ activePresetId: '', presets: [] });
});

test('rubySchedule uses the shared cycle across enabled tasks', () => {
    const mk = (id, positions) => ({ id, name: id, enabled: true, outputKey: '', outputVarName: '', raw: {}, cyclePositions: positions });
    const a = mk('a', [2, 4, 6, 8]); const b = mk('b', [4, 8]); const c = mk('c', [1, 3, 8]);
    const tasks = [a, b, c];
    expect(rubySchedule(tasks, c, 3)).toEqual({ due: true, next: 3 });
    expect(rubySchedule(tasks, a, 3)).toEqual({ due: false, next: 4 });
    expect(rubySchedule(tasks, a, 4).due).toBe(true);
    expect(rubySchedule(tasks, b, 4).due).toBe(true);
    expect(rubySchedule(tasks, c, 4)).toEqual({ due: false, next: 8 });
    expect([a, b, c].every(task => rubySchedule(tasks, task, 8).due)).toBe(true);
    expect(rubySchedule(tasks, c, 9)).toEqual({ due: true, next: 9 });
    expect(rubySchedule(tasks, a, 9)).toEqual({ due: false, next: 10 });
    expect(rubySchedule(tasks, { ...a, enabled: false }, 4).due).toBe(false);
});

test('rubyTurns returns stable cleaned assistant text and skips header and user rows', () => {
    const turns = rubyTurns([
        { user_name: 'Rin', chat_metadata: {} },
        { name: 'Rin', is_user: true, mes: 'hello' },
        { name: 'Mira', is_user: false, mes: 'open <!--x-->text' },
        { name: 'Mira', is_user: false, mes: '<maintext>body</maintext><thinking>secret</thinking>' },
        { name: 'Mira', is_user: false, mes: '  spaced  ' },
    ]);
    expect(turns).toEqual([{ text: 'open text' }, { text: 'body' }, { text: 'spaced' }]);
});

test('prepareRubyTask builds ready messages with prompt, references, outputs and jailbreak order', () => {
    const task = parseRuby(card()).presets[0].tasks[1];
    const prepared = prepareRubyTask(snapshot(), task, 0, { task_2_Output: '前文结果' }, false);
    expect(prepared.status).toBe('ready');
    expect(prepared.messages[0]).toEqual({ role: 'system', content: 'before 战报' });
    const main = prepared.messages.find(message => message.content.includes('写关于'));
    expect(main.role).toBe('user');
    expect(main.content).toContain('北境战报：远征军出发。');
    expect(main.content).toContain('边境设定');
    expect(main.content).toContain('前文结果');
    expect(main.content).toContain('北境角色');
    expect(main.content).not.toContain('statusblock');
    expect(prepared.messages.at(-1)).toEqual({ role: 'assistant', content: 'tail' });
});

test('prepareRubyTask honors keyword miss, manual bypass and no-new-text', () => {
    const task = parseRuby(card()).presets[0].tasks[1];
    const miss = snapshot({
        chat: [
            { user_name: 'Rin', chat_metadata: {} },
            { name: 'Rin', is_user: true, mes: '散步' },
            { name: '旁白', is_user: false, mes: '河边散步。' },
        ],
    });
    expect(prepareRubyTask(miss, task, 0, {}, false).status).toBe('keyword-miss');
    expect(prepareRubyTask(miss, task, 0, {}, true).status).toBe('ready');
    expect(prepareRubyTask(snapshot(), task, 1, {}, false).status).toBe('no-new-text');
    expect(prepareRubyTask(snapshot(), task, 1, {}, true).status).toBe('ready');
});

test('prepareRubyTask reports missing-prompt and dependency-missing without inventing content', () => {
    const task = parseRuby(card()).presets[0].tasks[1];
    expect(prepareRubyTask(snapshot({ books: [] }), task, 0, {}, false).status).toBe('missing-prompt');
    expect(prepareRubyTask(snapshot(), { ...task, promptKey: '' }, 0, {}, false).status).toBe('missing-prompt');
    expect(prepareRubyTask(snapshot(), { ...task, useReferences: ['unknownRef'] }, 0, {}, false).status).toBe('dependency-missing');
});

test('rubyOutputEntry maps task flags to a WI entry without uid', () => {
    const task = parseRuby(card()).presets[0].tasks[1];
    const entry = rubyOutputEntry({ ...task, outputConstant: true, outputDisable: false, position: 4, depth: 2, order: 7, extraKeys: 'extra', selective: true, selectiveKeysEnabled: true, selectiveKeys: ['次'], noRecursion: true }, ' 战报内容 ');
    expect(entry).toMatchObject({
        key: ['北境战报', 'extra'], content: '战报内容', constant: true, disable: false,
        position: 4, depth: 2, order: 7, selective: true, selectiveLogic: 0,
        keysecondary: ['次'], excludeRecursion: true, preventRecursion: true,
    });
    expect(entry).not.toHaveProperty('uid');
});

test('card roundtrip through project PNG parser and canonical store preserves RubyAnalyzer and unknown fields', () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
    const original = card();
    const imported = JSON.parse(readCardPng(writeCardPng(png, JSON.stringify(original))));
    expect(imported.data.extensions.RubyAnalyzer).toEqual(original.data.extensions.RubyAnalyzer);
    expect(imported.customTopLevel).toEqual({ keep: true });

    const db = new DatabaseSync(':memory:');
    try {
        runCanonicalMigrations(db);
        upsertCanonicalCharacter(db, { id: 'ruby-card', avatarFilename: 'Ruby.png', fullPayload: imported, shallowPayload: imported });
        const stored = getCanonicalCharacter(db, 'Ruby.png');
        expect(stored.data.extensions.RubyAnalyzer).toEqual(original.data.extensions.RubyAnalyzer);
        expect(parseRuby(stored).presets[0].tasks[1].outputKey).toBe('北境战报');

        const edited = structuredClone(stored);
        edited.description = 'edited description';
        delete edited.canonical_id; delete edited.canonical_card_version; delete edited.avatar;
        upsertCanonicalCharacter(db, { id: 'ruby-card', avatarFilename: 'Ruby.png', fullPayload: edited, shallowPayload: edited });
        const afterEdit = getCanonicalCharacter(db, 'Ruby.png');
        expect(afterEdit.description).toBe('edited description');
        expect(afterEdit.data.extensions.RubyAnalyzer).toEqual(original.data.extensions.RubyAnalyzer);

        const exported = JSON.parse(readCardPng(writeCardPng(png, JSON.stringify(afterEdit))));
        expect(exported.data.extensions.RubyAnalyzer).toEqual(original.data.extensions.RubyAnalyzer);
        expect(exported.customTopLevel).toEqual({ keep: true });
        expect(parseRuby(exported).activePresetId).toBe('main');
    } finally {
        db.close();
    }
});
