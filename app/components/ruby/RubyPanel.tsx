import { Button, Collapsible, Stack, Text } from '@astryxdesign/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { getRequestHeaders } from '../../lib/request-context';
import { panelStyles as chrome } from '../wire-log/wire-log-panel.styles';
import { memoryStyles as styles } from '../chat-memory/chat-memory.styles';


type Locator = { avatar_url: string; file_name: string };
type Task = { id: string; name: string; enabled: boolean; next: number; last: number; status: string; error?: string };
type RubyView = {
    available: boolean; enabled: boolean; allowed: boolean; global: boolean; model: string; presetId: string;
    presets: { id: string; name: string }[]; tasks: Task[]; running: boolean; book: string;
    history: { id: number; name: string; turn: number; from: number; status: string; model: string; error?: string }[];
    results: { uid: number; name: string; turn: number; content: string }[];
};
type Session = { locator: Locator; view: RubyView };
const stateNames: Record<string, string> = {
    idle: '空闲', waiting: '等待检查', running: '正在分析', updated: '已更新', 'keyword-miss': '关键词未命中',
    'no-new-text': '没有新正文', failed: '失败', 'missing-prompt': '缺少指令', stale: '结果已失效',
    empty: '模型返回为空', timeout: '请求超时', ambiguous: '多个条目同名', unsupported: '依赖外部命令', 'too-long': '正文过长', 'missing-output': '缺少输出名',
    paused: '已暂停', 'dependency-missing': '缺少依赖', interrupted: '已中断',
};

export function RubyPanelHost() {
    const [session, setSession] = useState<Session | null>(null);
    useEffect(() => {
        const show = (event: Event) => setSession((event as CustomEvent<Session>).detail);
        const close = () => setSession(null);
        document.addEventListener('emberdesk:ruby-show', show);
        document.addEventListener('emberdesk:ruby-close', close);
        return () => { document.removeEventListener('emberdesk:ruby-show', show); document.removeEventListener('emberdesk:ruby-close', close); };
    }, []);
    return session && <RubyPanel key={`${session.locator.avatar_url}/${session.locator.file_name}`} session={session} close={() => setSession(null)} />;
}

type RubyActionInput = { action: string; extra?: Record<string, unknown> };

async function postRubyAction(
    locator: Locator,
    action: string,
    extra: Record<string, unknown>,
    signal?: AbortSignal,
): Promise<RubyView> {
    const response = await fetch('/api/chats/ruby', {
        method: 'POST',
        signal,
        headers: getRequestHeaders(),
        body: JSON.stringify({ ...locator, action, ...extra }),
    });
    const data = await response.json().catch((error: unknown) => {
        if (signal?.aborted) throw signal.reason ?? error;
        return null;
    });
    if (!response.ok) throw new Error(data?.error || `HTTP ${response.status}`);
    if (!data) throw new Error(`HTTP ${response.status}`);
    return data;
}

