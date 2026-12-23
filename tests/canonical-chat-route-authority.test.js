import fs from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import os from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, vi, test } from 'vitest';
import { createChatImportOperation } from '../app/lib/chat/runtime/chat-import-protocol.ts';

import { setConfigFilePath } from '../src/util.ts';
import { canonicalSqliteManager } from '../src/canonical-sqlite.ts';
import { runCanonicalMigrations } from '../src/canonical-sqlite-migrations.ts';
import {
    auditCanonicalChatShadowImport,
    runCanonicalChatShadowImport,
} from '../src/canonical-chat-shadow-import.ts';

const roots = [];
const configRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'emberdesk-canonical-chat-route-config-'));
const configPath = path.join(configRoot, 'config.jsonc');
fs.writeFileSync(configPath, JSON.stringify({
    backups: {
        chat: {
            enabled: false,
            maxTotalBackups: -1,
            throttleInterval: 10000,
            checkIntegrity: true,
        },
    },
    features: {
        storage: {
            canonicalSqlite: {
                enabled: true,
                shadowImport: true,
                reads: true,
                writes: true,
                strict: false,
                slices: {
                    chats: {
                        enabled: true,
                        shadowImport: true,
                        reads: true,
                        writes: true,
                        projection: 'sync',
                    },
                },
            },
        },
    },
}), 'utf8');
setConfigFilePath(configPath);

const { getChatData, router, writeCanonicalChatForTextReplace } = await import('../src/endpoints/chats.ts');

function makeResponse() {
    return {
        body: undefined,
        statusCode: 200,
        headers: {},
        set(name, value) {
            this.headers[name.toLowerCase()] = value;
            return this;
        },
        send(payload) {
            this.body = payload;
            return this;
        },
        status(statusCode) {
            this.statusCode = statusCode;
            return this;
        },
        sendStatus(statusCode) {
            this.statusCode = statusCode;
            return this;
        },
    };
}

function getRouteHandler(routePath) {
    const layer = router.stack.find(entry => entry.route?.path === routePath);
    if (!layer?.route?.stack?.length) {
        throw new Error(`Missing chats route ${routePath}`);
    }
    const handler = layer.route.stack.at(-1).handle;
    return (request, response, next) => handler({ get: () => undefined, ...request }, response, next);
}

function currentVersion(db, filename = 'first.jsonl') {
    return db.prepare('SELECT concurrency_token FROM chat_sessions WHERE owner_type = ? AND owner_id = ? AND source_path = ?')
        .get('character', 'alice', `chats/alice/${filename}`).concurrency_token;
}

