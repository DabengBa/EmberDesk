import { expect, jest, test } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { loadTsModule } from './helpers/load-ts-module.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('workspace owns main chat rows without an imperative panel mount', () => {
    const host = read('app/components/workspace/WorkspaceHost.tsx');
    const runtime = read('public/script.js');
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
        addEventListener: jest.fn((type, fn) => { handler = fn; }), removeEventListener: jest.fn() };
    const setScrollLock = jest.fn();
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
    const script = read('public/script.js');
    const start = script.indexOf('selectBulkMessage: index => {');
    const end = script.indexOf('\n            },', start);
    expect(start).toBeGreaterThan(-1);
    const command = runInNewContext(`({${script.slice(start, end)}\n}}).selectBulkMessage`, {
        chat: [0, 1, 2, 3], bulkDeleteController: controller,
        t: (strings, ...values) => strings.reduce((result, part, i) => result + part + (values[i] ?? ''), ''),
    });
    const row = read('app/components/main-chat/MainChatMessageRow.tsx');
    const rowStart = row.indexOf('onClick={event => {', row.indexOf('data-main-chat-message-row-owner="react"'));
    const rowEnd = row.indexOf('\n            }}', rowStart);
    expect(rowStart).toBeGreaterThan(-1);
    const body = row.slice(rowStart + 'onClick={event => {'.length, rowEnd);
    const stopPropagation = jest.fn();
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
    const source = read('public/script.js');
    const startup = read('app/lib/workspace-startup.ts');
    expect(entry).toContain('await startWorkspaceRuntime(commitPanels, revealWorkspace)');
    expect(host).toContain('startWorkspace(value => flushSync(() => setPanels(value))');
    const start = source.indexOf('export async function startWorkspaceRuntime(commitPanels, revealWorkspace)');
    const prepare = source.indexOf('const workspace = await prepareWorkspaceRuntime({', start);
    const commitPort = source.indexOf('commitPanels: panels => commitPanels(getWorkspacePanelProps(panels)),', prepare);
    const commit = startup.indexOf("await ports.measure('workspacePanels', () => ports.commitPanels(workspace));");
    const bootstrap = source.indexOf('await initializeWorkspace({', commit);
    const ready = source.indexOf('await completeWorkspaceStartup({', bootstrap);
    const reveal = source.indexOf('reveal: revealWorkspace,', ready);
    expect(start).toBeGreaterThan(-1);
    expect(prepare).toBeGreaterThan(start);
    expect(commitPort).toBeGreaterThan(prepare);
    expect(commit).toBeGreaterThan(-1);
    expect(bootstrap).toBeGreaterThan(commitPort);
    expect(ready).toBeGreaterThan(bootstrap);
    expect(reveal).toBeGreaterThan(ready);
    const statement = startup.slice(commit, startup.indexOf('\n', commit));
    const calls = []; let finish;
    const panel = new Promise(resolve => { finish = resolve; });
    const props = {};
    const run = runInNewContext(`(async () => { ${statement} afterCommit(); })`, {
        workspace: props, ports: {
            measure: (_name, callback) => callback(),
            commitPanels: value => { expect(value).toBe(props); calls.push('commit'); return panel; },
        },
        afterCommit: () => calls.push('after'),
    });
    const pending = run();
    expect(calls).toEqual(['commit']);
    finish(); await pending;
    expect(calls).toEqual(['commit', 'after']);
});
