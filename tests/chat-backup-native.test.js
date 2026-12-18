import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { expect, test } from 'vitest';

const helper = new URL('../src/endpoints/chat-backup-helpers.ts', import.meta.url).href;
const converters = new URL('../src/endpoints/chat-import-converters.ts', import.meta.url).href;
const imports = new URL('../src/endpoints/chat-import-service.ts', import.meta.url).href;
const routes = new URL('../src/endpoints/chat-route-service.ts', import.meta.url).href;
const chats = new URL('../src/endpoints/chats.ts', import.meta.url).href;
const characters = new URL('../src/endpoints/characters.ts', import.meta.url).href;
const queries = new URL('../src/endpoints/canonical-chat-query-service.ts', import.meta.url).href;
const reads = new URL('../src/endpoints/canonical-chat-read-service.ts', import.meta.url).href;
const textReplace = new URL('../src/endpoints/character-text-replace-service.ts', import.meta.url).href;
const util = new URL('../src/util.ts', import.meta.url).href;
const migrations = new URL('../src/canonical-sqlite-migrations.ts', import.meta.url).href;
const writes = new URL('../src/endpoints/canonical-chat-write-service.ts', import.meta.url).href;
const chatReadRoutes = new URL('../src/endpoints/chat-read-routes.ts', import.meta.url).href;

function runNode(source, ...args) {
    return spawnSync(process.execPath, ['--input-type=module', '--eval', source, ...args], { encoding: 'utf8' });
}