afterEach(() => {
    for (const root of roots.splice(0)) {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

describe('canonical chat route authority', () => {
    // Each case spins up a fresh data root and lazy canonical init (migrations
    // + shadow import + audit), which can exceed the default 5s under load.
    vi.setConfig({ testTimeout: 20000 });

    test('reports detected chat format rejections without changing the legacy error response', async () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emberdesk-chat-import-rejection-'));
        roots.push(root);
        const directories = { root, chats: path.join(root, 'chats') };
        for (const [format, upload, reason] of [
            ['json', '{', 'parse-failed'],
            ['json', '{}', 'unsupported-json-format'],
            ['jsonl', '{}', 'invalid-jsonl-format'],
        ]) {
            const filename = `${reason}.upload`;
            fs.writeFileSync(path.join(root, filename), upload);
            const response = makeResponse();
            await getRouteHandler('/import')({
                body: { file_type: format, avatar_url: 'alice.png', character_name: 'Alice', user_name: 'User', operationId: reason },
                file: { destination: root, filename },
                user: { directories, profile: { handle: 'alice' } },
            }, response);
            expect(response.statusCode).toBe(200);
            expect(response.body).toEqual({ error: true, report: { reason } });
        }
    });

    test('keeps getChatData on JSONL even when canonical chat flags are enabled', () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emberdesk-canonical-chat-route-'));
        roots.push(root);
        const chatPath = path.join(root, 'chat.jsonl');
        fs.writeFileSync(chatPath, [
            '{"chat_metadata":{"integrity":"jsonl-owner"}}',
            '{"name":"User","mes":"JSONL is the runtime authority"}',
        ].join('\n'), 'utf8');

        expect(getChatData(chatPath)).toEqual([
            { chat_metadata: { integrity: 'jsonl-owner' } },
            { name: 'User', mes: 'JSONL is the runtime authority' },
        ]);
    });

    test('serves the canonical full payload from /get after a clean audit even when JSONL changes out of band', async () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emberdesk-canonical-chat-route-'));
        roots.push(root);
        const directories = {
            root,
            storage: path.join(root, 'storage'),
            chats: path.join(root, 'chats'),
            groupChats: path.join(root, 'group chats'),
        };
        for (const directory of Object.values(directories)) {
            fs.mkdirSync(directory, { recursive: true });
        }
        const chatDirectory = path.join(directories.chats, 'alice');
        fs.mkdirSync(chatDirectory, { recursive: true });
        const chatPath = path.join(chatDirectory, 'first.jsonl');
        const canonicalPayload = [
            { chat_metadata: { integrity: 'canonical', custom: { keep: true } } },
            { name: 'User', mes: 'Canonical message', extra: { source: 'database' } },
            { name: 'Alice', mes: 'Canonical reply', swipes: ['Canonical reply', 'Alternate'] },
        ];
        fs.writeFileSync(chatPath, canonicalPayload.map(line => JSON.stringify(line)).join('\n'), 'utf8');

        const db = canonicalSqliteManager.open({
            handle: 'alice',
            directories,
            featureFlags: { enabled: true, strict: false },
        });
        runCanonicalMigrations(db);
        await runCanonicalChatShadowImport({
            handle: 'alice',
            directories,
            db,
            featureFlags: { enabled: true, shadowImport: true, strict: false },
        });
        await auditCanonicalChatShadowImport({ handle: 'alice', directories, db });

        fs.writeFileSync(chatPath, [
            '{"chat_metadata":{"integrity":"external"}}',
            '{"name":"User","mes":"Do not serve this file"}',
        ].join('\n'), 'utf8');

        const response = makeResponse();
        await getRouteHandler('/get')({
            body: { avatar_url: 'alice.png', file_name: 'first' },
            user: { directories, profile: { handle: 'alice' } },
        }, response);

        expect(response.statusCode).toBe(200);
        expect(response.body).toEqual(canonicalPayload);
    });

    test('serves canonical search and recent results after a clean audit even when JSONL changes out of band', async () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emberdesk-canonical-chat-route-'));
        roots.push(root);
        const directories = {
            root,
            storage: path.join(root, 'storage'),
            characters: path.join(root, 'characters'),
            chats: path.join(root, 'chats'),
            groups: path.join(root, 'groups'),
            groupChats: path.join(root, 'group chats'),
        };
        for (const directory of Object.values(directories)) {
            fs.mkdirSync(directory, { recursive: true });
        }
        fs.writeFileSync(path.join(directories.characters, 'alice.png'), 'avatar', 'utf8');
        const chatDirectory = path.join(directories.chats, 'alice');
        fs.mkdirSync(chatDirectory, { recursive: true });
        const chatPath = path.join(chatDirectory, 'first.jsonl');
        const canonicalPayload = [
            { chat_metadata: { integrity: 'canonical' } },
            { name: 'User', send_date: '2026-01-01T00:00:00.000Z', mes: 'Canonical search term' },
        ];
        fs.writeFileSync(chatPath, canonicalPayload.map(line => JSON.stringify(line)).join('\n'), 'utf8');

        const db = canonicalSqliteManager.open({
            handle: 'alice',
            directories,
            featureFlags: { enabled: true, strict: false },
        });
        runCanonicalMigrations(db);
        await runCanonicalChatShadowImport({
            handle: 'alice',
            directories,
            db,
            featureFlags: { enabled: true, shadowImport: true, strict: false },
        });
        await auditCanonicalChatShadowImport({ handle: 'alice', directories, db });

        fs.writeFileSync(chatPath, [
            '{"chat_metadata":{"integrity":"external"}}',
            '{"name":"User","mes":"Do not return this JSONL payload"}',
        ].join('\n'), 'utf8');

        const searchResponse = makeResponse();
        await getRouteHandler('/search')({
            body: { avatar_url: 'alice.png', query: 'canonical search' },
            user: { directories, profile: { handle: 'alice' } },
        }, searchResponse);
        expect(searchResponse.body).toEqual([
            expect.objectContaining({
                file_name: 'first',
                preview_message: 'Canonical search term',
                last_mes: '2026-01-01T00:00:00.000Z',
            }),
        ]);

        const recentResponse = makeResponse();
        await getRouteHandler('/recent')({
            body: { max: 10, metadata: true },
            user: { directories, profile: { handle: 'alice' } },
        }, recentResponse);
        expect(recentResponse.body).toEqual([
            expect.objectContaining({
                file_name: 'first.jsonl',
                mes: 'Canonical search term',
                chat_metadata: { integrity: 'canonical' },
                avatar: 'alice.png',
            }),
        ]);
    });

    test('commits /save to canonical rows without changing the JSONL file despite legacy YAML sync', async () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emberdesk-canonical-chat-route-'));
        roots.push(root);
        const directories = {
            root,
            storage: path.join(root, 'storage'),
            chats: path.join(root, 'chats'),
            groupChats: path.join(root, 'group chats'),
            backups: path.join(root, 'backups'),
        };
        for (const directory of Object.values(directories)) {
            fs.mkdirSync(directory, { recursive: true });
        }
        const chatDirectory = path.join(directories.chats, 'alice');
        fs.mkdirSync(chatDirectory, { recursive: true });
        const chatPath = path.join(chatDirectory, 'first.jsonl');
        const initialPayload = [
            { chat_metadata: { integrity: 'clean' } },
            { name: 'User', mes: 'Before' },
        ];
        fs.writeFileSync(chatPath, initialPayload.map(line => JSON.stringify(line)).join('\n'), 'utf8');

        const db = canonicalSqliteManager.open({
            handle: 'alice',
            directories,
            featureFlags: { enabled: true, strict: false },
        });
        runCanonicalMigrations(db);
        await runCanonicalChatShadowImport({
            handle: 'alice',
            directories,
            db,
            featureFlags: { enabled: true, shadowImport: true, strict: false },
        });
        await auditCanonicalChatShadowImport({ handle: 'alice', directories, db });

        const nextPayload = [
            { chat_metadata: { integrity: 'clean', updated: true } },
            { name: 'User', mes: 'After' },
            { name: 'Alice', mes: 'Canonical save', swipes: ['Canonical save', 'Retry'] },
        ];
        const response = makeResponse();
        await getRouteHandler('/save')({
            body: {
                avatar_url: 'alice.png',
                file_name: 'first',
                chat: nextPayload,
                force: false,
                version: currentVersion(db), operationId: 'route-save',
            },
            user: { directories, profile: { handle: 'alice' } },
        }, response);

        expect(response.statusCode).toBe(200);
        expect(response.body).toEqual({ ok: true, version: expect.stringMatching(/^[0-9a-f]{32}$/) });
        expect(db.prepare(`
            SELECT header_payload_json
            FROM chat_sessions
            WHERE owner_type = 'character' AND owner_id = 'alice'
                AND source_path = 'chats/alice/first.jsonl'
        `).get()).toEqual({
            header_payload_json: JSON.stringify(nextPayload[0]),
        });
        expect(fs.readFileSync(chatPath, 'utf8')).toBe(initialPayload.map(line => JSON.stringify(line)).join('\n'));
    });

    test('rejects /save when the canonical chats slice is frozen', async () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emberdesk-canonical-chat-route-'));
        roots.push(root);
        const directories = {
            root,
            storage: path.join(root, 'storage'),
            chats: path.join(root, 'chats'),
            groupChats: path.join(root, 'group chats'),
            backups: path.join(root, 'backups'),
        };
        for (const directory of Object.values(directories)) {
            fs.mkdirSync(directory, { recursive: true });
        }
        const chatDirectory = path.join(directories.chats, 'alice');
        fs.mkdirSync(chatDirectory, { recursive: true });
        const chatPath = path.join(chatDirectory, 'first.jsonl');
        const initialPayload = [
            { chat_metadata: { integrity: 'clean' } },
            { name: 'User', mes: 'Before' },
        ];
        fs.writeFileSync(chatPath, initialPayload.map(line => JSON.stringify(line)).join('\n'), 'utf8');
        const originalEnabledFlag = process.env.EMBERDESK_FEATURES_STORAGE_CANONICALSQLITE_SLICES_CHATS_ENABLED;
        process.env.EMBERDESK_FEATURES_STORAGE_CANONICALSQLITE_SLICES_CHATS_ENABLED = 'false';

        try {
            const response = makeResponse();
            await getRouteHandler('/save')({
                body: {
                    avatar_url: 'alice.png',
                    file_name: 'first',
                    chat: [
                        { chat_metadata: { integrity: 'clean' } },
                        { name: 'User', mes: 'Must not write the fallback projection' },
                    ],
                    force: false,
                    version: '0'.repeat(32), operationId: 'route-frozen',
                },
                user: { directories, profile: { handle: 'alice' } },
            }, response);

            expect(response.statusCode).toBe(503);
            expect(response.body).toEqual({
                error: 'canonical_chat_write_blocked',
                reason: 'canonical_storage_disabled',
            });
            expect(fs.readFileSync(chatPath, 'utf8')).toBe(initialPayload.map(line => JSON.stringify(line)).join('\n'));
        } finally {
            if (originalEnabledFlag === undefined) {
                delete process.env.EMBERDESK_FEATURES_STORAGE_CANONICALSQLITE_SLICES_CHATS_ENABLED;
            } else {
                process.env.EMBERDESK_FEATURES_STORAGE_CANONICALSQLITE_SLICES_CHATS_ENABLED = originalEnabledFlag;
            }
        }
    });

    test('returns a client error when /save includes an unregistered managed attachment path', async () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emberdesk-canonical-chat-route-'));
        roots.push(root);
        const directories = {
            root,
            storage: path.join(root, 'storage'),
            chats: path.join(root, 'chats'),
            groupChats: path.join(root, 'group chats'),
            backups: path.join(root, 'backups'),
        };
        for (const directory of Object.values(directories)) {
            fs.mkdirSync(directory, { recursive: true });
        }
        const chatDirectory = path.join(directories.chats, 'alice');
        fs.mkdirSync(chatDirectory, { recursive: true });
        const chatPath = path.join(chatDirectory, 'first.jsonl');
        const initialPayload = [
            { chat_metadata: { integrity: 'clean' } },
            { name: 'User', mes: 'Before' },
        ];
        fs.writeFileSync(chatPath, initialPayload.map(line => JSON.stringify(line)).join('\n'), 'utf8');

        const db = canonicalSqliteManager.open({
            handle: 'alice',
            directories,
            featureFlags: { enabled: true, strict: false },
        });
        runCanonicalMigrations(db);
        await runCanonicalChatShadowImport({
            handle: 'alice',
            directories,
            db,
            featureFlags: { enabled: true, shadowImport: true, strict: false },
        });
        await auditCanonicalChatShadowImport({ handle: 'alice', directories, db });

        const response = makeResponse();
        await getRouteHandler('/save')({
            body: {
                avatar_url: 'alice.png',
                file_name: 'first',
                chat: [
                    { chat_metadata: { integrity: 'clean' } },
                    { name: 'User', mes: 'Attachment', extra: { file: 'files/unregistered.txt' } },
                ],
                force: false,
                version: currentVersion(db), operationId: 'route-attachment',
            },
            user: { directories, profile: { handle: 'alice' } },
        }, response);

        expect(response.statusCode).toBe(400);
        expect(response.body).toEqual({
            error: 'canonical_chat_write_rejected',
            reason: 'unregistered_attachment',
            path: 'files/unregistered.txt',
        });
        expect(fs.readFileSync(chatPath, 'utf8')).toBe(initialPayload.map(line => JSON.stringify(line)).join('\n'));
    });
});

