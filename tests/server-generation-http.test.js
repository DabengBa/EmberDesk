import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { setConfigFilePath } from '../src/util.ts';
import { canonicalSqliteManager } from '../src/canonical-sqlite.ts';
import { runCanonicalMigrations } from '../src/canonical-sqlite-migrations.ts';
import { upsertCanonicalCharacter } from '../src/endpoints/character-store.ts';
import { getCanonicalSettingsDocument, upsertCanonicalSettingsDocument } from '../src/endpoints/settings-store.ts';
import { upsertCanonicalWorldInfoBook } from '../src/endpoints/world-info-store.ts';
import { router as filesRouter } from '../src/endpoints/files.ts';
import { createChatMemoryCore } from '../app/lib/chat/memory/chat-memory-shared.ts';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ed-generation-http-'));
const config = path.join(root, 'config.jsonc');
fs.writeFileSync(config, JSON.stringify({
    backups: {
        chat: {
            enabled: false,
        },
    },
    features: {
        storage: {
            canonicalSqlite: {
                enabled: true,
                reads: true,
                writes: true,
                slices: {
                    chats: {
                        enabled: true,
                        reads: true,
                        writes: true,
                        projection: 'off',
                    },
                },
            },
        },
    },
}));
setConfigFilePath(config);
const { router } = await import('../src/endpoints/chats.ts');
const users = new Map();
const servers = [];
const calls = [];
let url;
const hold = Promise.withResolvers();
const holdRegex = Promise.withResolvers();
const summaryOpened = Promise.withResolvers();
const releaseAnalysis = Promise.withResolvers();
const stopAnalysis = Promise.withResolvers();
const summaryClosed = Promise.withResolvers();
let closingAttempts = 0;
let plainAttempts = 0;

