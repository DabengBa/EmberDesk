import { expect, jest, test } from '@jest/globals';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { EventEmitter } from '../public/lib/eventemitter.js';
import { createWorkspaceDiagnostics } from '../app/lib/workspace-diagnostics.ts';

test('workspace diagnostics identify the operation without flattening the original error', () => {
    const output = { trace: jest.fn(), log: jest.fn() };
    const diagnostics = createWorkspaceDiagnostics(output);
    const cause = new Error('offline');
    diagnostics.operationFailed('Reload chat', cause);
    diagnostics.positionalCall('saveChat');

    expect(output.log).toHaveBeenCalledWith('[EmberDesk] Reload chat failed', cause);
    expect(output.trace).toHaveBeenCalledWith('saveChat called with positional arguments. Please use an object instead.');
});

test('a closed stdout consumer does not terminate the server when writing diagnostics', async () => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', `
        import { notice, record } from './src/runtime-log.ts';
        process.stdin.once('data', () => {
            notice('Startup');
            record('server', 'Ready');
        });
    `], { cwd: new URL('../', import.meta.url) });
    const closed = once(child, 'close');
    child.stdout.destroy();
    child.stdin.end('start');
    expect(await closed).toEqual([0, null]);
});

test('startup notices survive level filtering while runtime records honor the configured threshold', async () => {
    const { setRuntimeLogLevel, record, notice } = await import('../src/runtime-log.ts');
    const write = jest.spyOn(process.stdout, 'write').mockReturnValue(true);
    try {
        record('startup', 'before setup');
        setRuntimeLogLevel(2);
        record('service', 'hidden');
        notice('Listening on :8000', 'Go to: localhost');
        setRuntimeLogLevel(1);
        record('service', 'detail', 'debug');
        record('service', 'ready');
        expect(write.mock.calls.map(([line]) => line)).toEqual([
            expect.stringContaining('[startup] before setup'),
            'Listening on :8000\nGo to: localhost\n',
            expect.stringContaining('[service] ready'),
        ]);
    } finally {
        write.mockRestore();
        setRuntimeLogLevel(0);
    }
});

test('both dispatch modes consult tracing at dispatch time even without listeners', async () => {
    const output = { debug: jest.fn(), trace: jest.fn(), error: jest.fn() };
    const emitter = new EventEmitter([], output);
    const previous = globalThis.localStorage;
    let tracing = 'false';
    globalThis.localStorage = { getItem: key => key === 'eventTracing' ? tracing : null };
    try {
        await emitter.emit('quiet', 1);
        tracing = 'true';
        emitter.emitAndWait('verbose', 2);
        expect(output.debug.mock.calls).toEqual([['Event emitted: quiet']]);
        expect(output.trace.mock.calls).toEqual([['Event emitted: verbose', [2]]]);
    } finally {
        if (previous === undefined) delete globalThis.localStorage;
        else globalThis.localStorage = previous;
    }
});
