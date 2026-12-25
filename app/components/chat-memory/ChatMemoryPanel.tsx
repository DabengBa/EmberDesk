import { Button, Stack, Text } from '@astryxdesign/core';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { panelStyles as chrome } from '../wire-log/wire-log-panel.styles';
import { memoryStyles as styles } from './chat-memory.styles';
import type { ChatMemoryOverrides, ChatMemoryPanelBridge, ChatMemorySettings } from './types';
import { numericWheelValue } from '../../lib/workspace-drawer-service';
import { formatLocaleDateTime } from '../../lib/i18n/ui-locale.ts';

const labels: Record<keyof ChatMemorySettings, string> = {
    enabled: '历史会话总结', keepTurns: '最近保留完整轮数', maxTokens: '每轮摘要最大输出 Token',
    role: '摘要注入角色', prompt: '总结提示词', wrap: '摘要包装模板',
};
const states: Record<string, string> = { active: '摘要生效', expanded: '保留原文', pending: '等待总结', stale: '摘要已过期', failed: '总结失败' };

export function ChatMemoryPanel({ bridge }: { bridge: ChatMemoryPanelBridge }) {
    const [view, setView] = useState(() => bridge.getView());
    const [tab, setTab] = useState('管理');
    const [draft, setDraft] = useState<ChatMemoryOverrides>({});
    const [pending, setPending] = useState(false);
    const [error, setError] = useState('');
    const dialogRef = useRef<HTMLDialogElement>(null);
    const mounted = useRef(false);
    const discardApproved = useRef(false);
    const hasDraft = useRef(false);
    const lastNumericWheel = useRef(0);

    useEffect(() => {
        const onWheel = (event: WheelEvent) => {
            const element = event.target;
            if (!(element instanceof HTMLInputElement) || document.activeElement !== element || !dialogRef.current?.contains(element) || element.disabled) return;
            const key = element.dataset.memoryNumeric;
            if (key !== 'keepTurns' && key !== 'maxTokens') return;
            event.preventDefault();
            event.stopPropagation();
            const now = Date.now();
            if (lastNumericWheel.current && now - lastNumericWheel.current < 25) return;
            lastNumericWheel.current = now;
            const next = numericWheelValue(element.valueAsNumber, Number.parseFloat(element.step), Number.parseFloat(element.min), Number.parseFloat(element.max), event.deltaY);
            if (next === null) return;
            element.value = String(next);
            setDraft(previous => ({ ...previous, [key]: next }));
            element.dispatchEvent(new Event('input', { bubbles: true }));
        };
        document.addEventListener('wheel', onWheel, { passive: false });
        return () => document.removeEventListener('wheel', onWheel);
    }, []);

    useLayoutEffect(() => {
        hasDraft.current = Object.keys(draft).length > 0;
    }, [draft]);

    useEffect(() => {
        mounted.current = true;
        const previousFocus = document.activeElement;
        const dialog = dialogRef.current;
        dialog?.showModal();
        const refresh = () => {
            const next = bridge.getView();
            setView(next);
            if (!next) bridge.close();
        };
        const unsubscribe = bridge.subscribe(refresh);
        refresh();
        return () => {
            mounted.current = false;
            unsubscribe();
            dialog?.close();
            if (!discardApproved.current && hasDraft.current) bridge.onDraftDiscarded();
            if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
        };
    }, [bridge]);

    function requestClose() {
        if (Object.keys(draft).length && !window.confirm('当前设置尚未应用，确定放弃修改并关闭？')) return;
        discardApproved.current = true;
        bridge.close();
    }

    async function run(action: () => Promise<{ ok: boolean; error?: string }>, appliedKeys: (keyof ChatMemorySettings)[] = []) {
        if (pending) return;
        setPending(true);
        setError('');
        try {
            const result = await action();
            if (!mounted.current) return;
            if (!result.ok) setError(`操作未完成${result.error === 'save_failed' ? '，未保存' : ''}：${result.error ?? '未知错误'}`);
            else {
                if (appliedKeys.length) setDraft(previous => {
                    const next = { ...previous };
                    for (const key of appliedKeys) delete next[key];
                    return next;
                });
                setView(bridge.getView());
            }
        } catch (reason) {
            if (mounted.current) setError(`操作未完成：${reason instanceof Error ? reason.message : String(reason)}`);
        } finally {
            if (mounted.current) setPending(false);
        }
    }

    if (!view) return null;
    const busy = pending || view.running;
    const current = { ...view.settings, ...draft } as ChatMemorySettings;
    return (
        <dialog ref={dialogRef} aria-label="对话记忆" {...stylex.props(chrome.overlay)}
            onCancel={event => { event.preventDefault(); requestClose(); }}
            onClickCapture={event => { if (event.target === event.currentTarget) requestClose(); }}
            onKeyDownCapture={event => {
                if (event.key !== 'Tab') return;
                const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled)')).filter(node => node.getClientRects().length);
                const first = controls[0];
                const last = controls.at(-1);
                if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
                else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
            }}>
            <section {...stylex.props(chrome.panel, styles.panel)}>
                <Stack as="header" xstyle={chrome.header}>
                    <strong {...stylex.props(chrome.title)}>对话记忆</strong><Text as="span" xstyle={chrome.scope}>当前会话</Text>
                    <Stack as="span" xstyle={chrome.spacer} />
                    <Button size="sm" variant="ghost" aria-label="关闭对话记忆" label="关闭" xstyle={chrome.button} onClick={requestClose} />
                </Stack>
                <Stack as="nav" aria-label="对话记忆视图" xstyle={chrome.header}>
                    {['管理', '设置', '历史'].map(name => <Button key={name} size="sm" variant="ghost" aria-pressed={tab === name} label={name} xstyle={[chrome.button, tab === name && chrome.buttonActive]} onClick={() => setTab(name)} />)}
                </Stack>
                <Stack xstyle={[chrome.body, styles.body]} aria-busy={pending}>
                    <Stack xstyle={styles.muted}>{view.settings.enabled ? '记忆已启用' : '记忆已关闭'} · 共 {view.stats.totalTurns} 轮 · 原文 {view.stats.verbatimTurns} 轮 · 生效摘要 {view.stats.summarizedTurns} 轮 · 队列 {view.queueDepth}{view.running ? ' · 正在处理' : ''}</Stack>
                    {error && <Stack role="alert" xstyle={styles.error}>{error}</Stack>}
                    {pending && <output>正在处理，请稍候…</output>}
                    {tab === '管理' && <>
                        <Text as="p" xstyle={styles.muted}>摘要仅供查看。钉住的轮次始终保留原文；最近轮次不会参与总结。</Text>
                        {!view.turns.length && <Text as="p">当前会话还没有可管理的轮次。</Text>}
                        {view.turns.map(turn => <article key={turn.key} {...stylex.props(styles.row)}>
                            <Stack xstyle={styles.toolbar}><strong>第 {turn.index + 1} 轮</strong><Text as="span">{turn.running ? '正在总结' : states[turn.status ?? ''] ?? '尚无摘要'}</Text><Text as="span" xstyle={styles.muted}>{turn.pinned ? '已钉住原文' : turn.eligible ? '可总结' : '保留原文轮次'}</Text></Stack>
                            {turn.summary?.text ? <Text as="p" xstyle={styles.text}>{turn.summary.text}</Text> : <Text as="p" xstyle={styles.muted}>暂无摘要</Text>}
                            <Stack xstyle={styles.toolbar}>
                                <Button size="sm" variant="ghost" isDisabled={busy || turn.running} label={turn.pinned ? '取消钉住' : '钉住原文'} xstyle={chrome.button} onClick={() => void run(() => bridge.setPinned(turn.key, !turn.pinned))} />
                                <Button size="sm" variant="ghost" isDisabled={busy || turn.running || !turn.eligible || !view.settings.enabled} label="重新总结" xstyle={chrome.button} onClick={() => void run(() => bridge.regenerate(turn.key))} />
                                {turn.status === 'failed' && <Button size="sm" variant="ghost" isDisabled={busy || !turn.eligible || !view.settings.enabled} label="重试" xstyle={chrome.button} onClick={() => void run(() => bridge.retry(turn.key))} />}
                            </Stack>
                        </article>)}
                    </>}
                    {tab === '设置' && <form onSubmit={event => { event.preventDefault(); void run(() => bridge.updateSettings(draft), Object.keys(draft) as (keyof ChatMemorySettings)[]); }}>
                        <Text as="p" xstyle={styles.muted}>只修改当前会话。恢复默认会删除会话覆盖，继续继承全局设置。</Text>
                        {(Object.keys(labels) as (keyof ChatMemorySettings)[]).map(key => <Stack key={key} data-testid={`setting-${key}`} xstyle={styles.row}>
                            <label htmlFor={`chat-memory-${key}`}>{labels[key]}</label>
                            {key === 'enabled' ? <input id={`chat-memory-${key}`} type="checkbox" checked={current.enabled} disabled={busy} {...stylex.props(styles.toggle)} onChange={event => setDraft(previous => ({ ...previous, enabled: event.target.checked }))} />
                                : key === 'role' ? <select id={`chat-memory-${key}`} value={current.role} disabled={busy} {...stylex.props(styles.field)} onChange={event => setDraft(previous => ({ ...previous, role: event.target.value as ChatMemorySettings['role'] }))}><option value="system">system</option><option value="assistant">assistant</option><option value="user">user</option></select>
                                    : key === 'prompt' || key === 'wrap' ? <textarea id={`chat-memory-${key}`} value={current[key]} rows={key === 'prompt' ? 5 : 3} required disabled={busy} {...stylex.props(styles.field)} onChange={event => setDraft(previous => ({ ...previous, [key]: event.target.value }))} />
                                        : <input id={`chat-memory-${key}`} type="number" data-workspace-numeric="react" data-memory-numeric={key} value={Number.isNaN(current[key]) ? '' : current[key]} min={1} step={1} required disabled={busy} {...stylex.props(styles.field)} onChange={event => setDraft(previous => ({ ...previous, [key]: event.target.valueAsNumber }))} />}
                            <Stack xstyle={styles.toolbar}><Text as="span" xstyle={styles.muted}>{Object.hasOwn(draft, key) ? '尚未应用' : Object.hasOwn(view.overrides, key) ? '当前会话覆盖' : '继承全局设置'}</Text>
                                <Button size="sm" variant="ghost" isDisabled={busy || !Object.hasOwn(view.overrides, key)} label="恢复默认" xstyle={chrome.button} onClick={() => void run(() => bridge.updateSettings({ [key]: null }), [key])} />
                            </Stack>
                            {key !== 'prompt' && key !== 'wrap' && <Text as="span" xstyle={styles.muted}>全局默认：{key === 'enabled' ? view.globalSettings.enabled ? '开启' : '关闭' : String(view.globalSettings[key])}</Text>}
                            {key === 'wrap' && <Text as="span" xstyle={styles.muted}>{'使用 {{summary}} 插入摘要。'}</Text>}
                        </Stack>)}
                        <Stack xstyle={styles.row}><Button type="submit" size="sm" variant="ghost" isDisabled={busy || !Object.keys(draft).length} label="应用设置" xstyle={chrome.button} /></Stack>
                    </form>}
                    {tab === '历史' && <>
                        <Text as="p" xstyle={styles.muted}>当前会话的操作记录；失败不代表已保存。</Text>
                        {!view.history.length && <Text as="p">暂无操作记录。</Text>}
                        {[...view.history].reverse().map((entry, index) => <article key={index} {...stylex.props(styles.row)}><time dateTime={new Date(entry.at).toISOString()}>{formatLocaleDateTime(entry.at)}</time><Text as="span">{entry.action} · {entry.status}</Text>{entry.turnKey && <Text as="span" xstyle={styles.muted}>{entry.turnKey}</Text>}{entry.error && <Text as="p" xstyle={styles.text}>{entry.error}</Text>}</article>)}
                    </>}
                </Stack>
            </section>
        </dialog>
    );
}
