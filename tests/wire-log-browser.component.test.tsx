import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WireLogBrowser } from '../app/components/wire-log/WireLogBrowser';
import type { WireLogConfig, WireLogListEntry, WireLogRecord } from '../app/components/wire-log/types';

function jsonResponse(payload: unknown, status = 200): Response {
    return new Response(JSON.stringify(payload), {
        status,
        headers: { 'Content-Type': 'application/json' },
    });
}

function makeEntry(id: string, model = 'gpt-5.2'): WireLogListEntry {
    return {
        id,
        ts: '2026-12-22T03:00:00.000Z',
        status: 'completed',
        context: { model, chatId: 'chat-1', charName: 'Alice', type: 'normal' },
        request: { url: 'https://api.example/v1/chat/completions', messageCount: 2, toolCount: 0, bytes: 120 },
        response: { status: 200, streamed: false, durationMs: 42, bytes: 80 },
    };
}

function makeRecord(id: string, model = 'gpt-5.2'): WireLogRecord {
    return {
        id,
        ts: '2026-12-22T03:00:00.000Z',
        status: 'completed',
        context: { model, chatId: 'chat-1', charName: 'Alice', type: 'normal' },
        request: {
            url: 'https://api.example/v1/chat/completions',
            body: { messages: [{ role: 'user', content: `hello ${id}` }] },
            bytes: 120,
        },
        response: {
            status: 200,
            streamed: false,
            durationMs: 42,
            bytes: 80,
            body: { choices: [{ message: { role: 'assistant', content: `reply ${id}` } }] },
        },
    };
}

describe('WireLogBrowser (TanStack Query)', () => {
    let container: HTMLDivElement;
    let root: Root;
    let queryClient: QueryClient;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        queryClient = new QueryClient({
            defaultOptions: {
                queries: { retry: false },
                mutations: { retry: false },
            },
        });
    });

    afterEach(() => {
        root.unmount();
        container.remove();
        queryClient.clear();
        vi.restoreAllMocks();
    });

    it('loads list/config, toggles tracing, clears failed delete error on selection change, and deletes cleanly', async () => {
        let entries = [makeEntry('wl_1'), makeEntry('wl_2')];
        let config: WireLogConfig = {
            enabled: true,
            captureBody: true,
            retentionDays: 7,
            maxFileBytes: 10 * 1024 * 1024,
            persisted: true,
        };
        let failFirstDelete = true;
        const onConfigChange = vi.fn();

        vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
            const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
            const method = (init?.method ?? 'GET').toUpperCase();

            if (url === '/csrf-token') {
                return jsonResponse({ token: 'csrf-test-token' });
            }
            if (url.startsWith('/api/wire-logs?')) {
                return jsonResponse(entries);
            }
            if (url === '/api/wire-logs/config' && method === 'GET') {
                return jsonResponse(config);
            }
            if (url === '/api/wire-logs/config' && method === 'POST') {
                const body = JSON.parse(String(init?.body ?? '{}')) as { enabled?: boolean };
                config = { ...config, enabled: Boolean(body.enabled) };
                return jsonResponse(config);
            }
            if (url === '/api/wire-logs/wl_1' && method === 'GET') {
                return jsonResponse(makeRecord('wl_1'));
            }
            if (url === '/api/wire-logs/wl_2' && method === 'GET') {
                return jsonResponse(makeRecord('wl_2'));
            }
            if (url === '/api/wire-logs/wl_1' && method === 'DELETE') {
                if (failFirstDelete) {
                    failFirstDelete = false;
                    return jsonResponse({ message: 'Simulated delete failure' }, 500);
                }
                entries = entries.filter(entry => entry.id !== 'wl_1');
                return jsonResponse({ deleted: true });
            }
            return jsonResponse({ message: `Unexpected ${method} ${url}` }, 404);
        });

        root.render(
            <QueryClientProvider client={queryClient}>
                <WireLogBrowser chatId="chat-1" onConfigChange={onConfigChange} />
            </QueryClientProvider>,
        );

        await vi.waitFor(() => {
            expect(container.querySelector('[data-wire-log-entry="wl_1"]')).not.toBeNull();
            expect(container.textContent).toContain('Tracing is on');
        });

        // Toggle tracing off and verify cache + callback sync.
        const toggleButton = Array.from(container.querySelectorAll('button')).find(button =>
            button.textContent?.includes('Turn tracing off'),
        );
        expect(toggleButton).toBeDefined();
        toggleButton!.click();

        await vi.waitFor(() => {
            expect(container.textContent).toContain('Tracing is off');
        });
        expect(onConfigChange).toHaveBeenCalledWith(expect.objectContaining({ enabled: false }));
        expect(queryClient.getQueryData(['wire-logs', 'config'])).toEqual(expect.objectContaining({ enabled: false }));

        // Select wl_1, fail delete, then switch to wl_2 and ensure delete error clears.
        container.querySelector<HTMLButtonElement>('[data-wire-log-entry="wl_1"]')!.click();
        await vi.waitFor(() => {
            expect(container.querySelector('[data-wire-log-detail="wl_1"]')).not.toBeNull();
        });

        const deleteButton = Array.from(container.querySelectorAll('button')).find(button =>
            button.textContent?.trim() === 'Delete',
        );
        expect(deleteButton).toBeDefined();
        deleteButton!.click();

        await vi.waitFor(() => {
            expect(container.querySelector('[role="alert"]')?.textContent).toContain('Simulated delete failure');
        });

        // Switching to wl_2 must reset the failed delete error and show wl_2 detail.
        container.querySelector<HTMLButtonElement>('[data-wire-log-entry="wl_2"]')!.click();
        await vi.waitFor(() => {
            expect(container.querySelector('[data-wire-log-detail="wl_2"]')).not.toBeNull();
            expect(container.querySelector('[role="alert"]')).toBeNull();
        });

        // Switch back to wl_1 and delete successfully.
        container.querySelector<HTMLButtonElement>('[data-wire-log-entry="wl_1"]')!.click();
        await vi.waitFor(() => {
            expect(container.querySelector('[data-wire-log-detail="wl_1"]')).not.toBeNull();
        });
        const deleteButtonRetry = Array.from(container.querySelectorAll('button')).find(button =>
            button.textContent?.trim() === 'Delete',
        );
        deleteButtonRetry!.click();

        await vi.waitFor(() => {
            expect(container.querySelector('[data-wire-log-entry="wl_1"]')).toBeNull();
            expect(container.querySelector('[data-wire-log-detail="wl_1"]')).toBeNull();
            expect(container.querySelector('[data-wire-log-entry="wl_2"]')).not.toBeNull();
        });
    });
});
