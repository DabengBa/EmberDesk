import { expect, vi, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import { loadTsModule } from './helpers/load-ts-module.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('workspace owns main chat rows without an imperative panel mount', () => {
    const host = read('app/components/workspace/WorkspaceHost.tsx');
    const runtime = read('app/components/main-chat/main-chat-runtime.ts');
    expect(host).toMatch(/id="chat"[^\n]*\n\s*<WorkspaceMainChat\s*\/>/);
    expect(runtime).not.toContain('mountWorkspacePanelHost({');
    expect(runtime).toContain('publishWorkspaceMainChat(');
});

test('React chat scroll lock keeps the strict five pixel boundary and cleans up its listener', () => {
    const source = read('app/components/main-chat/MainChatMessageListWorkspacePanel.tsx');
    const start = source.indexOf('    useLayoutEffect(() => {');
    const end = source.indexOf('    }, [commands]);', start) + '    }, [commands]);'.length;
    expect(start).toBeGreaterThan(-1);
    let handler, cleanup;
    const chat = { scrollHeight: 100, clientHeight: 50, scrollTop: 46,
        addEventListener: vi.fn((type, fn) => { handler = fn; }), removeEventListener: vi.fn() };
    const setScrollLock = vi.fn();
    runInNewContext(source.slice(start, end), {
        document: { getElementById: () => chat }, commands: { setScrollLock },
        useLayoutEffect: effect => { cleanup = effect(); }, Math,
    });
    handler();
    chat.scrollTop = 45; handler();
    expect(setScrollLock.mock.calls).toEqual([[false], [true]]);
    cleanup();
    expect(chat.removeEventListener).toHaveBeenCalledWith('scroll', handler);
});

test('React row selects via the shared controller and ignores inactive or busy selection', async () => {
    const { createBulkDeleteController } = await loadTsModule('app/lib/dialogue-service.ts');
    const controller = createBulkDeleteController();
    const script = read('app/components/main-chat/main-chat-runtime-message-commands.ts');
    const start = script.indexOf('selectBulkMessage: (index: number) => {');
    const end = script.indexOf('\n            },', start);
    expect(start).toBeGreaterThan(-1);
    const command = runInNewContext(stripTypeScriptTypes(`({${script.slice(start, end)}\n}}).selectBulkMessage`), {
        deps: {
            chat: [0, 1, 2, 3], getWorkspaceBulkDeleteController: () => controller,
            t: (strings, ...values) => strings.reduce((result, part, i) => result + part + (values[i] ?? ''), ''),
        },
    });
    const row = read('app/components/main-chat/MainChatMessageRow.tsx');
    const rowStart = row.indexOf('onClick={event => {', row.indexOf('data-main-chat-message-row-owner="react"'));
    const rowEnd = row.indexOf('\n            }}', rowStart);
    expect(rowStart).toBeGreaterThan(-1);
    const body = row.slice(rowStart + 'onClick={event => {'.length, rowEnd);
    const stopPropagation = vi.fn();
    const click = () => runInNewContext(`(event => {${body}\n})`, {
        bulk: controller.getSnapshot(), canSelectBulkMessage: true, numericMessageId: 1,
        commands: { selectBulkMessage: command },
    })({ stopPropagation });
    click(); expect(controller.getSnapshot().selected).toBeNull();
    controller.open('Choose'); click();
    expect(controller.getSnapshot()).toMatchObject({ selected: 1, summary: 'Delete 3 messages, from message 2 through the end of this chat.' });
    let resolve;
    const pending = controller.confirm('Deleting', () => new Promise(done => { resolve = done; }));
    click();
    expect(stopPropagation).toHaveBeenCalledTimes(1);
    resolve(); await pending;
    expect(controller.getSnapshot()).toMatchObject({ active: false, selected: null });
});

test('composition commits initial panels before bootstrap and runtime reveal', async () => {
    const entry = read('app/components/workspace/workspace-entry.ts');
    const host = read('app/components/workspace/WorkspaceHost.tsx');
    const source = read('app/components/workspace/workspace-entry.ts');
    const startup = read('app/lib/workspace-startup.ts');
    const prepare = entry.indexOf('prepare: () => prepareWorkspaceRuntime(');
    const bootstrap = entry.indexOf('return initializeWorkspace(');
    const ready = entry.indexOf('complete: () => completeWorkspaceStartup(');
    expect(prepare).toBeGreaterThan(-1);

    expect(entry).toContain('initMessageActions: () => initMessageActions(');
    expect(entry).toContain('getWorkspaceMainChat()?.commands.toggleMessageActionsShell({ kind: \'close\' })');
    expect(source).not.toContain('closeReactMessageActions:');
    expect(source).not.toContain('createChatMessageActionsController(document,');
    expect(bootstrap).toBeGreaterThan(prepare);
    expect(ready).toBeGreaterThan(bootstrap);
    expect(entry).toContain('reveal: deps.revealWorkspace');
    expect(entry.indexOf('...createWorkspaceCompletionPorts({', ready)).toBeGreaterThan(ready);
    const reveal = startup.indexOf('ports.reveal();');
    expect(reveal).toBeGreaterThan(-1);
    expect(startup.indexOf('await ports.measure(\'emitAppReady\', ports.emitAppReady);', reveal)).toBeGreaterThan(reveal);
    expect(host).toContain('startWorkspace(value => flushSync(() => setPanels(value))');
    const start = entry.indexOf('commitPanels: () => {', prepare);
    const commitPort = entry.indexOf('commitPanels({', start);
    const commit = startup.indexOf('await ports.measure(\'workspacePanels\', ports.commitPanels);');
    expect(start).toBeGreaterThan(-1);
    expect(commitPort).toBeGreaterThan(start);
    expect(commit).toBeGreaterThan(-1);
    const statement = startup.slice(commit, startup.indexOf('\n', commit));
    const calls = []; let finish;
    const panel = new Promise(resolve => { finish = resolve; });
    const run = runInNewContext(`(async () => { ${statement} afterCommit(); })`, {
        ports: {
            measure: (_name, callback) => callback(),
            commitPanels: () => { calls.push('commit'); return panel; },
        },
        afterCommit: () => calls.push('after'),
    });
    const pending = run();
    expect(calls).toEqual(['commit']);
    finish(); await pending;
    expect(calls).toEqual(['commit', 'after']);
});
