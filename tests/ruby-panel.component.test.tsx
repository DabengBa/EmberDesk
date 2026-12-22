import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { RubyPanelHost } from '../app/components/ruby/RubyPanel';
import { RubySwitch } from '../app/components/ruby/RubyCharacterInfo';

const originalFetch = globalThis.fetch;

function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
    });
}

async function waitFor(predicate: () => void, timeoutMs = 2500): Promise<void> {
    const start = Date.now();
    let lastError: unknown;
    while (Date.now() - start < timeoutMs) {
        try {
            predicate();
            return;
        } catch (error) {
            lastError = error;
            await new Promise(resolve => setTimeout(resolve, 20));
        }
    }
    throw lastError;
}

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('RubyPanel & RubySwitch (TanStack Query)', () => {
    let container: HTMLDivElement | null = null;
    let root: Root | null = null;

    afterEach(async () => {
        globalThis.fetch = originalFetch;
        if (root) {
            await act(async () => {
                root?.unmount();
            });
            root = null;
        }
        container?.remove();
        container = null;
    });

    test('RubyPanel executes actions via useMutation, updates query cache, and clears prior errors', async () => {
        const baseView = {
            available: true,
            enabled: true,
            allowed: true,
            global: true,
            model: 'gpt-5',
            presetId: 'main',
            presets: [{ id: 'main', name: 'Default' }],
            tasks: [{ id: 'report', name: 'Report', enabled: true, next: 3, last: 1, status: 'idle' }],
            running: false,
            book: '',
            history: [],
            results: [],
        };

        let currentView = baseView;
        let runAttempts = 0;
        const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
            const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
            if (url === '/api/chats/ruby') {
                const payload = JSON.parse(String(init?.body ?? '{}')) as { action?: string };
                if (payload.action === 'run') {
                    runAttempts++;
                    if (runAttempts === 1) {
                        return jsonResponse({ error: '模型调用失败' }, 500);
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
        globalThis.fetch = fetchMock as typeof fetch;

        const queryClient = new QueryClient({
            defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
        });
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        await act(async () => {
            root!.render(
                <QueryClientProvider client={queryClient}>
                    <RubyPanelHost />
                </QueryClientProvider>,
            );
        });

        await act(async () => {
            document.dispatchEvent(new CustomEvent('emberdesk:ruby-show', {
                detail: {
                    locator: { avatar_url: 'alice.png', file_name: 'chat-1' },
                    view: baseView,
                },
            }));
        });

        const dialog = container.querySelector('dialog');
        expect(dialog).not.toBeNull();
        expect(dialog?.textContent).toContain('分析已启用');

        // First manual run fails and displays alert
        const runButton = Array.from(dialog!.querySelectorAll('button')).find(b => b.textContent === '手动运行') as HTMLButtonElement;
        await act(async () => {
            runButton.click();
        });
        await waitFor(() => {
            expect(dialog?.querySelector('[role="alert"]')?.textContent).toContain('模型调用失败');
        });

        // Second manual run succeeds, clears alert, and updates cache
        await act(async () => {
            runButton.click();
        });
        await waitFor(() => {
            expect(dialog?.querySelector('[role="alert"]')).toBeNull();
            expect(dialog?.textContent).toContain('已更新');
        });

        // Pause updates view to paused
        const pauseButton = Array.from(dialog!.querySelectorAll('button')).find(b => b.textContent === '暂停') as HTMLButtonElement;
        await act(async () => {
            pauseButton.click();
        });
        await waitFor(() => {
            expect(dialog?.textContent).toContain('分析已暂停');
        });
    });

    test('RubySwitch loads preferences and toggles via useMutation', async () => {
        let enabled = false;
        const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
            const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
            if (url === '/api/chats/ruby/preferences') {
                const payload = JSON.parse(String(init?.body ?? '{}')) as { enabled?: boolean };
                if (typeof payload.enabled === 'boolean') {
                    enabled = payload.enabled;
                }
                return jsonResponse({ global: enabled, enabled });
            }
            return jsonResponse({ error: `Unexpected ${url}` }, 404);
        });
        globalThis.fetch = fetchMock as typeof fetch;

        const queryClient = new QueryClient({
            defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
        });
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        await act(async () => {
            root!.render(
                <QueryClientProvider client={queryClient}>
                    <RubySwitch />
                </QueryClientProvider>,
            );
        });

        await waitFor(() => {
            const checkbox = container?.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
            expect(checkbox).not.toBeNull();
            expect(checkbox?.checked).toBe(false);
        });

        const checkbox = container.querySelector('input[type="checkbox"]') as HTMLInputElement;
        await act(async () => {
            checkbox.click();
        });

        await waitFor(() => {
            expect((container?.querySelector('input[type="checkbox"]') as HTMLInputElement).checked).toBe(true);
        });
    });
});
