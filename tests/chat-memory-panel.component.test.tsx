import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { ChatMemoryPanel } from '../app/components/chat-memory/ChatMemoryPanel';
import type { ChatMemoryView } from '../app/components/chat-memory/types';

const baseSettings = {
    enabled: true,
    keepTurns: 5,
    maxTokens: 400,
    role: 'system' as const,
    prompt: '总结关键事实',
    wrap: '{{summary}}',
};

describe('ChatMemoryPanel (Vitest Browser Mode)', () => {
    let container: HTMLDivElement;
    let opener: HTMLButtonElement;
    let panelHost: HTMLDivElement;
    let root: Root;
    let panelTest: {
        calls: unknown[];
        setFailure: (value: boolean) => void;
        listenerCount: () => number;
        switchChat: () => void;
        forceSwitchChat: () => void;
        setThrow: () => void;
        setHold: () => void;
        release: () => void;
    };

    beforeEach(async () => {
        container = document.createElement('div');
        opener = document.createElement('button');
        opener.id = 'opener';
        opener.type = 'button';
        opener.textContent = '打开记忆';
        panelHost = document.createElement('div');
        container.append(opener, panelHost);
        document.body.appendChild(container);

        let view: ChatMemoryView | null = {
            settings: baseSettings,
            globalSettings: baseSettings,
            overrides: { keepTurns: 5 },
            history: [{ at: 1793098000000, action: 'regenerate', turnKey: 'turn-1', status: 'failed', error: 'save_failed' }],
            turns: [
                { key: 'turn-1', index: 0, pinned: false, eligible: true, status: 'failed', summary: { text: '旧摘要 <b>只读</b>', status: 'failed' }, running: false },
                { key: 'turn-2', index: 1, pinned: false, eligible: false, status: null, summary: null, running: false },
            ],
            stats: { totalTurns: 2, verbatimTurns: 2, summarizedTurns: 0 },
            queueDepth: 0,
            running: false,
        };
        const listeners = new Set<() => void>();
        const calls: unknown[] = [];
        let fail = true;
        let throwNext = false;
        let hold = false;
        let release: (() => void) | undefined;

        root = createRoot(panelHost);
        const bridge = {
            getView: () => view,
            subscribe: (listener: () => void) => {
                listeners.add(listener);
                return () => {
                    listeners.delete(listener);
                };
            },
            updateSettings: async (overrides: Record<string, unknown>) => {
                calls.push(['settings', overrides]);
                if (!fail && view) {
                    const next: Record<string, unknown> = { ...view.overrides, ...overrides };
                    for (const key of Object.keys(next)) {
                        if (next[key] === null) {
                            delete next[key];
                        }
                    }
                    view = {
                        ...view,
                        overrides: next as ChatMemoryView['overrides'],
                        settings: { ...baseSettings, ...next } as ChatMemoryView['settings'],
                    };
                    listeners.forEach(listener => listener());
                }
                return { ok: !fail, error: fail ? 'save_failed' : undefined };
            },
            regenerate: async (key: string) => {
                calls.push(['regenerate', key]);
                if (hold) {
                    await new Promise<void>(resolve => {
                        release = resolve;
                    });
                }
                if (throwNext) {
                    throwNext = false;
                    throw new Error('network_failure');
                }
                return { ok: !fail, error: fail ? 'save_failed' : undefined };
            },
            retry: async (key: string) => {
                calls.push(['retry', key]);
                return { ok: !fail, error: fail ? 'save_failed' : undefined };
            },
            setPinned: async (key: string, pinned: boolean) => {
                calls.push(['pin', key, pinned]);
                return { ok: true };
            },
            close: () => root.render(null),
            onDraftDiscarded: () => {
                const notice = document.createElement('p');
                notice.setAttribute('role', 'alert');
                notice.textContent = '会话已切换或面板已关闭，未应用的设置草稿已丢弃，未写入其他会话。';
                container.appendChild(notice);
            },
        };

        panelTest = {
            calls,
            setFailure: (value: boolean) => {
                fail = value;
            },
            listenerCount: () => listeners.size,
            switchChat: () => {
                view = null;
                listeners.forEach(listener => listener());
            },
            forceSwitchChat: () => {
                bridge.close();
                if (view) {
                    view = { ...view, settings: { ...baseSettings, keepTurns: 12 }, overrides: {}, history: [], turns: [] };
                }
            },
            setThrow: () => {
                throwNext = true;
            },
            setHold: () => {
                hold = true;
            },
            release: () => release?.(),
        };

        opener.onclick = () => root.render(<ChatMemoryPanel bridge={bridge} />);
        await page.getByRole('button', { name: '打开记忆' }).click();
    });

    afterEach(() => {
        vi.restoreAllMocks();
        root?.unmount();
        container?.remove();
    });

    it('numeric wheel creates and applies a bounded draft with one input event', async () => {
        panelTest.setFailure(false);
        await page.getByRole('button', { name: '设置', exact: true }).click();
        const input = page.getByLabelText('最近保留完整轮数');
        const wheelDelegate = (event: WheelEvent) => {
            const active = document.activeElement;
            if (!(active instanceof HTMLInputElement) || active.type !== 'number' || !active.hasAttribute('step') || active.dataset.workspaceNumeric === 'react' || event.target !== active) {
                return;
            }
            event.preventDefault();
            active.value = String(Math.max(Number(active.min), Number(active.value) + (event.deltaY < 0 ? 1 : -1) * Number(active.step)));
            active.dispatchEvent(new Event('input', { bubbles: true }));
        };
        document.addEventListener('wheel', wheelDelegate, { passive: false });
        try {
            let wheelInputs = 0;
            const inputEl = input.element() as HTMLInputElement;
            inputEl.addEventListener('input', () => {
                wheelInputs += 1;
            });
            inputEl.focus();
            inputEl.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true }));
            await expect.element(input).toHaveValue(6);
            await expect.element(page.getByRole('button', { name: '应用设置' })).toBeEnabled();
            expect(wheelInputs).toBe(1);
            await page.getByRole('button', { name: '应用设置' }).click();
            expect(panelTest.calls.at(-1)).toEqual(['settings', { keepTurns: 6 }]);
            await input.fill('1');
            inputEl.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true }));
            await expect.element(input).toHaveValue(1);
        } finally {
            document.removeEventListener('wheel', wheelDelegate);
        }
    });

    it('shows read-only summaries, eligibility and errors for stable-key actions', async () => {
        await expect.element(page.getByRole('dialog', { name: '对话记忆' })).toBeVisible();
        await expect.element(page.getByText('旧摘要 <b>只读</b>')).toBeVisible();
        expect(page.getByRole('button', { name: '重试' }).elements()).toHaveLength(1);
        await expect.element(page.getByRole('button', { name: '重新总结' }).nth(1)).toBeDisabled();
        await page.getByRole('button', { name: '重试' }).click();
        await expect.poll(() => page.getByRole('alert').query()?.textContent ?? '').toContain('未保存');
        expect(panelTest.calls).toEqual([['retry', 'turn-1']]);
        await page.getByRole('button', { name: '钉住原文' }).first().click();
        expect(panelTest.calls.at(-1)).toEqual(['pin', 'turn-1', true]);
    });

    it('distinguishes inheritance from equal overrides and resets with null', async () => {
        await page.getByRole('button', { name: '设置', exact: true }).click();
        await expect.element(page.getByLabelText('最近保留完整轮数')).toHaveValue(5);
        const row = page.getByTestId('setting-keepTurns');
        await expect.poll(() => row.query()?.textContent ?? '').toContain('当前会话覆盖');
        await row.getByRole('button', { name: '恢复默认' }).click();
        await expect.poll(() => page.getByRole('alert').query()?.textContent ?? '').toContain('未保存');
        expect(panelTest.calls.at(-1)).toEqual(['settings', { keepTurns: null }]);
        await page.getByLabelText('最近保留完整轮数').fill('8');
        await page.getByRole('button', { name: '应用设置' }).click();
        expect(panelTest.calls.at(-1)).toEqual(['settings', { keepTurns: 8 }]);
        await page.getByRole('button', { name: '历史', exact: true }).click();
        await expect.element(page.getByText('save_failed', { exact: false }).first()).toBeVisible();
    });

    it('closes on Escape, backdrop and chat teardown, restores focus and unsubscribes', async () => {
        await userEvent.keyboard('{Escape}');
        await expect.poll(() => page.getByRole('dialog').query()).toBeNull();
        await expect.element(page.getByRole('button', { name: '打开记忆' })).toHaveFocus();
        expect(panelTest.listenerCount()).toBe(0);

        await page.getByRole('button', { name: '打开记忆' }).click();
        await expect.element(page.getByRole('dialog')).toBeVisible();
        await page.getByRole('dialog').click({ position: { x: 2, y: 2 } });
        await expect.poll(() => page.getByRole('dialog').query()).toBeNull();

        await page.getByRole('button', { name: '打开记忆' }).click();
        await expect.element(page.getByRole('dialog')).toBeVisible();
        panelTest.switchChat();
        await expect.poll(() => page.getByRole('dialog').query()).toBeNull();
        expect(panelTest.listenerCount()).toBe(0);
    });

    it('fits narrow viewports and keeps keyboard focus inside', async () => {
        await page.viewport(390, 844);
        try {
            const dialog = page.getByRole('dialog');
            await expect.element(dialog).toBeVisible();
            expect(dialog.element().scrollWidth <= dialog.element().clientWidth).toBe(true);
            (page.getByRole('button', { name: '关闭对话记忆' }).element() as HTMLElement).focus();
            await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
            expect(dialog.element().contains(document.activeElement)).toBe(true);
            await page.getByRole('button', { name: '设置', exact: true }).click();
            expect(dialog.element().scrollWidth <= dialog.element().clientWidth).toBe(true);
        } finally {
            await page.viewport(1280, 720);
        }
    });

    it('applies enabled overrides, resets inheritance and never announces unproven save success', async () => {
        panelTest.setFailure(false);
        await page.getByRole('button', { name: '设置', exact: true }).click();
        await page.getByLabelText('历史会话总结', { exact: true }).click();
        await page.getByRole('button', { name: '应用设置' }).click();
        expect(panelTest.calls.at(-1)).toEqual(['settings', { enabled: false }]);
        await expect.element(page.getByText('记忆已关闭', { exact: false })).toBeVisible();
        await expect.poll(() => page.getByTestId('setting-enabled').query()?.textContent ?? '').toContain('当前会话覆盖');
        await page.getByTestId('setting-keepTurns').getByRole('button', { name: '恢复默认' }).click();
        await expect.poll(() => page.getByTestId('setting-keepTurns').query()?.textContent ?? '').toContain('继承全局设置');
        expect(page.getByText('保存成功', { exact: false }).query()).toBeNull();
    });

    it('shows thrown errors without inventing a persistence outcome', async () => {
        panelTest.setThrow();
        await page.getByRole('button', { name: '重新总结' }).first().click();
        await expect.poll(() => page.getByRole('alert').query()?.textContent ?? '').toContain('network_failure');
        expect(page.getByRole('alert').query()?.textContent ?? '').not.toContain('未保存');
        expect(panelTest.calls.at(-1)).toEqual(['regenerate', 'turn-1']);
    });

    it('blocks duplicate actions while waiting and safely closes an active operation', async () => {
        panelTest.setHold();
        await page.getByRole('button', { name: '重新总结' }).first().click();
        await expect.poll(() => page.getByRole('status').filter({ hasText: '正在处理' }).query()?.textContent ?? '').toContain('正在处理');
        await expect.element(page.getByRole('button', { name: '重试' })).toBeDisabled();
        await expect.element(page.getByRole('button', { name: '钉住原文' }).first()).toBeDisabled();
        await page.getByRole('button', { name: '关闭对话记忆' }).click();
        panelTest.release();
        await expect.poll(() => page.getByRole('dialog').query()).toBeNull();
        expect(panelTest.listenerCount()).toBe(0);
    });

    it('resetting one field keeps all other unapplied edits', async () => {
        panelTest.setFailure(false);
        await page.getByRole('button', { name: '设置', exact: true }).click();
        await page.getByLabelText('最近保留完整轮数').fill('8');
        await page.getByLabelText('每轮摘要最大输出 Token').fill('700');
        await page.getByLabelText('总结提示词', { exact: true }).fill('尚未应用的提示词');
        await page.getByTestId('setting-keepTurns').getByRole('button', { name: '恢复默认' }).click();
        await expect.element(page.getByLabelText('最近保留完整轮数')).toHaveValue(5);
        await expect.element(page.getByLabelText('每轮摘要最大输出 Token')).toHaveValue(700);
        await expect.element(page.getByLabelText('总结提示词', { exact: true })).toHaveValue('尚未应用的提示词');
        await page.getByRole('button', { name: '应用设置' }).click();
        expect(panelTest.calls.at(-1)).toEqual(['settings', { maxTokens: 700, prompt: '尚未应用的提示词' }]);
    });

    for (const method of ['button', 'Escape', 'backdrop'] as const) {
        it(`dirty close via ${method} asks before discarding and cancellation keeps the draft`, async () => {
            await page.getByRole('button', { name: '设置', exact: true }).click();
            await page.getByLabelText('最近保留完整轮数').fill('8');
            const close = async () => {
                if (method === 'button') {
                    await page.getByRole('button', { name: '关闭对话记忆' }).click();
                } else if (method === 'Escape') {
                    await userEvent.keyboard('{Escape}');
                } else {
                    await page.getByRole('dialog').click({ position: { x: 2, y: 2 } });
                }
            };
            const messages: string[] = [];
            const confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(message => {
                messages.push(String(message ?? ''));
                return false;
            });
            await close();
            expect(messages).toHaveLength(1);
            expect(messages[0]).toContain('尚未应用');
            await expect.element(page.getByRole('dialog', { name: '对话记忆' })).toBeVisible();
            await expect.element(page.getByLabelText('最近保留完整轮数')).toHaveValue(8);
            expect(panelTest.calls).toEqual([]);

            confirmSpy.mockImplementationOnce(() => true);
            await close();
            await expect.poll(() => page.getByRole('dialog').query()).toBeNull();
            await expect.element(page.getByRole('button', { name: '打开记忆' })).toHaveFocus();
            expect(page.getByRole('alert').query()).toBeNull();
        });
    }

    it('forced chat switch reports discarded edits and never carries a draft into the next chat', async () => {
        await page.getByRole('button', { name: '设置', exact: true }).click();
        await page.getByLabelText('最近保留完整轮数').fill('8');
        panelTest.forceSwitchChat();
        await expect.poll(() => page.getByRole('dialog').query()).toBeNull();
        await expect.poll(() => page.getByRole('alert').query()?.textContent ?? '').toContain('未应用的设置草稿已丢弃');
        expect(panelTest.calls).toEqual([]);
        expect(panelTest.listenerCount()).toBe(0);

        await page.getByRole('button', { name: '打开记忆' }).click();
        await page.getByRole('button', { name: '设置', exact: true }).click();
        await expect.element(page.getByLabelText('最近保留完整轮数')).toHaveValue(12);
        await expect.element(page.getByRole('button', { name: '应用设置' })).toBeDisabled();
    });

    it('failed single-field reset preserves every draft and null-session teardown reports the loss', async () => {
        await page.getByRole('button', { name: '设置', exact: true }).click();
        await page.getByLabelText('最近保留完整轮数').fill('8');
        await page.getByLabelText('每轮摘要最大输出 Token').fill('700');
        await page.getByTestId('setting-keepTurns').getByRole('button', { name: '恢复默认' }).click();
        await expect.poll(() => page.getByRole('alert').query()?.textContent ?? '').toContain('未保存');
        await expect.element(page.getByLabelText('最近保留完整轮数')).toHaveValue(8);
        await expect.element(page.getByLabelText('每轮摘要最大输出 Token')).toHaveValue(700);
        panelTest.switchChat();
        await expect.poll(() => page.getByRole('dialog').query()).toBeNull();
        await expect.poll(() => page.getByRole('alert').query()?.textContent ?? '').toContain('未应用的设置草稿已丢弃');
    });

    it('applied settings close without a discard warning or confirmation', async () => {
        panelTest.setFailure(false);
        await page.getByRole('button', { name: '设置', exact: true }).click();
        await page.getByLabelText('最近保留完整轮数').fill('8');
        await page.getByRole('button', { name: '应用设置' }).click();
        await expect.element(page.getByRole('button', { name: '应用设置' })).toBeDisabled();
        const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
        await page.getByRole('button', { name: '关闭对话记忆' }).click();
        await expect.poll(() => page.getByRole('dialog').query()).toBeNull();
        expect(confirmSpy).not.toHaveBeenCalled();
        expect(page.getByRole('alert').query()).toBeNull();
    });
});