test('Node loads all production chat route slices and serves the compatibility router without a loader', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emberdesk-chat-route-native-'));
    try {
        const config = path.join(root, 'config.jsonc');
        fs.writeFileSync(config, JSON.stringify({
            backups: {
                chat: {
                    enabled: false,
                },
            },
        }), 'utf8');
        const source = `
            import assert from 'node:assert/strict';
            import express from 'express';
            const { setConfigFilePath } = await import(process.argv[1]);
            setConfigFilePath(process.argv[2]);
            const { registerChatGetRoute } = await import(process.argv[3]);
            const { router } = await import(process.argv[4]);
            assert.equal(typeof registerChatGetRoute, 'function');
            const paths = router.stack.filter(layer => layer.route).map(layer => layer.route.path);
            assert.deepEqual(paths, [
                '/save',
                '/ruby/preferences',
                '/ruby',
                '/generation/preview',
                '/generation/create',
                '/generation/find',
                '/generation/cancel',
                '/generation/:id',
                '/generation/:id/step',
                '/generation/:id/cancel',
                '/generation/:id/events',
                '/memory/summarize',
                '/get',
                '/rename',
                '/delete',
                '/export',
                '/import',
                '/search',
                '/recent',
            ]);
            const app = express();
            app.use(express.json());
            app.use('/chats', router);
            const server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
            try {
                const response = await fetch('http://127.0.0.1:' + server.address().port + '/chats/get', {
                    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ is_group: true }),
                });
                assert.equal(response.status, 400);
                assert.deepEqual(await response.json(), { error: 'group chats are not supported' });
                for (const route of ['save', 'rename', 'delete', 'export']) {
                    const rejected = await fetch('http://127.0.0.1:' + server.address().port + '/chats/' + route, {
                        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ is_group: true }),
                    });
                    assert.equal(rejected.status, 400, route);
                    assert.deepEqual(await rejected.json(), { error: 'group chats are not supported' });
                }
                const invalidImport = await fetch('http://127.0.0.1:' + server.address().port + '/chats/import', {
                    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}',
                });
                assert.equal(invalidImport.status, 400);
                assert.deepEqual(await invalidImport.json(), { error: 'invalid_chat_operation_id' });
            } finally { await new Promise(resolve => server.close(resolve)); }
            console.log('chat-read-route:ok');
        `;
        const result = runNode(source, util, config, chatReadRoutes, chats);
        expect({ status: result.status, stderr: result.status === 0 ? '' : result.stderr }).toEqual({ status: 0, stderr: '' });
        expect(result.stdout.trim()).toBe('chat-read-route:ok');
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

test('Node imports the real TypeScript backup helper without a loader', () => {
    const result = runNode('const helper = await import(process.argv[1]); console.log(typeof helper.createChatBackupPlan);', helper);
    expect({ status: result.status, stderr: result.status === 0 ? '' : result.stderr }).toEqual({ status: 0, stderr: '' });
    expect(result.stdout.trim()).toBe('function');
});

test('Node executes the real chat import and route helpers without a loader', () => {
    const source = `
        import assert from 'node:assert/strict';
        import path from 'node:path';
        const { getJsonChatImportConverter, importOobaChat } = await import(process.argv[1]);
        const { createCharacterChatImportPlan } = await import(process.argv[2]);
        const { createTextMatcher, getPreviewMessage } = await import(process.argv[3]);
        const payload = { data_visible: [['Native question', 'Native answer']] };
        assert.equal(getJsonChatImportConverter(payload), importOobaChat);
        const plan = createCharacterChatImportPlan({
            format: 'json',
            data: JSON.stringify(payload),
            directories: { chats: 'native-chats' },
            avatarUrl: 'Ada',
            characterName: 'Ada',
            userName: 'User',
            timestampLabel: () => 'native',
            uploadPath: 'native-upload.json',
        });
        assert.equal(plan.ok, true);
        assert.equal(plan.uploadCleanup, 'already-cleaned');
        assert.equal(plan.writes[0].kind, 'atomic-write');
        assert.equal(plan.writes[0].filePath, path.join('native-chats', 'Ada', 'Ada - native imported.jsonl'));
        const messages = plan.writes[0].contents.split('\\n').map(line => JSON.parse(line));
        assert.equal(messages[1].mes, 'Native question');
        assert.equal(messages[2].mes, 'Native answer');
        assert.equal(createTextMatcher('42 native')(['Native message 42']), true);
        assert.equal(createTextMatcher('42 native')(['Native message 142']), false);
        assert.equal(getPreviewMessage('x'.repeat(401)), '...' + 'x'.repeat(400));
        console.log('chat-foundation:ok');
    `;
    const result = runNode(source, converters, imports, routes);
    expect({ status: result.status, stderr: result.status === 0 ? '' : result.stderr }).toEqual({ status: 0, stderr: '' });
    expect(result.stdout.trim()).toBe('chat-foundation:ok');
});

test('Node imports the real chats and characters callers and canonical query TypeScript without a loader', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emberdesk-chat-backup-native-'));
    try {
        const config = path.join(root, 'config.jsonc');
        fs.writeFileSync(config, JSON.stringify({
            backups: {
                chat: {
                    enabled: false,
                },
            },
        }), 'utf8');
        const source = `
            import assert from 'node:assert/strict';
            const { setConfigFilePath } = await import(process.argv[1]);
            setConfigFilePath(process.argv[2]);
            const { router } = await import(process.argv[3]);
            const { searchCanonicalChatPayload } = await import(process.argv[4]);
            const { router: characterRouter } = await import(process.argv[5]);
            assert.deepEqual(await searchCanonicalChatPayload({ query: '42 native', avatarUrl: '' }), []);
            console.log('chats-router:' + typeof router);
            console.log('characters-router:' + typeof characterRouter);
            console.log('canonical-query:ok');
        `;
        const result = runNode(source, util, config, chats, queries, characters);
        expect({ status: result.status, stderr: result.status === 0 ? '' : result.stderr }).toEqual({ status: 0, stderr: '' });
        expect(result.stdout).toContain('chats-router:function');
        expect(result.stdout).toContain('characters-router:function');
        expect(result.stdout).toContain('canonical-query:ok');
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

test('Node executes canonical TypeScript reads and imports both production callers without a loader', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emberdesk-chat-read-native-'));
    try {
        const config = path.join(root, 'config.jsonc');
        fs.writeFileSync(config, JSON.stringify({
            backups: {
                chat: {
                    enabled: false,
                },
            },
        }), 'utf8');
        const source = `
            import assert from 'node:assert/strict';
            import { DatabaseSync } from 'node:sqlite';
            const { setConfigFilePath } = await import(process.argv[1]);
            setConfigFilePath(process.argv[2]);
            const { readCanonicalChatPayload, readCanonicalChatVersionedPayload, serializeCanonicalChatPayload } = await import(process.argv[3]);
            const { router } = await import(process.argv[4]);
            const { runCharacterTextReplace } = await import(process.argv[5]);
            const db = new DatabaseSync(':memory:');
            try {
                db.exec('CREATE TABLE chat_sessions (id TEXT, owner_type TEXT, owner_id TEXT, source_path TEXT, header_payload_json TEXT, concurrency_token TEXT); CREATE TABLE chat_messages (id TEXT, session_id TEXT, message_order INTEGER, payload_json TEXT)');
                const header = ' { "opaque": true } ';
                const message = '{"mes":"native"}';
                db.prepare('INSERT INTO chat_sessions VALUES (?, ?, ?, ?, ?, ?)').run('id', 'character', 'alice', 'chat', header, null);
                db.prepare('INSERT INTO chat_messages VALUES (?, ?, ?, ?)').run('message', 'id', 0, message);
                const locator = { ownerType: 'character', ownerId: 'alice', sourcePath: 'chat' };
                const payload = [{ opaque: true }, { mes: 'native' }];
                assert.deepEqual(readCanonicalChatPayload(db, locator), payload);
                assert.deepEqual(readCanonicalChatVersionedPayload(db, locator), { version: null, payload });
                assert.equal(serializeCanonicalChatPayload(db, locator), header + '\\n' + message);
                assert.equal(typeof router, 'function');
                assert.equal(typeof runCharacterTextReplace, 'function');
                console.log('canonical-read:ok');
            } finally { db.close(); }
        `;
        const result = runNode(source, util, config, reads, chats, textReplace);
        expect({ status: result.status, stderr: result.status === 0 ? '' : result.stderr }).toEqual({ status: 0, stderr: '' });
        expect(result.stdout.trim()).toBe('canonical-read:ok');
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

test('Node executes a canonical write through the real production consumer without a loader', () => {
    const source = `
        import assert from 'node:assert/strict';
        import { DatabaseSync } from 'node:sqlite';
        const { runCanonicalMigrations } = await import(process.argv[1]);
        const { writeCanonicalChatPayload } = await import(process.argv[2]);
        const { readCanonicalChatVersionedPayload } = await import(process.argv[3]);
        const db = new DatabaseSync(':memory:');
        try {
            db.exec('PRAGMA foreign_keys = ON');
            assert.equal(runCanonicalMigrations(db).ok, true);
            const locator = { ownerType: 'character', ownerId: 'alice', sourcePath: 'chats/alice/one.jsonl' };
            const payload = [{ chat_metadata: { opaque: true } }, { mes: 'native write' }];
            const result = writeCanonicalChatPayload({ db, locator, payload, projection: 'off', condition: { create: true }, projectJsonl() { throw new Error('unexpected projection'); } });
            assert.equal(result.ok, true);
            assert.equal(result.status, 'imported');
            assert.equal(typeof result.version, 'string');
            assert.deepEqual(readCanonicalChatVersionedPayload(db, locator), { version: result.version, payload });
            console.log('canonical-write:ok');
        } finally { db.close(); }
    `;
    const result = runNode(source, migrations, writes, reads);
    expect({ status: result.status, stderr: result.status === 0 ? '' : result.stderr }).toEqual({ status: 0, stderr: '' });
    expect(result.stdout.trim()).toBe('canonical-write:ok');
});