async function listen(server) {
    servers.push(server);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${server.address().port}`;
}

beforeAll(async () => {
    const baseUrl = await listen(http.createServer(async (req, res) => {
        let body = '';
        for await (const chunk of req) body += chunk;
        const completion = JSON.parse(body);
        calls.push(completion);
        if (completion.stream === false && completion.messages[0]?.content.startsWith('Ruby:')) {
            const analysis = completion.messages[0].content;
            if (analysis.includes('stop-expedition')) await stopAnalysis.promise;
            if (analysis.includes('hold-expedition')) await releaseAnalysis.promise;
            if (analysis.includes('break-task') && !analysis.includes('recovered')) {
                res.writeHead(200, { 'content-type': 'application/json' });
                res.end(JSON.stringify({ choices: [{ message: { content: ' ' } }] }));
                return;
            }
            const content = analysis.includes('follow') ? 'Second report' : 'Northern dispatch';
            res.writeHead(200, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ choices: [{ message: { content } }] }));
            return;
        }
        if (completion.stream === false && completion.messages[0]?.content.startsWith('Summarize for Mira and ')) {
            if (completion.messages[1]?.content.includes('Hold summary')) {
                res.once('close', summaryClosed.resolve);
                res.writeHead(200, { 'content-type': 'application/json' }).flushHeaders();
                summaryOpened.resolve();
                return;
            }
            res.writeHead(200, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ choices: [{ message: { content: '  Canonical summary  ' } }] }));
            return;
        }
        const hasStoryInput = text => completion.messages.some(message => {
            try { return message.role === 'user' && JSON.parse(message.content).input?.text === text; } catch { return false; }
        });
        const hasUser = text => completion.messages.some(message => message.role === 'user' && message.content === text);
        const forcedName = completion.tool_choice === 'required' ? completion.tools?.[0]?.function?.name : undefined;
        if (hasUser('Recover plain reply') && ++plainAttempts === 1) {
            res.writeHead(503).end();
            return;
        }
        if (hasUser('Reject plain reply')) {
            res.writeHead(400).end();
            return;
        }
        if (hasUser('Recover empty JSON reply') && completion.model !== 'gpt-4o-mini') {
            res.writeHead(200, { 'content-type': 'application/json' }).end('{"choices":[]}');
            return;
        }
        if (forcedName === 'first' && completion.model !== 'gpt-4o-mini'
            && hasStoryInput('Pipeline fallback input')) {
            res.writeHead(503).end();
            return;
        }
        if (forcedName === 'custom' && hasStoryInput('TEMPORARY_FILE_CONTENT\n\nRegenerate this question')) {
            res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ choices: [{ message: {
                role: 'assistant', content: null, reasoning_content: 'json private reasoning', tool_calls: [{
                    id: 'call-custom', type: 'function', function: { name: 'custom', arguments: '{"content":"from custom"}' },
                    extra_content: { google: { thought_signature: 'json-private-signature' } },
                }],
            } }] }));
            return;
        }
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        if (hasUser('Recover plain reply') && completion.model !== 'gpt-4o-mini') {
            res.end('data: [DONE]\n\n');
            return;
        }
        if (forcedName) {
            const name = forcedName;
            if (completion.model !== 'gpt-4o-mini' && hasStoryInput('Reject pipeline prose')) {
                res.end('data: {"choices":[{"delta":{"content":"Not a tool call"}}]}\n\ndata: [DONE]\n\n');
                return;
            }
            const call = { id: `call-${name}`, type: 'function', function: { name, arguments: JSON.stringify({ content: `from ${name}` }) } };
            if (name === 'first' && hasStoryInput('Pipeline input')) {
                res.write(`data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: 'private ', tool_calls: [{ index: 0, ...call }] } }] })}\n\n`);
                res.end(`data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: 'reasoning', tool_calls: [{ index: 0, extra_content: { google: { thought_signature: 'private-signature' } } }] } }] })}\n\ndata: [DONE]\n\n`);
                return;
            }
            res.end(`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, ...call }] } }] })}\n\ndata: [DONE]\n\n`);
            return;
        }
        if (completion.tool_choice === 'none' && hasStoryInput('Pipeline closing input')) {
            if (++closingAttempts === 1) res.end('data: {"choices":[{"delta":{"content":"Discard closing draft"}}]}\n\n');
            else res.end('data: {"choices":[{"delta":{"content":"Closing answer"}}]}\n\ndata: [DONE]\n\n');
            return;
        }
        if (completion.messages.some(message => message.role === 'user' && message.content === 'Hold this chat')) {
            res.write('data: {"choices":[{"delta":{"content":"Draft"}}]}\n\n');
            await hold.promise;
        }
        if (completion.messages.some(message => message.role === 'user' && message.content === 'Interrupted upstream')) {
            res.end('data: {"choices":[{"delta":{"content":"Do not save"}}]}\n\n');
            return;
        }
        if (completion.messages.at(-1)?.content === 'Use captured regex') await holdRegex.promise;
        if (['prompt for User', 'Use captured regex'].includes(completion.messages.at(-1)?.content)) {
            res.end('data: {"choices":[{"delta":{"content":"RAW REPLY"}}]}\n\ndata: [DONE]\n\n');
            return;
        }
        res.end('data: {"choices":[{"delta":{"content":"Hello"}}]}\n\ndata: [DONE]\n\n');
    }));
    for (const handle of ['alice', 'bob']) {
        const home = path.join(root, handle);
        const directories = { root: home, ...Object.fromEntries(['storage', 'chats', 'groupChats', 'backups', 'characters'].map(name => [name, path.join(home, name)])) };
        directories.files = path.join(home, 'user', 'files');
        for (const directory of Object.values(directories)) fs.mkdirSync(directory, { recursive: true });


        users.set(handle, { directories, profile: { handle } });
        const db = canonicalSqliteManager.open({ handle, directories, featureFlags: { enabled: true } });
        runCanonicalMigrations(db);
        const card = { name: 'Mira', description: 'A navigator' };
        upsertCanonicalCharacter(db, { id: 'mira', avatarFilename: 'mira.png', fullPayload: card, shallowPayload: card });
        upsertCanonicalWorldInfoBook(db, { name: 'Lore', payload: { entries: {
            1: { uid: 1, key: ['never matches'], content: 'Canonical entry marker', order: 100 },
            2: { uid: 2, key: ['scan-only-keyword'], content: 'Scan-only lore marker', order: 90 },
        } } });
        upsertCanonicalSettingsDocument(db, { userId: handle, expectedRevision: 0, payload: {
            world_info_settings: { world_info: ['Lore'] },
            oai_settings: { custom_url: `${baseUrl}/v1`, openai_model: 'gpt-4o' },
            extension_settings: { regex: [
                { findRegex: '^RAW SEND$', replaceString: 'saved for {{user}}', placement: [1], minDepth: 5 },
                { findRegex: '^saved for ', replaceString: 'prompt for ', placement: [1], promptOnly: true },
                { findRegex: '^saved for ', replaceString: 'display for ', placement: [1], markdownOnly: true },
                { findRegex: '^RAW REPLY$', replaceString: 'reply to {{user}}', placement: [2] },
                { findRegex: '^reply to ', replaceString: 'model reply to ', placement: [2], promptOnly: true },
                { findRegex: '^reply to ', replaceString: 'display reply to ', placement: [2], markdownOnly: true },
            ] },
        } });
    }
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => { req.user = users.get(req.get('x-test-user')); next(); });
    app.use('/api/chats', router);
    app.use('/api/files', filesRouter);
    url = `${await listen(http.createServer(app))}/api/chats`;
});

afterAll(async () => {
    await Promise.all(servers.map(server => new Promise(resolve => server.close(resolve))));
    canonicalSqliteManager.dispose();
    fs.rmSync(root, { recursive: true, force: true });
});

function call(route, body, user = 'alice') {
    return fetch(`${url}${route}`, {
        method: body ? 'POST' : 'GET', headers: { 'x-test-user': user, 'content-type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });
}

test('chat memory resolves the authenticated persisted turn and settings, and aborts its nonstreaming model request', async () => {
    const db = canonicalSqliteManager.open({ handle: 'alice', directories: users.get('alice').directories, featureFlags: { enabled: true } });
    const settings = getCanonicalSettingsDocument(db, { userId: 'alice' });
    const setModel = (fallback, overrides = {}) => {
        const current = getCanonicalSettingsDocument(db, { userId: 'alice' });
        upsertCanonicalSettingsDocument(db, { userId: 'alice', expectedRevision: current.revision, payload: {
            ...settings.payload, oai_settings: { ...settings.payload.oai_settings, fallback_provider_model: fallback,
                chat_memory_keep_turns: 5, chat_memory_prompt: 'Global prompt', chat_memory_max_tokens: 400, stream_openai: true, ...overrides },
        } });
    };
    const core = createChatMemoryCore(value => value, Symbol.for('ignore'));
    async function seed(file_name, source, userName = 'unused') {
        const target = { avatar_url: 'mira.png', file_name };
        const rows = [
            { user_name: userName, chat_metadata: { chat_memory: { keepTurns: 1, prompt: 'Summarize for {{char}} and {{user}}', maxTokens: 123 } } },
            { name: 'User', is_user: true, mes: source, extra: { id: 'turn' } },
            { name: 'Mira', mes: 'Navigation reply', extra: { id: 'reply' } },
            { is_system: true, mes: 'System noise', extra: { id: 'noise' } },
            { is_user: true, mes: 'Unrelated newest input', extra: { id: 'new' } },
            { mes: 'Unrelated newest reply', extra: { id: 'new-reply' } },
        ];
        expect((await call('/save', { ...target, create: true, operationId: `seed-${file_name}`, chat: rows })).status).toBe(200);
        const turn = core.partitionChatTurns(rows.slice(1)).turns[0];
        return { target, rows, command: { ...target, turnKey: turn.key, messageIds: turn.messageIds, contentHash: core.computeTurnHash(rows.slice(1), turn), locale: 'en' } };
    }
    const route = '/memory/summarize';
    try {
        setModel('  gpt-4o-mini ');
        const { target, rows, command } = await seed('summary-authority', 'Ask {{char}} as {{user}}');
        const start = calls.length;
        expect((await call(route, command, 'unknown')).status).toBe(401);
        expect((await call(route, command, 'bob')).status).toBe(404);
        expect((await call(route, { ...command, model: 'override', messages: [], custom_url: 'http://example.test/v1' })).status).toBe(400);
        expect((await call(route, { ...command, contentHash: 'deadbeef' })).status).toBe(409);
        expect(calls).toHaveLength(start);
        const result = await call(route, command);
        expect(result.status).toBe(200);
        expect(await result.json()).toEqual({ text: 'Canonical summary' });
        expect(calls[start]).toMatchObject({ model: 'gpt-4o-mini', stream: false, max_tokens: 123, messages: [
            { role: 'system', content: 'Summarize for Mira and User' },
            { role: 'user', content: 'User: Ask Mira as User\n\nMira: Navigation reply' },
        ] });
        expect(calls[start]).not.toHaveProperty('tools');
        expect(calls[start]).not.toHaveProperty('tool_choice');
        expect(await (await call('/get', target)).json()).toEqual(rows);

        setModel('');
        expect((await call(route, command)).status).toBe(200);
        expect(calls[start + 1].model).toBe('gpt-4o');

        const named = await seed('summary-named-user', 'Ask {{char}} as {{user}}', 'Avery');
        expect((await call(route, named.command)).status).toBe(200);
        expect(calls.at(-1).messages).toEqual([
            { role: 'system', content: 'Summarize for Mira and Avery' },
            { role: 'user', content: 'User: Ask Mira as Avery\n\nMira: Navigation reply' },
        ]);

        setModel('disabled-model', { chat_completion_source: 'custom', custom_url: '', reverse_proxy: settings.payload.oai_settings.custom_url,
            openai_model: 'gpt-4-turbo', custom_model: 'gpt-4o', fallback_provider_enabled: false });
        const beforeLegacy = calls.length;
        expect((await call(route, command)).status).toBe(200);
        expect(calls).toHaveLength(beforeLegacy + 1);
        expect(calls.at(-1).model).toBe('gpt-4o');
        setModel('');

        const held = await seed('summary-cancel', 'Hold summary');
        const abort = new AbortController();
        const request = fetch(`${url}${route}`, { method: 'POST', headers: { 'x-test-user': 'alice', 'content-type': 'application/json' },
            body: JSON.stringify(held.command), signal: abort.signal });
        try {
            await summaryOpened.promise;
        } finally { abort.abort(); }
        await expect(request).rejects.toMatchObject({ name: 'AbortError' });
        await summaryClosed.promise;
        expect(await (await call('/get', held.target)).json()).toEqual(held.rows);
    } finally {
        const current = getCanonicalSettingsDocument(db, { userId: 'alice' });
        upsertCanonicalSettingsDocument(db, { userId: 'alice', expectedRevision: current.revision, payload: settings.payload });
    }
});

test('temporary exit cancels before create or after an SSE disconnect, scoped to the authenticated user', async () => {
    const command = { temporary: true, action: 'send', text: 'Hold this chat', history: [] };
    const cancel = (requestId, user) => call('/generation/cancel', { temporary: true, requestId }, user);
    expect((await cancel('cancel-before-create')).status).toBe(204);
    const offset = calls.length;
    const early = await call('/generation/create', { ...command, requestId: 'cancel-before-create' });
    expect(early.status).toBe(202);
    expect(await early.json()).toMatchObject({ status: 'cancelled', temporary: true });
    expect(calls).toHaveLength(offset);

    const requestId = 'cancel-after-disconnect';
    const created = await call('/generation/create', { ...command, requestId });
    expect(created.status).toBe(202);
    const { id } = await created.json();
    try {
        const events = await call(`/generation/${id}/events`);
        await events.body.cancel();
        expect((await cancel(requestId, 'bob')).status).toBe(204);
        expect(await (await call(`/generation/${id}`)).json()).toMatchObject({ status: 'running' });
        expect((await cancel(requestId)).status).toBe(204);
        expect(await (await call(`/generation/${id}/events`)).text()).toContain('"status":"cancelled"');
        expect(await (await call('/generation/create', { ...command, requestId })).json()).toMatchObject({ id, status: 'cancelled' });
    } finally {
        await call(`/generation/${id}/cancel`, {});
    }
});

test('temporary regenerate and continue execute the custom pipeline without persisting the chat', async () => {
    const { directories } = users.get('alice');
    const db = canonicalSqliteManager.open({ handle: 'alice', directories, featureFlags: { enabled: true } });
    const counts = () => ['chat_sessions', 'chat_messages', 'chat_generation_runs'].map(table => db.prepare(`SELECT count(*) AS count FROM ${table}`).get().count);
    const before = counts();
    const saved = getCanonicalSettingsDocument(db, { userId: 'alice' });
    const setSettings = payload => upsertCanonicalSettingsDocument(db, { userId: 'alice', expectedRevision: getCanonicalSettingsDocument(db, { userId: 'alice' }).revision, payload });
    setSettings({ ...saved.payload, oai_settings: { ...saved.payload.oai_settings, reply_pipeline: { enabled: true, steps: [{ tool: 'custom' }, { tool: 'last' }] } },
        feature_settings: { tool_bindings: [{ name: 'custom', enabled: true, actionBody: 'return "browser:" + args.content;' }] } });
    let id;
    try {
        const upload = await call('/../files/upload', { name: 'temporary-history.txt', data: Buffer.from('TEMPORARY_FILE_CONTENT').toString('base64') });
        expect(upload.status).toBe(200);
        const { path: url } = await upload.json();
        const command = { temporary: true, action: 'regenerate', history: [
            { is_user: true, mes: 'Previous question' }, { is_user: false, mes: 'Previous answer', extra: { api: 'manual' } },
            { is_user: true, mes: 'Regenerate this question', extra: { files: [{ name: 'temporary-history.txt', url }] } },
            { is_user: false, is_system: true, mes: 'Retain narration', extra: { type: 'narrator' } },
            { is_user: false, mes: 'REMOVE_OLD_DRAFT' }, { is_user: false, mes: 'REMOVE_OLD_REPLY' },
        ] };
        const preview = await (await call('/generation/preview', command)).json();
        expect(preview.previewPipeline).toMatchObject({ round: 0, total: 2, step: { tool: 'custom' } });
        const second = await (await call('/generation/preview', { ...command, round: 1 })).json();
        expect(second.previewPipeline.step.tool).toBe('last');
        const offset = calls.length;
        const created = await call('/generation/create', { ...command, requestId: 'temp-regenerate' });
        expect(created.status).toBe(202);
        ({ id } = await created.json());
        let pending;
        for (let attempt = 0; attempt < 100 && !pending; attempt++) {
            pending = (await (await call(`/generation/${id}`)).json()).step;
            if (!pending) await new Promise(resolve => setTimeout(resolve, 10));
        }
        expect(pending).toMatchObject({ name: 'custom', args: { content: 'from custom' } });
        expect(calls[offset]).toMatchObject({ messages: preview.messages, tool_choice: preview.toolChoice });
        const wire = JSON.stringify(preview.messages);
        for (const text of ['Previous answer', 'Regenerate this question', 'Retain narration', 'TEMPORARY_FILE_CONTENT', 'current-input']) expect(wire).toContain(text);
        expect(wire).not.toContain('REMOVE_OLD_');
        const step = { stepId: pending.id, result: 'BROWSER RESULT' };
        expect((await call(`/generation/${id}/step`, step, 'bob')).status).toBe(404);
        expect((await call(`/generation/${id}/step`, step)).status).toBe(204);
        expect((await call(`/generation/${id}/step`, step)).status).toBe(409);
        expect(await (await call(`/generation/${id}/events`)).text()).toMatch(/"status":"completed"[^\n]+from last/);
        expect(calls[offset + 1].tool_choice).toEqual(second.toolChoice);
        const replay = calls[offset + 1].messages;
        expect(replay.slice(0, -2)).toEqual(second.messages);
        expect(replay.at(-2)).toMatchObject({ reasoning_content: 'json private reasoning',
            tool_calls: [{ extra_content: { google: { thought_signature: 'json-private-signature' } } }] });
        expect(JSON.parse(replay.at(-1).content)).toEqual({ result: 'BROWSER RESULT', application: second.previewPipeline.control });

        const continued = await call('/generation/create', { ...command, action: 'continue', requestId: 'temp-continue' });
        expect(continued.status).toBe(202);
        ({ id } = await continued.json());
        for (let attempt = 0; attempt < 100; attempt++) {
            pending = (await (await call(`/generation/${id}`)).json()).step;
            if (pending) break;
            await new Promise(resolve => setTimeout(resolve, 10));
        }
        expect(pending?.name).toBe('custom');
        expect((await call(`/generation/${id}/step`, { stepId: pending.id, result: 'BROWSER RESULT' })).status).toBe(204);
        expect(await (await call(`/generation/${id}/events`)).text()).toContain('"mes":"REMOVE_OLD_REPLY&lt;custom&gt;');
        expect(calls.slice(offset + 2).map(wire => [wire.tool_choice, wire.tools[0].function.name])).toEqual([['required', 'custom'], ['required', 'last']]);
        expect(counts()).toEqual(before);
    } finally {
        if (id) await call(`/generation/${id}/cancel`, {});
        setSettings(saved.payload);
    }
});

test('temporary regenerate accepts an unanswered turn, but continue still needs an assistant', async () => {
    const command = { temporary: true, history: [{ is_user: true, mes: 'Unanswered turn' }] };
    expect((await call('/generation/create', { ...command, action: 'continue', requestId: 'temp-no-assistant' })).status).toBe(409);
    const created = await call('/generation/create', { ...command, action: 'regenerate', requestId: 'temp-unanswered' });
    expect(created.status).toBe(202);
    const { id } = await created.json();
    expect(await (await call(`/generation/${id}/events`)).text()).toContain('"status":"completed"');
});

test('plain generation retries 503 and empty output, but not a bad request', async () => {
    const { directories } = users.get('alice');
    const db = canonicalSqliteManager.open({ handle: 'alice', directories, featureFlags: { enabled: true } });
    const initial = getCanonicalSettingsDocument(db, { userId: 'alice' }).payload;
    const set = payload => upsertCanonicalSettingsDocument(db, { userId: 'alice', expectedRevision: getCanonicalSettingsDocument(db, { userId: 'alice' }).revision, payload });
    set({ ...initial, oai_settings: { ...initial.oai_settings, fallback_provider_model: 'gpt-4o-mini' } });
    try {
        for (const [text, status, models] of [
            ['Recover plain reply', 'completed', ['gpt-4o', 'gpt-4o', 'gpt-4o-mini']],
            ['Recover empty JSON reply', 'completed', ['gpt-4o', 'gpt-4o', 'gpt-4o-mini']],
            ['Reject plain reply', 'failed', ['gpt-4o']],
        ]) {
            const offset = calls.length;
            const created = await call('/generation/create', { action: 'send', temporary: true, history: [], text, requestId: `recovery-${offset}` });
            expect(created.status).toBe(202);
            const { id } = await created.json();
            expect(await (await call(`/generation/${id}/events`)).text()).toContain(`"status":"${status}"`);
            expect(calls.slice(offset).map(wire => wire.model)).toEqual(models);
            for (const wire of calls.slice(offset)) expect(wire).not.toHaveProperty('tool_choice');
        }
    } finally { set(initial); }
});

test('runs a temporary assistant prompt over SSE without saving a chat or exposing the run to another user', async () => {
    const user = users.get('alice');
    const db = canonicalSqliteManager.open({ handle: 'alice', directories: user.directories, featureFlags: { enabled: true } });
    const counts = () => ['chat_sessions', 'chat_generation_runs'].map(table => Number(db.prepare(`SELECT count(*) AS count FROM ${table}`).get().count));
    const before = counts();
    const command = { temporary: true, action: 'send', text: 'Temporary follow-up', history: [
        { is_user: true, name: 'User', mes: 'Earlier question' },
        { is_user: false, name: 'Assistant', mes: 'Earlier answer' },
    ] };
    const preview = await call('/generation/preview', command);
    expect(preview.status).toBe(200);
    const { messages } = await preview.json();
    const created = await call('/generation/create', { ...command, requestId: 'temp-send' });
    expect(created.status).toBe(202);
    const { id } = await created.json();
    expect((await call(`/generation/${id}/events`, undefined, 'bob')).status).toBe(404);
    const events = await call(`/generation/${id}/events`);
    expect(events.headers.get('content-type')).toContain('text/event-stream');
    expect(await events.text()).toMatch(/"status":"completed"[^\n]+"assistant":\{[^\n]+"mes":"Hello"/);
    expect(calls.at(-1).messages).toEqual(messages);
    expect(messages.some(message => message.role === 'assistant' && message.content.includes('Earlier answer'))).toBe(true);
    expect(counts()).toEqual(before);
    calls.pop();
});

test('real chat router assembles preview and send equally, commits, replays and isolates users', async () => {
    const offset = calls.length;
    const target = { avatar_url: 'mira.png', file_name: 'first' };
    const command = { ...target, action: 'send', text: 'Orion' };
    const preview = await call('/generation/preview', command);
    expect(preview.status).toBe(200);
    const { messages } = await preview.json();
    expect(messages.some(message => String(message.content).includes('A navigator'))).toBe(true);
    const created = await call('/generation/create', { ...command, requestId: 'first-send' });
    expect(created.status).toBe(202);
    const { id } = await created.json();
    const events = await call(`/generation/${id}/events`);
    expect(events.headers.get('content-type')).toContain('text/event-stream');
    expect(await events.text()).toMatch(/event: snapshot[\s\S]*"status":"completed"/);
    expect(calls).toHaveLength(offset + 1);
    expect(calls[offset].messages).toEqual(messages);
    expect((await (await call('/get', target)).json()).slice(1).map(row => row.mes)).toEqual(['Orion', 'Hello']);
    expect((await (await call('/generation/find', target)).json()).id).toBe(id);
    expect((await (await call('/generation/create', { ...command, requestId: 'first-send' })).json()).id).toBe(id);
    expect((await call(`/generation/${id}`, null, 'bob')).status).toBe(404);
    expect((await call(`/generation/${id}`, null, 'unknown')).status).toBe(401);
});

test('discovery returns the current canonical version even after a terminal run and subsequent edit', async () => {
    const target = { avatar_url: 'mira.png', file_name: 'find-version' };
    const created = await (await call('/generation/create', { ...target, action: 'send', text: 'Find my version', requestId: 'find-version' })).json();
    await (await call(`/generation/${created.id}/events`)).text();
    const terminal = await (await call(`/generation/${created.id}`)).json();
    const read = await call('/get', target);
    const payload = await read.json();
    const edited = await call('/save', { ...target, version: read.headers.get('X-Chat-Version'), operationId: 'after-terminal', chat: [...payload, { mes: 'Edit' }] });
    expect(edited.status).toBe(200);
    const { version: chatVersion } = await edited.json();
    expect(chatVersion).not.toBe(terminal.version);
    expect(await (await call('/generation/find', target)).json()).toEqual({ ...terminal, chatVersion });
});

test('new drafts and legacy unused headers use the same default display name', async () => {
    const messages = [];
    for (const type of ['draft', 'legacy']) {
        const target = { avatar_url: 'mira.png', file_name: `user-name-${type}` };
        let version;
        if (type === 'legacy') {
            const saved = await call('/save', { ...target, create: true, operationId: 'name-header', chat: [{ user_name: 'unused' }] });
            expect(saved.status).toBe(200);
            ({ version } = await saved.json());
        }
        const created = await call('/generation/create', { ...target, version, action: 'send', text: 'A plain send', requestId: 'default-name' });
        expect(created.status).toBe(202);
        await (await call(`/generation/${(await created.json()).id}/events`)).text();
        messages.push((await (await call('/get', target)).json()).at(1).name);
    }
    expect(messages).toEqual(['User', 'User']);
});

test('AI_OUTPUT final write uses the same captured settings even after the user changes regex scripts', async () => {
    const handle = 'bob';
    const db = canonicalSqliteManager.open({ handle, directories: users.get(handle).directories, featureFlags: { enabled: true } });
    const original = getCanonicalSettingsDocument(db, { userId: handle });
    const target = { avatar_url: 'mira.png', file_name: 'snapshot-regex' };
    const created = await call('/generation/create', { ...target, action: 'send', text: 'Use captured regex', requestId: 'snapshot-regex' }, handle);
    let updated;
    try {
        expect(created.status).toBe(202);
        const { id } = await created.json();
        updated = upsertCanonicalSettingsDocument(db, { userId: handle, expectedRevision: original.revision, payload: {
            ...original.payload, extension_settings: { regex: [{ findRegex: '^RAW REPLY$', replaceString: 'New rule', placement: [2] }] },
        } });
        expect(updated.ok).toBe(true);
        holdRegex.resolve();
        await (await call(`/generation/${id}/events`, null, handle)).text();
        expect((await (await call('/get', target, handle)).json()).at(-1).mes).toBe('reply to User');
    } finally {
        holdRegex.resolve();
        if (updated?.ok) upsertCanonicalSettingsDocument(db, { userId: handle, expectedRevision: updated.revision, payload: original.payload });
    }
});

test.each(['draft', 'legacy'])('server send applies each regex only in its own phase and uses User for %s names', async type => {
    const target = { avatar_url: 'mira.png', file_name: `write-regex-${type}` };
    let version;
    if (type === 'legacy') {
        const saved = await call('/save', { ...target, create: true, operationId: 'legacy-header', chat: [{ user_name: 'unused', chat_metadata: {} }] });
        expect(saved.status).toBe(200);
        ({ version } = await saved.json());
    }
    const command = { ...target, action: 'send', text: 'RAW SEND' };
    const { messages } = await (await call('/generation/preview', command)).json();
    expect(messages.at(-1)).toEqual({ role: 'user', content: 'prompt for User' });
    const start = calls.length;
    const result = await call('/generation/create', { ...command, version, requestId: `regex-${type}` });
    expect(result.status).toBe(202);
    const { id } = await result.json();
    expect(await (await call(`/generation/${id}/events`)).text()).toContain('"status":"completed"');
    expect(calls[start].messages).toEqual(messages);
    const [header, user, assistant] = await (await call('/get', target)).json();
    expect(header.user_name).toBe(type === 'draft' ? 'User' : 'unused');
    expect(user).toMatchObject({ name: 'User', mes: 'saved for User' });
    expect(assistant.mes).toBe('reply to User');
    const history = await (await call('/generation/preview', { ...target, action: 'send' })).json();
    expect(history.messages.at(-1)).toMatchObject({ role: 'assistant', content: 'model reply to User' });
});

test('preview removes plot options only when the prompt rule targets the AI reply', async () => {
    const userId = 'alice';
    const db = canonicalSqliteManager.open({ handle: userId, directories: users.get(userId).directories, featureFlags: { enabled: true } });
    const { payload } = getCanonicalSettingsDocument(db, { userId });
    const set = next => upsertCanonicalSettingsDocument(db, { userId, expectedRevision: getCanonicalSettingsDocument(db, { userId }).revision, payload: next });
    const target = { avatar_url: 'mira.png', file_name: 'preview-regex-source' };
    const original = 'The ship sails.\n<plot-options>\n1. Explore\n</plot-options>';
    const saved = await call('/save', { ...target, create: true, operationId: 'seed-regex-source', chat: [
        { user_name: 'User' },
        { is_user: true, name: 'User', mes: 'Set sail' },
        { is_user: false, name: 'Mira', mes: original },
    ] });
    expect(saved.status).toBe(200);
    const before = await (await call('/get', target)).json();
    const start = calls.length;
    try {
        for (const [source, expected] of [[1, original], [2, 'The ship sails.']]) {
            set({ ...payload, extension_settings: { regex: [{
                findRegex: '/\\s*<plot-options>\\s*([\\s\\S]*?)\\s*<\\/plot-options>/gmi',
                replaceString: '', placement: [source], promptOnly: true, markdownOnly: false,
            }] } });
            const response = await call('/generation/preview', { ...target, action: 'send' });
            expect(response.status).toBe(200);
            expect((await response.json()).messages.at(-1)).toMatchObject({ role: 'assistant', content: expected });
        }
        expect(calls).toHaveLength(start);
        expect(await (await call('/get', target)).json()).toEqual(before);
    } finally { set(payload); }
});

test('regenerate preview and upstream see the same prefix that a successful reply retains', async () => {
    const target = { avatar_url: 'mira.png', file_name: 'regenerate-turn' };
    const retained = [
        { user_name: 'User' },
        { is_user: true, name: 'User', mes: 'Last input' },
        { is_user: false, name: 'Mira', mes: 'Manual boundary', extra: { api: 'manual' } },
    ];
    const saved = await call('/save', { ...target, create: true, operationId: 'seed-turn', chat: [
        ...retained,
        { is_user: false, name: 'Mira', mes: 'Old generated answer' },
        { is_system: true, is_user: false, mes: 'Old tool response', extra: { tool_invocations: [] } },
    ] });
    expect(saved.status).toBe(200);
    const { version } = await saved.json();
    const command = { ...target, action: 'regenerate' };
    const preview = await call('/generation/preview', command);
    expect(preview.status).toBe(200);
    const { messages } = await preview.json();
    expect(messages.slice(-2)).toEqual([{ role: 'user', content: 'Last input' }, { role: 'assistant', content: 'Manual boundary' }]);
    const start = calls.length;
    const created = await call('/generation/create', { ...command, version, requestId: 'regenerate-turn' });
    expect(created.status).toBe(202);
    const { id } = await created.json();
    expect(await (await call(`/generation/${id}/events`)).text()).toContain('"status":"completed"');
    expect(calls[start].messages).toEqual(messages);
    const payload = await (await call('/get', target)).json();
    expect(payload.slice(0, -1)).toEqual(retained);
    expect(payload.at(-1)).toMatchObject({ is_user: false, name: 'Mira', mes: 'Hello' });
});

test('Ruby runs after commit once without a subscriber, shares outputs, and injects only matching entries', async () => {
    const handle = 'alice';
    const db = canonicalSqliteManager.open({ handle, directories: users.get(handle).directories, featureFlags: { enabled: true } });
    const target = { avatar_url: 'ruby.png', file_name: 'north' };
    const card = { name: 'Ruby', data: { extensions: { world: 'Orders', RubyAnalyzer: { presets: [{ id: 'p', tasks: [
        { id: 'a', cyclePositions: [1], keywordScanEnabled: true, keywordScanKeywords: ['expedition'], promptKey: 'order', outputKey: 'front', outputVarName: 'news' },
        { id: 'b', cyclePositions: [1], keywordScanEnabled: true, keywordScanKeywords: ['expedition'], promptKey: 'follow', outputKey: 'secret', useOutputs: ['news'] },
    ] }] } } } };
    upsertCanonicalCharacter(db, { id: 'ruby', avatarFilename: target.avatar_url, fullPayload: card, shallowPayload: card });
    upsertCanonicalWorldInfoBook(db, { name: 'Orders', payload: { entries: {
        1: { uid: 1, key: ['order'], disable: true, content: 'Ruby: {{recentMessages}}' },
        2: { uid: 2, key: ['follow'], disable: true, content: 'Ruby: follow {{news}} {{recentMessages}}' },
    } } });
    const saved = await call('/save', { ...target, create: true, operationId: 'seed-ruby-north', chat: [{ chat_metadata: {} }] });
    let { version } = await saved.json();
    const control = async (action, extra = {}) => {
        const response = await call('/ruby', { ...target, action, ...extra });
        expect(response.status).toBe(200);
        return response.json();
    };
    const send = async text => {
        const command = { ...target, action: 'send', text, requestId: `ruby-${text}`, version };
        const created = await call('/generation/create', command);
        expect(created.status).toBe(202);
        const { id } = await created.json();
        expect((await (await call('/generation/create', command)).json()).id).toBe(id);
        for (let i = 0; i < 100; i++) {
            const run = await (await call(`/generation/${id}`)).json();
            if (run.status === 'completed') { version = run.version; return; }
            await new Promise(resolve => setTimeout(resolve, 10));
        }
        throw new Error('generation did not complete');
    };
    const gate = async (avatar_url, enabled) => {
        const response = await call('/ruby/preferences', { avatar_url, enabled });
        expect(response.status).toBe(200);
        return response.json();
    };
    expect(await gate(target.avatar_url)).toMatchObject({ global: false, enabled: false });
    expect(await control('status')).toMatchObject({ available: true, enabled: false });
    expect((await call('/ruby', { ...target, action: 'enable' })).status).toBe(400);
    await gate(undefined, true);
    expect(await control('status')).toMatchObject({ enabled: false });
    await gate(target.avatar_url, true);
    expect(await control('status')).toMatchObject({ enabled: true });
    expect((await call('/ruby', { ...target, action: 'enable' }, 'bob')).status).toBe(404);
    expect(await control('enable')).toMatchObject({ enabled: true });
    const start = calls.length;
    await send('expedition');
    for (let i = 0; i < 100 && (await control('status')).running; i++) await new Promise(resolve => setTimeout(resolve, 10));
    expect((await control('status')).results.map(item => item.content)).toEqual(['Northern dispatch', 'Second report']);
    expect(calls.slice(start)).toHaveLength(3);
    expect(calls.at(-1).messages[0].content).toContain('follow Northern dispatch');
    await send('front');
    const prompt = JSON.stringify(calls.at(-1).messages);
    expect(prompt.match(/Northern dispatch/g)).toHaveLength(1);
    expect(prompt).not.toContain('Second report');
    expect((await control('status')).tasks[0]).toMatchObject({ last: 1, status: 'keyword-miss' });
    expect(calls.slice(start)).toHaveLength(4);
    await control('run', { taskId: 'b' });
    for (let i = 0; i < 100 && (await control('status')).running; i++) await new Promise(resolve => setTimeout(resolve, 10));
    expect((await control('status')).results[1].turn).toBe(2);
    expect((await call('/ruby', { ...target, action: 'retry', taskId: 'b' })).status).toBe(400);
    await send('break-task-expedition');
    const idle = async () => {
        for (let i = 0; i < 100; i++) {
            const view = await control('status');
            if (!view.running) return view;
            await new Promise(resolve => setTimeout(resolve, 10));
        }
        throw new Error('Ruby queue still running');
    };
    expect((await idle()).tasks).toMatchObject([{ last: 1, status: 'empty' }, { last: 2, status: 'dependency-missing' }]);
    expect(calls.slice(start)).toHaveLength(7);
    await control('toggle', { taskId: 'a', enabled: false });
    await control('toggle', { taskId: 'b', enabled: false });
    await send('recovered');
    await control('retry', { taskId: 'a' });
    expect((await idle()).history.at(-1)).toMatchObject({ turn: 3, from: 2, status: 'empty' });
    expect(JSON.stringify(calls.at(-1))).not.toContain('recovered');
    await control('toggle', { taskId: 'a', enabled: true });
    await control('toggle', { taskId: 'b', enabled: true });
    await send('next-expedition');
    expect((await idle()).tasks[0].last).toBe(5);
    await send('hold-expedition');
    try {
        const toggled = await control('toggle', { taskId: 'b', enabled: false });
        expect(toggled.tasks[0].status).toBe('running');
    } finally { releaseAnalysis.resolve(); }
    expect((await idle()).tasks[0].last).toBe(6);
    const older = { ...target, file_name: 'older' };
    const existing = await call('/save', { ...older, create: true, operationId: 'seed-ruby-older', chat: [
        { chat_metadata: {} }, { is_user: false, mes: 'expedition' }, { is_user: false, mes: 'past' },
    ] });
    expect(existing.status).toBe(200);
    expect(await (await call('/ruby', { ...older, action: 'status' })).json()).toMatchObject({ enabled: true });
    const analysis = await (await call('/ruby', { ...older, action: 'status' })).json();
    expect(analysis.tasks[0].next).toBe(3);
    const oldRun = await (await call('/generation/create', { ...older, action: 'send', text: 'quiet', requestId: 'older-quiet', version: (await existing.json()).version })).json();
    for (let i = 0; i < 100; i++) {
        if ((await (await call(`/generation/${oldRun.id}`)).json()).status === 'completed') break;
        await new Promise(resolve => setTimeout(resolve, 10));
    }
    const oldView = await (await call('/ruby', { ...older, action: 'status' })).json();
    expect(oldView.history[0]).toMatchObject({ from: 3, turn: 3, status: 'keyword-miss' });
    await control('pause');
    await send('expedition-again');
    expect(calls.slice(start)).toHaveLength(16);
    expect((await gate(target.avatar_url)).enabled).toBe(true);
    await control('enable');
    await gate(target.avatar_url, false);
    await send('expedition-card-off');
    await gate(target.avatar_url, true);
    await gate(undefined, false);
    expect((await control('status')).enabled).toBe(false);
    expect((await call('/ruby', { ...target, action: 'run', taskId: 'a' })).status).toBe(400);
    await send('expedition-global-off');
    expect(calls.slice(start)).toHaveLength(18);
    await gate(undefined, true);
    expect((await control('status')).enabled).toBe(true);
    await send('quiet-again');
    expect(calls.slice(start)).toHaveLength(19);
    await send('stop-expedition');
    try {
        expect((await control('status')).running).toBe(true);
        await gate(target.avatar_url, false);
        expect(await control('status')).toMatchObject({ enabled: false, running: false });
    } finally { stopAnalysis.resolve(); }
    await gate(target.avatar_url, true);
    expect((await control('status')).tasks[0]).toMatchObject({ status: 'paused', last: 6 });
});

test('continuation updates one reply and a truncated upstream leaves only the persisted user message', async () => {
    const run = async (target, command) => {
        const created = await call('/generation/create', { ...target, ...command });
        expect(created.status).toBe(202);
        const { id } = await created.json();
        await (await call(`/generation/${id}/events`)).text();
        return (await call(`/generation/${id}`)).json();
    };
    const target = { avatar_url: 'mira.png', file_name: 'continue' };
    const sent = await run(target, { action: 'send', text: 'One more sentence', requestId: 'continue-send' });
    expect(sent.status).toBe('completed');
    expect((await run(target, { action: 'continue', version: sent.version, requestId: 'continue-reply' })).status).toBe('completed');
    expect((await (await call('/get', target)).json()).slice(1).map(row => row.mes)).toEqual(['One more sentence', 'HelloHello']);

    const failedTarget = { ...target, file_name: 'failed' };
    expect((await run(failedTarget, { action: 'send', text: 'Interrupted upstream', requestId: 'failed-send' })).status).toBe('failed');
    expect((await (await call('/get', failedTarget)).json()).slice(1).map(row => row.mes)).toEqual(['Interrupted upstream']);
});

test('HTTP enforces the same-chat lock while a different chat can complete', async () => {
    const target = { avatar_url: 'mira.png', file_name: 'busy' };
    const command = { ...target, action: 'send', text: 'Hold this chat', requestId: 'held' };
    const created = await call('/generation/create', command);
    expect(created.status).toBe(202);
    const { id, version } = await created.json();
    try {
        const snapshot = await call(`/generation/${id}?snapshot=1`);
        expect(snapshot.headers.get('cache-control')).toBe('no-store');
        expect(await snapshot.json()).toMatchObject({ type: 'snapshot', run: { id, status: 'running' } });
        expect((await call(`/generation/${id}?snapshot=1`, null, 'bob')).status).toBe(404);
        const blocked = await call('/generation/create', { ...command, version, requestId: 'same-chat' });
        expect(blocked.status).toBe(409);
        expect(await blocked.json()).toMatchObject({ error: 'chat_generation_busy' });
        const payload = await (await call('/get', target)).json();
        const edit = await call('/save', { ...target, version, operationId: 'blocked-edit', chat: [...payload, { mes: 'Edit' }] });
        expect(edit.status).toBe(409);
        const parallel = await call('/generation/create', { ...command, file_name: 'parallel', text: 'Not held' });
        expect(parallel.status).toBe(202);
        expect(await (await call(`/generation/${(await parallel.json()).id}/events`)).text()).toContain('"status":"completed"');
        expect((await (await call(`/generation/${id}`)).json()).status).toBe('running');
    } finally {
        await call(`/generation/${id}/cancel`, {});
        hold.resolve();
    }
});

test('HTTP discovery reconciles a persisted orphan as interrupted and releases the chat', async () => {
    const target = { avatar_url: 'mira.png', file_name: 'restart' };
    const command = { ...target, action: 'send', text: 'Before restart', requestId: 'before-restart' };
    const prior = await (await call('/generation/create', command)).json();
    await (await call(`/generation/${prior.id}/events`)).text();
    const user = users.get('alice');
    const db = canonicalSqliteManager.open({ handle: 'alice', directories: user.directories, featureFlags: { enabled: true } });
    // Persist exactly the state a new process sees after a crash between create and completion.
    db.prepare('UPDATE chat_generation_runs SET status = \'running\', finished_at_ms = NULL WHERE id = ?').run(prior.id);
    const read = await call('/get', target);
    const edit = await call('/save', { ...target, version: read.headers.get('X-Chat-Version'), operationId: 'after-restart-edit', chat: [...await read.json(), { mes: 'Ordinary edit' }] });
    expect(edit.status).toBe(200);
    const { version } = await edit.json();
    expect(await (await call('/generation/find', target)).json()).toMatchObject({ id: prior.id, status: 'interrupted' });
    expect(await (await call(`/generation/${prior.id}/events`)).text()).toContain('"status":"interrupted"');
    const next = await call('/generation/create', { ...command, version, text: 'After restart', requestId: 'after-restart' });
    expect(next.status).toBe(202);
    expect(await (await call(`/generation/${(await next.json()).id}/events`)).text()).toContain('"status":"completed"');
});

test('preview and send resolve force-activated lore and newly uploaded attachment text from the user database', async () => {
    const upload = await call('/../files/upload', { name: 'new-attachment.txt', data: Buffer.from('Managed attachment marker').toString('base64') });
    expect(upload.status).toBe(200);
    const { path: attachmentUrl } = await upload.json();
    const command = {
        avatar_url: 'mira.png', file_name: 'attachment', action: 'send', text: 'Read this',
        worldInfo: [{ world: 'Lore', uid: 1 }], attachments: { files: [{ url: attachmentUrl, name: 'notes.txt' }] },
    };
    const preview = await call('/generation/preview', command);
    expect(preview.status).toBe(200);
    const { messages } = await preview.json();
    expect(JSON.stringify(messages)).toContain('Canonical entry marker');
    expect(JSON.stringify(messages)).toContain('Managed attachment marker');
    const otherUser = await call('/generation/preview', command, 'bob');
    expect(otherUser.status).toBe(400);
    const result = await call('/generation/create', { ...command, requestId: 'attachment-send' });
    expect(result.status).toBe(202);
    await (await call(`/generation/${(await result.json()).id}/events`)).text();
    expect(calls.at(-1).messages).toEqual(messages);
    const [, userMessage] = await (await call('/get', command)).json();
    expect(userMessage).toMatchObject({ mes: 'Read this', extra: { files: [{ url: attachmentUrl, name: 'notes.txt' }] } });
});

test('temporary lore replacements and scan inputs affect preview and send without changing the stored book', async () => {
    const command = {
        avatar_url: 'mira.png', file_name: 'temporary-lore', action: 'send', text: 'Hello there',
        worldInfo: [{ world: 'Lore', uid: 1, content: 'Temporary replacement marker', position: '4', depth: 0, role: 2, order: 100 }],
        scanPrompts: ['scan-only-keyword'],
    };
    const preview = await call('/generation/preview', command);
    expect(preview.status).toBe(200);
    const { messages } = await preview.json();
    expect(messages).toContainEqual({ role: 'assistant', content: 'Temporary replacement marker' });
    expect(JSON.stringify(messages)).toContain('Scan-only lore marker');
    expect(JSON.stringify(messages)).not.toContain('Canonical entry marker');
    expect(JSON.stringify(messages)).not.toContain('scan-only-keyword');

    const created = await call('/generation/create', { ...command, requestId: 'temporary-lore' });
    expect(created.status).toBe(202);
    await (await call(`/generation/${(await created.json()).id}/events`)).text();
    expect(calls.at(-1).messages).toEqual(messages);

    const next = await call('/generation/preview', { ...command, file_name: 'later-preview', worldInfo: [{ world: 'Lore', uid: 1 }], scanPrompts: [] });
    const later = JSON.stringify((await next.json()).messages);
    expect(later).toContain('Canonical entry marker');
    expect(later).not.toMatch(/Temporary replacement marker|Scan-only lore marker/);
});

test('malformed temporary lore and scan inputs are rejected before saving the send', async () => {
    const command = { avatar_url: 'mira.png', file_name: 'invalid-runtime', action: 'send', text: 'Do not save', requestId: 'invalid-runtime' };
    const invalid = await call('/generation/create', { ...command, worldInfo: [{ world: 'Lore', uid: 1, content: 42 }] });
    expect(invalid.status).toBe(400);
    expect((await call('/generation/preview', { ...command, scanPrompts: [42] })).status).toBe(400);
    expect(await (await call('/generation/find', command)).json()).toBeNull();
});

test('default pipeline completes without a browser; custom step resumes once from an authorized SSE snapshot', async () => {
    const user = users.get('alice');
    const db = canonicalSqliteManager.open({ handle: 'alice', directories: user.directories, featureFlags: { enabled: true } });
    const saved = db.prepare('SELECT revision, payload_json FROM settings_documents WHERE user_id = ?').get('alice');
    const initial = JSON.parse(saved.payload_json);
    const setPipeline = (steps, bindings, enforceMode) => {
        const { revision } = db.prepare('SELECT revision FROM settings_documents WHERE user_id = ?').get('alice');
        upsertCanonicalSettingsDocument(db, { userId: 'alice', expectedRevision: revision, payload: {
            ...initial, oai_settings: { ...initial.oai_settings, fallback_provider_model: 'gpt-4o-mini', reply_pipeline: { enabled: true, enforce_mode: enforceMode, steps: steps.map(tool => ({ tool })) } },
            feature_settings: { tool_bindings: bindings },
        } });
    };
    let run;
    const open = async (file_name, text = 'Pipeline input', version) => {
        const target = { avatar_url: 'mira.png', file_name };
        const command = { ...target, action: 'send', text };
        const preview = await call('/generation/preview', command);
        expect(preview.status).toBe(200);
        const created = await call('/generation/create', { ...command, version, requestId: file_name });
        expect(created.status).toBe(202);
        run = await created.json();
        return { target, preview: await preview.json() };
    };
    try {
        setPipeline(['first', 'last'], []);
        const history = [{ user_name: 'Rin', chat_metadata: { chat_memory: { keepTurns: 1, wrap: 'Recap: {{summary}}', summaries: [
            { id: 's1', turnKey: 'u1', messageIds: ['u1', 'a1'], manual: true, text: 'earlier voyage' },
            { id: 's2', turnKey: 'u2', messageIds: ['u2', 'a2'], manual: true, text: 'reached port' },
        ] } } }];
        for (let n = 1; n <= 4; n++) history.push(
            { is_user: true, mes: `voyage question ${n}`, extra: { id: `u${n}` } },
            { mes: `voyage answer ${n}`, extra: { id: `a${n}` } },
        );
        const savedHistory = await call('/save', { avatar_url: 'mira.png', file_name: 'default-pipeline', create: true, operationId: 'seed-default-pipeline', chat: history });
        expect(savedHistory.status).toBe(200);
        const offset = calls.length;
        const { target, preview } = await open('default-pipeline', 'Pipeline input', (await savedHistory.json()).version);
        expect(await (await call(`/generation/${run.id}/events`)).text()).toContain('"status":"completed"');
        expect(calls[offset].messages).toEqual(preview.messages);
        const [firstWire, secondWire] = calls.slice(offset, offset + 2);
        expect(firstWire.messages.every(message => !message.tool_calls && message.role !== 'tool')).toBe(true);
        expect(firstWire.messages.at(-1).role).toBe('user');
        expect(JSON.parse(firstWire.messages.at(-1).content).input).toMatchObject({ id: 'current-input', text: 'Pipeline input' });
        const context = firstWire.messages.map(message => message.content).join('\n');
        for (const text of ['Recap: earlier voyage', 'Recap: reached port', 'voyage question 3', 'voyage answer 3', 'voyage question 4', 'voyage answer 4']) expect(context).toContain(text);
        expect(firstWire.tools.map(tool => tool.function.name)).toEqual(['first']);
        expect(secondWire.tools.map(tool => tool.function.name)).toEqual(['last']);
        expect(secondWire.messages.slice(0, firstWire.messages.length)).toEqual(firstWire.messages);
        const [actualCall, actualReceipt] = secondWire.messages.slice(firstWire.messages.length);
        expect(actualCall.tool_calls[0].function.name).toBe('first');
        expect(actualCall).toMatchObject({ reasoning_content: 'private reasoning',
            tool_calls: [{ extra_content: { google: { thought_signature: 'private-signature' } } }] });
        expect(secondWire.messages.length - firstWire.messages.length).toBe(2);
        expect(actualReceipt).toMatchObject({ role: 'tool', tool_call_id: actualCall.tool_calls[0].id });
        expect(JSON.parse(actualReceipt.content)).toMatchObject({ result: 'OK', application: { instruction: expect.stringContaining('current-input') } });
        expect(preview.previewPipeline).toMatchObject({ round: 0, total: 2, step: { tool: 'first' } });
        const secondPreview = await (await call('/generation/preview', { ...target, action: 'send', round: 1 })).json();
        expect(secondPreview.previewPipeline).toMatchObject({ round: 1, step: { tool: 'last' } });
        expect(secondPreview.toolChoice).toBe('required');
        expect(secondPreview.tools.map(tool => tool.function.name)).toEqual(['last']);
        const closingPreview = await (await call('/generation/preview', { ...target, action: 'send', round: 2 })).json();
        expect(closingPreview.previewPipeline).toMatchObject({ round: 2, fallback: true, step: null });
        expect(closingPreview.toolChoice).toBe('none');

        expect((await (await call('/get', target)).json()).at(-1).extra.tool_invocations).toHaveLength(2);

        const roleRegenerate = await (await call('/generation/preview', { ...target, action: 'regenerate' })).json();
        expect(roleRegenerate.previewPipeline.step.tool).toBe('first');
        expect(JSON.stringify(roleRegenerate.messages)).toContain('Pipeline input');
        expect(JSON.stringify(roleRegenerate.messages)).not.toContain('from last');

        const initialReply = (await (await call('/get', target)).json()).at(-1);
        const continued = await call('/generation/create', { ...target, version: (await (await call(`/generation/${run.id}`)).json()).version,
            action: 'continue', requestId: 'saved-pipeline-continue' });
        expect(continued.status).toBe(202);
        run = await continued.json();
        expect(await (await call(`/generation/${run.id}/events`)).text()).toContain('"status":"completed"');
        expect(calls.slice(-2).map(wire => [wire.tool_choice, wire.tools[0].function.name])).toEqual([['required', 'first'], ['required', 'last']]);
        for (const wire of calls.slice(-2)) expect(wire.messages.at(-1).content.includes('only the new suffix')).toBe(true);
        const reply = (await (await call('/get', target)).json()).at(-1);
        expect(reply).toMatchObject({ name: initialReply.name, send_date: initialReply.send_date, extra: { tool_invocations: expect.any(Array) } });
        expect(reply.extra.tool_invocations).toHaveLength(4);
        const next = await (await call('/generation/preview', { ...target, action: 'continue' })).json();
        const story = next.messages.filter(message => message.role === 'assistant').map(message => message.content);
        expect(story).toContainEqual(expect.stringMatching(/^\s*from last\s*from last$/));

        const regenerateOffset = calls.length;
        const regenerated = await call('/generation/create', { ...target, version: (await (await call(`/generation/${run.id}`)).json()).version,
            action: 'regenerate', requestId: 'saved-pipeline-regenerate' });
        expect(regenerated.status).toBe(202);
        run = await regenerated.json();
        expect(await (await call(`/generation/${run.id}/events`)).text()).toContain('"status":"completed"');
        const regenerationRounds = calls.slice(regenerateOffset);
        expect(regenerationRounds.map(wire => [wire.tool_choice, wire.tools[0].function.name])).toEqual([['required', 'first'], ['required', 'last']]);
        expect(regenerationRounds[0].messages).toEqual(roleRegenerate.messages);
        for (const wire of regenerationRounds) {
            expect(JSON.stringify(wire.messages)).not.toContain('from last');
        }

        const retryOffset = calls.length;
        const retry = await open('pipeline-fallback', 'Pipeline fallback input');
        expect(await (await call(`/generation/${run.id}/events`)).text()).toContain('"status":"completed"');
        expect(calls.slice(retryOffset).map(({ model, tool_choice, tools }) => [model, tool_choice, tools[0].function.name])).toEqual([
            ['gpt-4o', 'required', 'first'], ['gpt-4o', 'required', 'first'], ['gpt-4o-mini', 'required', 'first'], ['gpt-4o', 'required', 'last'],
        ]);
        expect(calls.slice(retryOffset, retryOffset + 3).map(call => call.messages)).toEqual(Array(3).fill(calls[retryOffset].messages));
        expect((await (await call('/get', retry.target)).json()).slice(1)).toHaveLength(2);

        const proseOffset = calls.length;
        setPipeline(['first'], []);
        await open('pipeline-reject-prose', 'Reject pipeline prose');
        expect(await (await call(`/generation/${run.id}/events`)).text()).toContain('"status":"completed"');
        expect(calls.slice(proseOffset).map(wire => wire.model)).toEqual(['gpt-4o', 'gpt-4o', 'gpt-4o-mini']);

        const autoOffset = calls.length;
        setPipeline(['first'], [], 'auto');
        const auto = await open('pipeline-auto-prose', 'Auto returned prose');
        expect(auto.preview.toolChoice).toBe('auto');
        expect(await (await call(`/generation/${run.id}/events`)).text()).toContain('"status":"failed"');
        expect(calls.slice(autoOffset).map(wire => [wire.tool_choice, wire.tools[0].function.name])).toEqual(Array(3).fill(['auto', 'first']));
        expect((await (await call('/get', auto.target)).json()).at(-1)).toMatchObject({ is_user: true, mes: 'Auto returned prose' });

        setPipeline(['custom', 'last'], [{ name: 'custom', enabled: true, actionBody: 'return args.content.toUpperCase();' }]);
        const custom = await open('custom-pipeline');
        let pending;
        for (let tries = 0; !pending && tries < 50; tries++) {
            pending = (await (await call(`/generation/${run.id}`)).json()).step;
            if (!pending) await new Promise(resolve => setTimeout(resolve, 10));
        }
        expect(pending).toMatchObject({ name: 'custom', args: { content: 'from custom' } });
        const first = (await call(`/generation/${run.id}/events`)).body.getReader();
        expect(new TextDecoder().decode((await first.read()).value)).toContain(pending.id);
        await first.cancel();
        const second = (await call(`/generation/${run.id}/events`)).body.getReader();
        expect(new TextDecoder().decode((await second.read()).value)).toContain(pending.id);
        const result = { stepId: pending.id, result: 'BROWSER RESULT' };
        expect((await call(`/generation/${run.id}/step`, result, 'bob')).status).toBe(404);
        expect((await call(`/generation/${run.id}/step`, result)).status).toBe(204);
        expect((await call(`/generation/${run.id}/step`, result)).status).toBe(409);
        await second.cancel();
        expect(await (await call(`/generation/${run.id}/events`)).text()).toContain('"status":"completed"');
        const customWire = calls.at(-1).messages;
        const customIndex = customWire.findIndex(message => message.tool_calls?.some(call => call.function.name === 'custom'));
        expect(customIndex).toBeGreaterThanOrEqual(0);
        expect(customWire[customIndex + 1]).toMatchObject({ role: 'tool', tool_call_id: customWire[customIndex].tool_calls[0].id });
        expect(JSON.parse(customWire[customIndex + 1].content).result).toBe('BROWSER RESULT');
        expect((await (await call('/get', custom.target)).json()).slice(1)).toHaveLength(2);

        setPipeline(['custom'], [{ name: 'custom', enabled: true, actionBody: 'return {};' }]);
        const closing = await open('pipeline-closing', 'Pipeline closing input');
        const events = await call(`/generation/${run.id}/events`);
        const step = (await (await call(`/generation/${run.id}`)).json()).step
            ?? (await (await call(`/generation/${run.id}`)).json()).step;
        expect(step?.name).toBe('custom');
        expect((await call(`/generation/${run.id}/step`, { stepId: step.id, result: '{}' })).status).toBe(204);
        const eventStream = await events.text();
        expect(eventStream).toContain('"text":"Discard closing draft"');
        expect(eventStream).toContain('"text":"","reset":true');
        expect(eventStream).toContain('"text":"Closing answer"');
        const [closingStep, failedClosing, successfulClosing] = calls.slice(-3);
        expect(closingStep.tool_choice).toBe('required');
        expect(closingStep.tools.map(tool => tool.function.name)).toEqual(['custom']);
        expect(failedClosing).toMatchObject({ tool_choice: 'none', tools: closingStep.tools });
        expect(successfulClosing).toEqual(failedClosing);
        expect((await (await call('/get', closing.target)).json()).at(-1).mes).toBe('&lt;custom&gt;Closing answer&lt;/custom&gt;');
    } finally {
        if (run) await call(`/generation/${run.id}/cancel`, {});
        const { revision } = db.prepare('SELECT revision FROM settings_documents WHERE user_id = ?').get('alice');
        upsertCanonicalSettingsDocument(db, { userId: 'alice', expectedRevision: revision, payload: initial });
    }
});
