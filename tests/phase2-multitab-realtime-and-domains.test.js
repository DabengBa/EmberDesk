import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import { afterEach, describe, expect, jest, test } from '@jest/globals';

import { createCanonicalSqliteManager } from '../src/canonical-sqlite.ts';
import { runCanonicalMigrations } from '../src/canonical-sqlite-migrations.ts';
import {
    classifySettingsDomains,
    getCanonicalSettingsDocument,
    getCanonicalSettingsDomains,
    upsertCanonicalSettingsDocument,
    upsertCanonicalSettingsDomain,
} from '../src/endpoints/settings-store.ts';
import {
    getRequestSourceTabId,
    getWorkspaceSubscriberCount,
    publishWorkspaceEvent,
    router as workspaceEventsRouter,
} from '../src/endpoints/workspace-events.ts';
import { settingsChanges } from '../public/scripts/settings-document-changes.js';
import { createRuntimeSettingsPersistence } from '../app/lib/settings/runtime-settings-persistence.js';
import { createSettingsWriteOwner } from '../app/lib/settings-write-owner.ts';
import { createWorkspaceRealtimeClient } from '../public/scripts/workspace-realtime.js';
import { createSessionScopeController, isWorkspaceAbortError } from '../public/scripts/workspace-session-scope.js';

const tempRoots = [];
const managers = [];

function openMigratedDb() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emberdesk-phase2-settings-'));
    tempRoots.push(root);
    const manager = createCanonicalSqliteManager();
    managers.push(manager);
    const db = manager.open({
        handle: 'alice',
        directories: { root, storage: path.join(root, 'storage'), backups: path.join(root, 'backups') },
        featureFlags: { enabled: true, strict: false },
    });
    const status = runCanonicalMigrations(db);
    expect(status.ok).toBe(true);
    return db;
}