function RubyPanel({ session, close }: { session: Session; close: () => void }) {
    const client = useQueryClient();
    const queryKey = ['ruby', session.locator] as const;
    const [selected, setSelected] = useState(session.view.presetId || session.view.presets[0]?.id || '');
    const [recent, setRecent] = useState(false);
    const [openBookError, setOpenBookError] = useState('');
    const dialog = useRef<HTMLDialogElement>(null);
    const busyRef = useRef(false);

    const actionMutation = useMutation<RubyView, Error, RubyActionInput>({
        mutationFn: async ({ action, extra = {} }) => {
            try {
                return await postRubyAction(session.locator, action, extra);
            } finally {
                busyRef.current = false;
            }
        },
        retry: false,
        onMutate: async () => {
            setOpenBookError('');
            await client.cancelQueries({ queryKey });
        },
        onSuccess: result => {
            client.setQueryData(queryKey, result);
        },
        onSettled: () => {
            busyRef.current = false;
        },
    });

    const pending = actionMutation.isPending;
    const status = useQuery({
        queryKey,
        initialData: session.view,
        gcTime: 0,
        retry: false,
        queryFn: ({ signal }) => postRubyAction(session.locator, 'status', {}, signal),
        refetchInterval: pending ? false : 3000,
    });
    const view = status.data;
    const error = openBookError || actionMutation.error?.message || status.error?.message || '';

    useEffect(() => {
        const previous = document.activeElement;
        const element = dialog.current;
        element?.showModal();
        return () => { element?.close(); if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
    }, []);

    function act(action: string, extra: Record<string, unknown> = {}): boolean {
        if (busyRef.current) return false;
        busyRef.current = true;
        actionMutation.mutate({ action, extra });
        return true;
    }
    async function openBook() {
        if (!view.book) return;
        setOpenBookError('');
        actionMutation.reset();
        try {
            const world = await import('../../lib/world-info/world-info.ts');
            await world.updateWorldInfoList();
            if (!await world.openWorldInfoEditor(view.book)) throw new Error('无法打开聊天世界书');
            close();
        } catch (reason) { setOpenBookError(reason instanceof Error ? reason.message : String(reason)); }
    }

    return <dialog ref={dialog} aria-label="剧情分析（Ruby）" {...stylex.props(chrome.overlay)} onCancel={event => { event.preventDefault(); close(); }}>
        <section {...stylex.props(chrome.panel, styles.panel)}>
            <Stack as="header" xstyle={chrome.header}><strong {...stylex.props(chrome.title)}>剧情分析（Ruby）</strong><Text as="span" xstyle={chrome.scope}>当前聊天</Text><Stack as="span" xstyle={chrome.spacer} /><Button size="sm" variant="ghost" label="关闭" xstyle={chrome.button} onClick={close} /></Stack>
            <Stack xstyle={[chrome.body, styles.body]} aria-busy={pending}>
                {error && <Text as="p" role="alert" xstyle={styles.error}>{error}</Text>}
                <Text as="p">模型：{view.model || '未配置'}。后台分析会额外调用模型。</Text>
                <label>作者方案 <select value={selected} disabled={pending || !view.allowed} {...stylex.props(styles.field)} onChange={event => { if (busyRef.current) return; const id = event.target.value; setSelected(id); if (view.allowed) act('preset', { presetId: id }); }}>{view.presets.map(preset => <option value={preset.id} key={preset.id}>{preset.name}</option>)}</select></label>
                {!view.allowed && <Text as="p">{view.global ? '请在角色详情中启用剧情分析' : '请在设置 → 服务中允许剧情分析'}</Text>}
                {view.allowed && !view.enabled && <label><input type="checkbox" checked={recent} onChange={event => setRecent(event.target.checked)} /> 分析最近剧情</label>}
                {view.allowed && <><Text as="p">{view.enabled ? '分析已启用' : '分析已暂停'}{view.running ? ' · 正在分析' : ''}。暂停不移除已有结果；可在聊天世界书中停用条目。</Text><Button size="sm" variant="ghost" isDisabled={pending} label={view.enabled ? '暂停' : '启用'} xstyle={chrome.button} onClick={() => act(view.enabled ? 'pause' : 'enable', view.enabled ? {} : { presetId: selected, recent })} /></>}
                {view.tasks.map(task => <article key={task.id} {...stylex.props(styles.row)}><Stack xstyle={styles.toolbar}><strong>{task.name}</strong><Text as="span">{stateNames[task.status] ?? task.status}</Text><Text as="span">下次检查：{task.next || '—'} · 最近成功：{task.last || '—'}</Text></Stack>{task.error && <Text as="p" role="alert">{task.error}</Text>}<Stack xstyle={styles.toolbar}><label><input type="checkbox" checked={task.enabled} disabled={pending || !view.allowed} onChange={event => act('toggle', { taskId: task.id, enabled: event.target.checked })} /> 启用任务</label><Button size="sm" variant="ghost" isDisabled={pending || !view.enabled} label="手动运行" xstyle={chrome.button} onClick={() => act('run', { taskId: task.id })} />{['failed', 'empty', 'timeout', 'interrupted', 'stale'].includes(task.status) && <Button size="sm" variant="ghost" isDisabled={pending || !view.enabled} label="重试" xstyle={chrome.button} onClick={() => act('retry', { taskId: task.id })} />}</Stack></article>)}
                <Collapsible defaultIsOpen={false} trigger="分析结果（可能包含剧透）">{view.results.length ? view.results.map(result => <article key={result.uid} {...stylex.props(styles.row)}><strong>{result.name} · 第 {result.turn} 轮</strong><Text as="p" xstyle={styles.text}>{result.content}</Text></article>) : <Text as="p">暂无结果。</Text>}</Collapsible>
                {view.book && <><Text as="p">聊天世界书：{view.book || '尚未创建'}（与角色世界书分开）</Text><Button size="sm" variant="ghost" label="打开聊天世界书编辑器" xstyle={chrome.button} onClick={() => void openBook()} />
                <Text as="p">是否进入实际请求：未知。提示词预览不代表实际请求。</Text></>}
                <Collapsible defaultIsOpen={false} trigger="历史记录">{view.history.length ? [...view.history].reverse().map(entry => <article key={entry.id} {...stylex.props(styles.row)}><strong>{entry.name} · 第 {entry.turn} 轮</strong><Text as="span">正文范围：{entry.from}–{entry.turn} · {stateNames[entry.status] ?? entry.status} · 模型：{entry.model || '未知'}</Text>{entry.error && <Text as="p">{entry.error}</Text>}</article>) : <Text as="p">暂无记录。</Text>}</Collapsible>
            </Stack>
        </section>
    </dialog>;
}
