import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RubyPanelHost } from '../app/components/ruby/RubyPanel';
import { RubySwitch } from '../app/components/ruby/RubyCharacterInfo';
import { useSettingsDataQueries } from '../app/components/settings/useSettingsDataQueries';
import { useSetupModeQuery } from '../app/routes/-setup-page-parts';

function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
    });
}

function makeBaseView() {
    return {
        available: true,
        enabled: true,
        allowed: true,
        global: true,
        model: 'gpt-5',
        presetId: 'main',
        presets: [{ id: 'main', name: 'Default' }, { id: 'alt', name: 'Alt' }],
        tasks: [{ id: 'report', name: 'Report', enabled: true, next: 3, last: 1, status: 'idle' }],
        running: false,
        book: '',
        history: [],
        results: [],
    };
}

describe('RubyPanel, RubySwitch & query AbortSignal hygiene (TanStack Query)', () => {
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

    afterEach(async () => {
        root.unmount();
        container.remove();
        await queryClient.cancelQueries();
        queryClient.clear();
        vi.restoreAllMocks();
    });

    it('RubyPanel handles non-JSON errors, guards synchronous double-clicks, updates cache without extra status refetch, and forwards AbortSignal', async () => {
        const baseView = makeBaseView();
        let currentView = baseView;
        let runAttempts = 0;
        let statusCalls = 0;
        const statusSignals: Array<AbortSignal | null | undefined> = [];
        let releaseDeferredRun: (() => void) | null = null;

        vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
            const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
            if (url === '/api/chats/ruby') {
                expect(init?.method).toBe('POST');
                const payload = JSON.parse(String(init?.body ?? '{}')) as {
                    avatar_url?: string;
                    file_name?: string;
                    action?: string;
                    taskId?: string;
                };
                expect(payload.avatar_url).toBe('alice.png');
                expect(payload.file_name).toBe('chat-1');

                if (payload.action === 'status') {
                    statusCalls++;
                    statusSignals.push(init?.signal);
                    return jsonResponse(currentView);
                }
                if (payload.action === 'run') {
                    expect(payload.taskId).toBe('report');
                    runAttempts++;
                    if (runAttempts === 1) {
                        return new Response('<html>Bad Gateway</html>', { status: 502, headers: { 'Content-Type': 'text/html' } });
                    }
                    if (runAttempts === 2) {
                        await new Promise<void>(resolve => { releaseDeferredRun = resolve; });
                    }
                    currentView = {
                        ...currentView,
                        tasks: [{ ...currentView.tasks[0], status: 'updated' }],
                    };
                    return jsonResponse(currentView);
                }
                if (payload.action === 'pause') {
                    currentView = { ...currentView, enabled: false };
                    return jsonResponse(currentView);
                }
                return jsonResponse(currentView);
            }
            return jsonResponse({ error: `Unexpected ${url}` }, 404);
        });

        root.render(
            <QueryClientProvider client={queryClient}>
                <RubyPanelHost />
            </QueryClientProvider>,
        );

        await vi.waitFor(() => {
            document.dispatchEvent(new CustomEvent('emberdesk:ruby-show', {
                detail: {
                    locator: { avatar_url: 'alice.png', file_name: 'chat-1' },
                    view: baseView,
                },
            }));
            expect(container.querySelector('dialog')).not.toBeNull();
        });

        const dialog = container.querySelector('dialog');
        expect(dialog).not.toBeNull();
        expect(dialog?.textContent).toContain('分析已启用');

        // 1. Non-JSON 502 response surfaces HTTP 502 instead of JSON SyntaxError
        const runButton = Array.from(dialog!.querySelectorAll('button')).find(b => b.textContent === '手动运行');
        expect(runButton).toBeDefined();
        runButton!.click();
        await vi.waitFor(() => {
            expect(dialog?.querySelector('[role="alert"]')?.textContent).toContain('HTTP 502');
        });

        // 2. Synchronous double-click while in flight only dispatches 1 request (busyRef guard)
        const statusCallsBeforeSuccess = statusCalls;
        runButton!.click();
        runButton!.click();
        await vi.waitFor(() => {
            expect(releaseDeferredRun).not.toBeNull();
        });
        expect(runAttempts).toBe(2);

        // Release deferred run -> alert clears, cache updates without triggering extra status refetch
        releaseDeferredRun!();
        await vi.waitFor(() => {
            expect(dialog?.querySelector('[role="alert"]')).toBeNull();
            expect(dialog?.textContent).toContain('已更新');
        });
        expect(statusCalls).toBe(statusCallsBeforeSuccess);

        // 3. Explicit invalidation triggers status query with AbortSignal
        await queryClient.invalidateQueries({ queryKey: ['ruby', { avatar_url: 'alice.png', file_name: 'chat-1' }] });
        await vi.waitFor(() => {
            expect(statusSignals.length).toBeGreaterThan(0);
        });
        expect(statusSignals.at(-1)).toBeInstanceOf(AbortSignal);

        // 4. Pause action updates view to paused
        const pauseButton = Array.from(dialog!.querySelectorAll('button')).find(b => b.textContent === '暂停');
        expect(pauseButton).toBeDefined();
        pauseButton!.click();
        await vi.waitFor(() => {
            expect(dialog?.textContent).toContain('分析已暂停');
        });
    });

    it('RubySwitch forwards AbortSignal on query and toggles via useMutation', async () => {
        let enabled = false;
        const querySignals: Array<AbortSignal | null | undefined> = [];
        const togglePayloads: Array<{ enabled?: boolean }> = [];

        vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
            const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
            if (url === '/api/chats/ruby/preferences') {
                expect(init?.method).toBe('POST');
                const payload = JSON.parse(String(init?.body ?? '{}')) as { enabled?: boolean };
                if (typeof payload.enabled === 'boolean') {
                    enabled = payload.enabled;
                    togglePayloads.push(payload);
                } else {
                    querySignals.push(init?.signal);
                }
                return jsonResponse({ global: enabled, enabled });
            }
            return jsonResponse({ error: `Unexpected ${url}` }, 404);
        });

        root.render(
            <QueryClientProvider client={queryClient}>
                <RubySwitch />
            </QueryClientProvider>,
        );

        await vi.waitFor(() => {
            const checkbox = container.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
            expect(checkbox).not.toBeNull();
            expect(checkbox?.checked).toBe(false);
        });
        expect(querySignals[0]).toBeInstanceOf(AbortSignal);

        const checkbox = container.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
        expect(checkbox).not.toBeNull();
        checkbox!.click();

        await vi.waitFor(() => {
            expect((container.querySelector('input[type="checkbox"]') as HTMLInputElement).checked).toBe(true);
        });
        expect(togglePayloads).toEqual([{ enabled: true }]);
    });

    it('useSetupModeQuery rethrows abort cancellation and useSettingsDataQueries forwards AbortSignal', async () => {
        const seenSignals = new Map<string, AbortSignal | null | undefined>();

        vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
            const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
            seenSignals.set(url, init?.signal);
            if (url === '/api/users/setup-mode') {
                return new Promise<Response>((_resolve, reject) => {
                    init?.signal?.addEventListener('abort', () => {
                        reject(new Error('custom abort reason'));
                    });
                });
            }
            if (url === '/api/settings/get') return jsonResponse({ openai_setting_names: [] });
            if (url === '/api/secrets/read') return jsonResponse({});
            return jsonResponse({ error: `Unexpected ${url}` }, 404);
        });

        function Harness() {
            const setupMode = useSetupModeQuery();
            const { settingsQuery, secretsQuery } = useSettingsDataQueries(async () => 'csrf-ok');
            return (
                <div>
                    <span data-testid="setup-error">{setupMode.error ? setupMode.error.message : 'none'}</span>
                    <span data-testid="settings-status">{settingsQuery.status}:{secretsQuery.status}</span>
                </div>
            );
        }

        root.render(
            <QueryClientProvider client={queryClient}>
                <Harness />
            </QueryClientProvider>,
        );

        await vi.waitFor(() => {
            expect(container.querySelector('[data-testid="settings-status"]')?.textContent).toBe('success:success');
            expect(seenSignals.get('/api/users/setup-mode')).toBeInstanceOf(AbortSignal);
        });

        expect(seenSignals.get('/api/settings/get')).toBeInstanceOf(AbortSignal);
        expect(seenSignals.get('/api/secrets/read')).toBeInstanceOf(AbortSignal);

        // Cancel in-flight setup-mode query -> abort must not be wrapped into MessageError
        await queryClient.cancelQueries({ queryKey: ['setup', 'mode'] });
        expect(seenSignals.get('/api/users/setup-mode')?.aborted).toBe(true);
        expect(container.querySelector('[data-testid="setup-error"]')?.textContent).toBe('none');
    });
});