afterEach(() => {
    for (const manager of managers.splice(0)) {
        manager.dispose();
    }
    for (const root of tempRoots.splice(0)) {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

describe('phase 2 domain-scoped settings store', () => {
    test('disjoint domains save concurrently without 409 while stale same-domain writes conflict', () => {
        const db = openMigratedDb();
        const seeded = upsertCanonicalSettingsDocument(db, {
            userId: 'alice',
            expectedRevision: 0,
            payload: {
                oai_settings: { openai_model: 'gpt-4o-mini' },
                amount_gen: 120,
                max_context: 4096,
                main_api: 'openai',
                feature_settings: { regex: [] },
                tags: ['initial'],
                tag_map: {},
                custom_flag: true,
            },
        });
        expect(seeded.ok).toBe(true);
        const initialRevs = getCanonicalSettingsDomains(db, { userId: 'alice' });
        expect(initialRevs).toEqual({
            provider_oai: 1,
            ui_prefs: 1,
            world_info: 1,
            features: 1,
            tags: 1,
            core: 1,
        });

        const oaiWrite = upsertCanonicalSettingsDomain(db, {
            userId: 'alice',
            domain: 'provider_oai',
            expectedDomainRevision: initialRevs.provider_oai,
            payload: { oai_settings: { openai_model: 'gpt-4.1' } },
        });
        expect(oaiWrite.ok).toBe(true);
        if (!oaiWrite.ok) throw new Error('expected oaiWrite ok');
        expect(oaiWrite.domainRevision).toBe(2);
        expect(oaiWrite.domainRevisions.tags).toBe(1);

        // Concurrent save on `tags` using its still-current domain revision 1 succeeds even though global revision bumped.
        const tagsWrite = upsertCanonicalSettingsDomain(db, {
            userId: 'alice',
            domain: 'tags',
            expectedDomainRevision: initialRevs.tags,
            payload: { tags: ['alpha', 'beta'] },
        });
        expect(tagsWrite.ok).toBe(true);
        if (!tagsWrite.ok) throw new Error('expected tagsWrite ok');
        expect(tagsWrite.domainRevision).toBe(2);

        // Stale write to `provider_oai` using revision 1 conflicts cleanly.
        const staleOaiWrite = upsertCanonicalSettingsDomain(db, {
            userId: 'alice',
            domain: 'provider_oai',
            expectedDomainRevision: 1,
            payload: { oai_settings: { openai_model: 'stale-model' } },
        });
        expect(staleOaiWrite).toEqual(expect.objectContaining({
            ok: false,
            conflict: true,
            domain: 'provider_oai',
            currentDomainRevision: 2,
        }));

        const finalDoc = getCanonicalSettingsDocument(db, { userId: 'alice' });
        expect(finalDoc.payload).toMatchObject({
            oai_settings: { openai_model: 'gpt-4.1' },
            tags: ['alpha', 'beta'],
            amount_gen: 120,
            custom_flag: true,
        });
    });

    test('upsertCanonicalSettingsDocument only increments changed domains', () => {
        const db = openMigratedDb();
        upsertCanonicalSettingsDocument(db, {
            userId: 'alice',
            expectedRevision: 0,
            payload: { oai_settings: { openai_model: 'm1' }, tags: ['t1'], feature_settings: { a: 1 } },
        });
        const updated = upsertCanonicalSettingsDocument(db, {
            userId: 'alice',
            expectedRevision: 1,
            payload: { oai_settings: { openai_model: 'm1' }, tags: ['t1', 't2'], feature_settings: { a: 1 } },
        });
        expect(updated.ok).toBe(true);
        if (!updated.ok) throw new Error('expected updated ok');
        expect(updated.changedDomains).toEqual(['tags']);
        expect(updated.domainRevisions).toMatchObject({
            provider_oai: 1,
            tags: 2,
            features: 1,
        });
        expect(classifySettingsDomains(updated.payload).tags).toEqual({ tags: ['t1', 't2'] });
    });
});

describe('phase 2 workspace-events SSE endpoint', () => {
    test('delivers retry, connected, and user-scoped events and cleans up on close', async () => {
        const app = express();
        app.use((req, _res, next) => {
            req.user = { profile: { handle: String(req.headers['x-test-user'] ?? 'alice') } };
            next();
        });
        app.use('/api/workspace', workspaceEventsRouter);

        const server = http.createServer(app);
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        const port = server.address().port;

        const controller = new AbortController();
        try {
            const response = await fetch(`http://127.0.0.1:${port}/api/workspace/events`, {
                headers: { 'x-test-user': 'alice' },
                signal: controller.signal,
            });
            expect(response.status).toBe(200);
            expect(getWorkspaceSubscriberCount('alice')).toBe(1);

            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            const firstChunk = await reader.read();
            const firstText = decoder.decode(firstChunk.value);
            expect(firstText).toContain('retry: 2000');
            expect(firstText).toContain('event: connected');

            publishWorkspaceEvent('bob', { type: 'settings.updated', revision: 99 });
            publishWorkspaceEvent('alice', { type: 'chat.updated', avatar: 'a.png', chat: 'c1', version: 'v1', sourceTabId: 'tab-a' });

            const secondChunk = await reader.read();
            const secondText = decoder.decode(secondChunk.value);
            expect(secondText).toContain('event: chat.updated');
            expect(secondText).toContain('"version":"v1"');
            expect(secondText).not.toContain('event: settings.updated');

            expect(getRequestSourceTabId({ get: k => (k === 'x-tab-id' ? ' tab-123 ' : undefined), body: {} })).toBe('tab-123');
        } finally {
            controller.abort();
            await new Promise(resolve => setTimeout(resolve, 25));
            await new Promise(resolve => server.close(resolve));
        }
        expect(getWorkspaceSubscriberCount('alice')).toBe(0);
    });
});

describe('phase 2 client realtime, session scope, and runtime sync', () => {
    test('workspace-realtime ignores own sourceTabId, deduplicates BroadcastChannel + SSE, and reconnects on close/watchdog', async () => {
        jest.useFakeTimers();
        try {
            const received = [];
            const sources = [];
            let channelInstance = null;

            const client = createWorkspaceRealtimeClient({
                tabId: 'tab-self',
                createEventSource: () => {
                    const listeners = new Map();
                    const es = {
                        readyState: 1,
                        addEventListener: (name, fn) => {
                            if (!listeners.has(name)) listeners.set(name, []);
                            listeners.get(name).push(fn);
                        },
                        emit: (name, data) => {
                            for (const fn of listeners.get(name) ?? []) fn({ data: JSON.stringify(data) });
                        },
                        close: jest.fn(),
                    };
                    sources.push(es);
                    return es;
                },
                createBroadcastChannel: () => {
                    const listeners = [];
                    channelInstance = {
                        addEventListener: (_type, fn) => listeners.push(fn),
                        postMessage: jest.fn(),
                        deliverRemote: data => listeners.forEach(fn => fn({ data })),
                        close: jest.fn(),
                    };
                    return channelInstance;
                },
                onEvent: event => received.push(event),
                pingTimeoutMs: 5000,
                backoffMs: [100, 200],
            });

            client.start();
            expect(sources).toHaveLength(1);
            sources[0].emit('connected', { ok: true });

            // Self-tab echo ignored
            sources[0].emit('settings.updated', { revision: 2, sourceTabId: 'tab-self' });
            channelInstance.deliverRemote({ type: 'settings.updated', revision: 2, sourceTabId: 'tab-self' });
            expect(received).toHaveLength(0);

            // Cross-tab BroadcastChannel + SSE echo delivered once
            channelInstance.deliverRemote({ type: 'chat.updated', avatar: 'a.png', chat: 'c1', version: 'v2', sourceTabId: 'tab-other' });
            sources[0].emit('chat.updated', { avatar: 'a.png', chat: 'c1', version: 'v2', sourceTabId: 'tab-other' });
            expect(received).toHaveLength(1);
            expect(received[0]).toMatchObject({ type: 'chat.updated', version: 'v2' });

            // Watchdog expiry triggers close + backoff reconnect
            await jest.advanceTimersByTimeAsync(5200);
            expect(sources[0].close).toHaveBeenCalled();
            expect(sources).toHaveLength(2);

            // EventSource CLOSED error triggers reconnect (attempt=1 -> 200ms)
            sources[1].readyState = 2;
            sources[1].emit('error', {});
            await jest.advanceTimersByTimeAsync(250);
            expect(sources).toHaveLength(3);

            client.stop();
        } finally {
            jest.useRealTimers();
        }
    });

    test('createSessionScopeController aborts previous scope on switch and identifies abort errors', () => {
        const controller = createSessionScopeController();
        const first = controller.beginScope({ kind: 'character', id: '0' });
        expect(first.isCurrent()).toBe(true);
        expect(first.signal.aborted).toBe(false);

        const second = controller.beginScope({ kind: 'character', id: '1' });
        expect(first.isCurrent()).toBe(false);
        expect(first.signal.aborted).toBe(true);
        expect(isWorkspaceAbortError(first.signal.reason)).toBe(true);
        expect(second.isCurrent()).toBe(true);
    });

    test('settingsChanges ignores active_character and syncRemoteCanonical avoids disjoint 409 while catching same-field conflict', async () => {
        expect(settingsChanges({ active_character: 'alice.png', tags: [] }, { active_character: 'bob.png', tags: [] })).toEqual([]);

        const live = { amount: 80, model: 'orig', active: 'alice.png' };
        let revision = 2;
        const conflict = createSettingsWriteOwner();
        const post = jest.fn(async () => ({ ok: true, json: async () => ({ result: 'ok', settings_revision: 4 }) }));
        const service = createRuntimeSettingsPersistence({
            conflict,
            isReady: () => true,
            schedule: () => {},
            isResponseCustomized: () => false,
            restoreResponse: () => {},
            version: () => '1',
            ensureVersion: async () => {},
            persistedCurrentVersion: () => '1',
            accountStorage: () => ({}),
            activeCharacter: () => live.active,
            amountGen: () => live.amount,
            maxContext: () => 2048,
            mainApi: () => 'openai',
            worldInfoSettings: () => ({}),
            powerUser: () => ({}),
            featureSettings: () => ({}),
            tags: () => [],
            tagMap: () => ({}),
            oaiSettings: () => ({ openai_model: live.model }),
            background: () => ({}),
            getRevision: () => revision,
            setRevision: value => { revision = value; },
            setDocument: () => {},
            beginSnapshot: () => 'tok',
            finishSnapshot: () => {},
            compress: async req => req,
            headers: () => ({}),
            post,
            applyResolution: () => {},
            onConflict: () => {},
            onError: () => {},
            emitUpdated: async () => {},
        });

        const { settings_revision, ...doc } = service.buildRuntimeSettingsPayload();
        service.initialize(doc, settings_revision);

        // Remote tab updated oai_settings.openai_model -> syncRemoteCanonical advances baseline without touching `known`
        expect(service.syncRemoteCanonical({
            ...doc,
            oai_settings: { openai_model: 'remote-model' },
        }, 3)).toBe(true);

        // Disjoint edit (`amount_gen`) commits directly at revision 3 -> 4 without any 409!
        live.amount = 150;
        await service.saveSettings(0, { strict: true });
        expect(post).toHaveBeenCalledTimes(1);
        expect(JSON.parse(post.mock.calls[0][0].body)).toMatchObject({
            settings_revision: 3,
            amount_gen: 150,
            oai_settings: { openai_model: 'remote-model' },
        });

        // Same-field overlap: remote advances openai_model -> local also changes openai_model -> conflict detected
        expect(service.syncRemoteCanonical({
            ...doc,
            amount_gen: 150,
            oai_settings: { openai_model: 'remote-override' },
        }, 5)).toBe(true);
        live.model = 'local-override';
        await expect(service.saveSettings(0, { strict: true })).rejects.toThrow('revision conflict');
    });
});