describe('chats projection off', () => {
    const PROJECTION_ENV = 'EMBERDESK_FEATURES_STORAGE_CANONICALSQLITE_SLICES_CHATS_PROJECTION';

    function makeDirectories() {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emberdesk-canonical-chat-off-'));
        roots.push(root);
        const directories = {
            root,
            storage: path.join(root, 'storage'),
            chats: path.join(root, 'chats'),
            groupChats: path.join(root, 'group chats'),
            backups: path.join(root, 'backups'),
        };
        for (const directory of Object.values(directories)) {
            fs.mkdirSync(directory, { recursive: true });
        }
        return directories;
    }

    async function seedCanonicalChat(directories, payload) {
        fs.mkdirSync(path.join(directories.chats, 'alice'), { recursive: true });
        const chatPath = path.join(directories.chats, 'alice', 'first.jsonl');
        fs.writeFileSync(chatPath, payload.map(line => JSON.stringify(line)).join('\n'), 'utf8');
        const db = canonicalSqliteManager.open({
            handle: 'alice',
            directories,
            featureFlags: { enabled: true, strict: false },
        });
        runCanonicalMigrations(db);
        await runCanonicalChatShadowImport({
            handle: 'alice',
            directories,
            db,
            featureFlags: { enabled: true, shadowImport: true, strict: false },
        });
        await auditCanonicalChatShadowImport({ handle: 'alice', directories, db, projection: 'off' });
        return { db, chatPath };
    }

    test('JSONL import explains an unregistered attachment without exposing its path', async () => {
        const directories = makeDirectories();
        const { db } = await seedCanonicalChat(directories, [{ chat_metadata: {} }, { mes: 'Before' }]);
        const user = { directories, profile: { handle: 'alice' } };
        const attachment = 'files/unregistered.txt';
        const upload = new File([
            '{"chat_metadata":{}}\n',
            JSON.stringify({ name: 'User', mes: 'Attachment', extra: { file: attachment } }),
        ], 'history.jsonl');
        const form = new FormData();
        for (const [key, value] of Object.entries({ file_type: 'jsonl', avatar_url: 'alice.png', character_name: 'Alice', user_name: 'User', avatar: upload })) {
            form.set(key, value);
        }
        const send = vi.fn(async (_url, { body }) => {
            const filename = 'attachment-upload.jsonl';
            fs.writeFileSync(path.join(directories.root, filename), await body.get('avatar').text());
            const response = makeResponse();
            await getRouteHandler('/import')({
                user, body: Object.fromEntries(body), file: { destination: directories.root, filename },
            }, response);
            expect(response.statusCode).toBe(400);
            expect(response.body).toMatchObject({ error: 'canonical_chat_write_rejected', reason: 'unregistered_attachment' });
            return Response.json(response.body, { status: response.statusCode });
        });
        const source = stripTypeScriptTypes(fs.readFileSync(new URL('../app/lib/chat/session-runtime.ts', import.meta.url), 'utf8'), { mode: 'strip' });
        const entry = source.match(/export (async function importCharacterChat\([\s\S]*?\n}\n)/)[1];
        const toastr = { error: vi.fn() };
        const t = (strings, ...values) => String.raw(strings, ...values);
        const importChat = new Function('fetch', 'getRequestHeaders', 'createChatImportOperation', 'toastr', 't', `return (${entry});`)(send, () => ({}), createChatImportOperation, toastr, t);
        expect(await importChat(form, { refresh: false })).toEqual([]);
        expect(send).toHaveBeenCalledTimes(1);
        expect(db.prepare('SELECT COUNT(*) AS count FROM chat_sessions').get().count).toBe(1);
        expect(toastr.error).toHaveBeenCalledWith(expect.stringContaining('A referenced attachment is missing from this account'), 'Chat import', expect.any(Object));
        expect(toastr.error.mock.calls[0][0]).not.toContain(attachment);
        const [message, , options] = toastr.error.mock.calls[0];
        expect(message).not.toMatch(/retry the same upload|other results may be unknown/);
        expect(options?.onclick).toBeUndefined();
        expect(options?.timeOut).not.toBe(0);
    });

    test('save, rename, delete, import and text replacement each write statistics only in their session transaction', async () => {
        process.env[PROJECTION_ENV] = 'off';
        try {
            const directories = makeDirectories();
            const { db } = await seedCanonicalChat(directories, [{ chat_metadata: {} }, { mes: 'before' }]);
            db.exec(`INSERT INTO characters (id, avatar_filename, internal_name, display_name, card_json, shallow_json, created_at_ms, updated_at_ms)
                VALUES ('alice-character', 'alice.png', 'alice', 'Alice', '{}', '{}', 1, 1);
                CREATE TABLE stats_write_probe (n INTEGER);
                INSERT INTO stats_write_probe VALUES (0);
                CREATE TRIGGER count_stats BEFORE INSERT ON character_chat_stats BEGIN UPDATE stats_write_probe SET n = n + 1; END;`);
            const user = { directories, profile: { handle: 'alice' } };
            const invoke = async (route, body, extra = {}) => {
                const response = makeResponse();
                await getRouteHandler(route)({ user, body: { avatar_url: 'alice.png', ...body }, ...extra }, response);
                expect(response.statusCode).toBe(200);
                expect(response.body.error).toBeUndefined();
            };
            const writes = () => db.prepare('SELECT n FROM stats_write_probe').get().n;
            await invoke('/save', { file_name: 'first', chat: [{ chat_metadata: {} }, { mes: 'saved' }], force: true, version: currentVersion(db), operationId: 'stats-save' });
            expect(writes()).toBe(1);
            await invoke('/rename', { original_file: 'first.jsonl', renamed_file: 'renamed.jsonl', version: currentVersion(db), operationId: 'stats-rename' });
            expect(writes()).toBe(2);
            const locator = { ownerType: 'character', ownerId: 'alice', sourcePath: 'chats/alice/renamed.jsonl' };
            expect(writeCanonicalChatForTextReplace({ user }, {
                db, locator, filePath: path.join(directories.chats, 'alice', 'renamed.jsonl'), cardName: 'alice', avatarUrl: 'alice.png',
                payload: [{ chat_metadata: {} }, { mes: 'replaced' }],
                version: currentVersion(db, 'renamed.jsonl'),
            }).ok).toBe(true);
            expect(writes()).toBe(3);
            await invoke('/delete', { chatfile: 'renamed.jsonl', version: currentVersion(db, 'renamed.jsonl'), operationId: 'stats-delete' });
            expect(writes()).toBe(4);
            expect(db.prepare('SELECT chat_count FROM character_chat_stats').get().chat_count).toBe(0);
            const filename = 'upload.jsonl';
            fs.writeFileSync(path.join(directories.root, filename), '{"chat_metadata":{}}\n{"mes":"imported"}');
            await invoke('/import', { file_type: 'jsonl', character_name: 'Alice', user_name: 'User', operationId: 'stats-import' }, { file: { destination: directories.root, filename } });
            expect(writes()).toBe(5);
            expect(db.prepare('SELECT chat_count FROM character_chat_stats').get().chat_count).toBe(1);
        } finally {
            delete process.env[PROJECTION_ENV];
        }
    });

    test('commits /save to canonical rows without writing the JSONL compatibility file', async () => {
        process.env[PROJECTION_ENV] = 'off';
        try {
            const directories = makeDirectories();
            const { db } = await seedCanonicalChat(directories, [
                { chat_metadata: { integrity: 'clean' } },
                { name: 'User', mes: 'Before' },
            ]);

            const nextPayload = [
                { chat_metadata: { integrity: 'clean', updated: true } },
                { name: 'User', mes: 'After' },
            ];
            const response = makeResponse();
            await getRouteHandler('/save')({
                body: {
                    avatar_url: 'alice.png',
                    file_name: 'first',
                    chat: nextPayload,
                    force: false,
                    version: currentVersion(db), operationId: 'projection-off-save',
                },
                user: { directories, profile: { handle: 'alice' } },
            }, response);

            expect(response.statusCode).toBe(200);
            expect(response.body).toEqual({ ok: true, version: expect.stringMatching(/^[0-9a-f]{32}$/) });
            expect(db.prepare('SELECT header_payload_json FROM chat_sessions WHERE owner_id = \'alice\'').get())
                .toEqual({ header_payload_json: JSON.stringify(nextPayload[0]) });
            // Canonical save replaces the stale projection file's authority entirely.
            expect(fs.readFileSync(path.join(directories.chats, 'alice', 'first.jsonl'), 'utf8'))
                .not.toContain('After');
        } finally {
            delete process.env[PROJECTION_ENV];
        }
    });

    test.each([false, true])('/save under projection off leaves a brand-new chat fileless (performance mode: %s)', async (perfMode) => {
        process.env[PROJECTION_ENV] = 'off';
        if (perfMode) {
            process.env.EMBERDESK_INTERACTION_PERF_MODE = '1';
            process.env.EMBERDESK_INTERACTION_PERF_CHAT_MTIME_MS = '1778371200000';
        }
        try {
            const directories = makeDirectories();
            const db = canonicalSqliteManager.open({
                handle: 'alice',
                directories,
                featureFlags: { enabled: true, strict: false },
            });
            runCanonicalMigrations(db);
            await runCanonicalChatShadowImport({
                handle: 'alice',
                directories,
                db,
                featureFlags: { enabled: true, shadowImport: true, strict: false },
            });
            await auditCanonicalChatShadowImport({ handle: 'alice', directories, db, projection: 'off' });

            const response = makeResponse();
            await getRouteHandler('/save')({
                body: {
                    avatar_url: 'alice.png',
                    file_name: 'fresh',
                    chat: [
                        { chat_metadata: { integrity: 'clean' } },
                        { name: 'Alice', mes: 'DB only' },
                    ],
                    force: false,
                    create: true, operationId: 'projection-off-create',
                },
                user: { directories, profile: { handle: 'alice' } },
            }, response);

            expect(response.statusCode).toBe(200);
            expect(db.prepare('SELECT COUNT(*) AS n FROM chat_sessions WHERE source_path = \'chats/alice/fresh.jsonl\'').get().n).toBe(1);
            expect(fs.existsSync(path.join(directories.chats, 'alice', 'fresh.jsonl'))).toBe(false);
        } finally {
            delete process.env[PROJECTION_ENV];
            if (perfMode) {
                delete process.env.EMBERDESK_INTERACTION_PERF_MODE;
                delete process.env.EMBERDESK_INTERACTION_PERF_CHAT_MTIME_MS;
            }
        }
    });

    test('canonical /rename preserves authority without creating a projection despite legacy sync', async () => {
        process.env[PROJECTION_ENV] = 'sync';
        try {
            const directories = makeDirectories();
            const { db } = await seedCanonicalChat(directories, [{ chat_metadata: {} }, { name: 'User', mes: 'authority' }]);
            fs.writeFileSync(path.join(directories.chats, 'alice', 'first.jsonl'), 'stale');
            const response = makeResponse();
            await getRouteHandler('/rename')({
                body: { avatar_url: 'alice.png', original_file: 'first.jsonl', renamed_file: 'renamed.jsonl', version: currentVersion(db), operationId: 'projection-sync-rename' },
                user: { directories, profile: { handle: 'alice' } },
            }, response);
            expect(response.statusCode).toBe(200);
            expect(fs.existsSync(path.join(directories.chats, 'alice', 'renamed.jsonl'))).toBe(false);
            const readResponse = makeResponse();
            await getRouteHandler('/get')({
                body: { avatar_url: 'alice.png', file_name: 'renamed' },
                user: { directories, profile: { handle: 'alice' } },
            }, readResponse);
            expect(readResponse.body).toContainEqual({ name: 'User', mes: 'authority' });
        } finally {
            delete process.env[PROJECTION_ENV];
        }
    });

    test('canonical /rename updates source_path and removes the stale file without writing a new one', async () => {
        process.env[PROJECTION_ENV] = 'off';
        try {
            const directories = makeDirectories();
            const { db } = await seedCanonicalChat(directories, [
                { chat_metadata: { integrity: 'clean' } },
                { name: 'User', mes: 'Before' },
            ]);

            const response = makeResponse();
            await getRouteHandler('/rename')({
                body: {
                    avatar_url: 'alice.png',
                    original_file: 'first.jsonl',
                    renamed_file: 'renamed.jsonl',
                    version: currentVersion(db), operationId: 'projection-off-rename',
                },
                user: { directories, profile: { handle: 'alice' } },
            }, response);

            expect(response.statusCode).toBe(200);
            expect(db.prepare('SELECT source_path FROM chat_sessions WHERE owner_id = \'alice\'').get())
                .toEqual({ source_path: 'chats/alice/renamed.jsonl' });
            expect(fs.existsSync(path.join(directories.chats, 'alice', 'first.jsonl'))).toBe(false);
            expect(fs.existsSync(path.join(directories.chats, 'alice', 'renamed.jsonl'))).toBe(false);
        } finally {
            delete process.env[PROJECTION_ENV];
        }
    });

    test('canonical /delete removes the session without requiring the JSONL file', async () => {
        process.env[PROJECTION_ENV] = 'off';
        try {
            const directories = makeDirectories();
            const { db } = await seedCanonicalChat(directories, [
                { chat_metadata: { integrity: 'clean' } },
                { name: 'User', mes: 'Before' },
            ]);
            fs.unlinkSync(path.join(directories.chats, 'alice', 'first.jsonl'));

            const response = makeResponse();
            await getRouteHandler('/delete')({
                body: {
                    avatar_url: 'alice.png',
                    chatfile: 'first.jsonl',
                    version: currentVersion(db), operationId: 'projection-off-delete',
                },
                user: { directories, profile: { handle: 'alice' } },
            }, response);

            expect(response.statusCode).toBe(200);
            expect(db.prepare('SELECT COUNT(*) AS n FROM chat_sessions WHERE owner_id = \'alice\'').get().n).toBe(0);
        } finally {
            delete process.env[PROJECTION_ENV];
        }
    });

    test('audit suppresses stale JSONL drift under projection off but blocks under sync', async () => {
        const directories = makeDirectories();
        const { db, chatPath } = await seedCanonicalChat(directories, [
            { chat_metadata: { integrity: 'clean' } },
            { name: 'User', mes: 'Before' },
        ]);
        fs.writeFileSync(chatPath, [
            JSON.stringify({ chat_metadata: { integrity: 'stale' } }),
            JSON.stringify({ name: 'User', mes: 'Stale edit' }),
        ].join('\n'), 'utf8');

        const offAudit = await auditCanonicalChatShadowImport({
            handle: 'alice', directories, db, projection: 'off',
        });
        expect(offAudit.blocking).toBe(false);
        expect(offAudit.entries).toEqual(expect.arrayContaining([
            expect.objectContaining({
                status: 'drift',
                drift_types: ['payload_drift'],
                details: expect.objectContaining({ suppressed: true }),
            }),
        ]));

        const syncAudit = await auditCanonicalChatShadowImport({
            handle: 'alice', directories, db, projection: 'sync',
        });
        expect(syncAudit.blocking).toBe(true);
    });
});
