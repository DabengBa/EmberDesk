import { expect, jest, test } from '@jest/globals';
import { createDeferredWorkspaceStartup } from '../app/lib/workspace-startup.ts';

test('deferred startup shares version work, waits for it before core, and warms world info on idle', async () => {
    let resolveVersion;
    const version = new Promise(resolve => { resolveVersion = resolve; });
    const events = [];
    let idle;
    const tasks = createDeferredWorkspaceStartup({
        fetchVersion: jest.fn(() => version),
        setClientVersion: value => events.push(value),
        measure: async (stage, task) => { events.push(stage); return task(); },
        initCoreFeatures: async () => { events.push('core'); },
        notifyCoreFailure: jest.fn(), logError: jest.fn(),
        requestIdle: callback => { idle = callback; },
        ensureWorldInfo: async () => { events.push('world-info'); },
    });
    tasks.configure();
    tasks.start();
    const waiting = tasks.ensureVersion();
    await Promise.resolve();
    expect(events).toEqual(['deferred.getClientVersion']);
    idle();
    expect(events).toEqual(['deferred.getClientVersion', 'world-info']);
    resolveVersion({ agent: 'agent', pkgVersion: '1.2.3' });
    await waiting;
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(tasks.version()).toBe('1.2.3');
    expect(events).toEqual(['deferred.getClientVersion', 'world-info', 'agent', 'deferred.coreFeatureInit', 'core']);
});

test('version errors are logged and core failures notify and log without breaking idle warmup', async () => {
    const error = new Error('failed');
    const logError = jest.fn();
    const notifyCoreFailure = jest.fn();
    let idle;
    const ensureWorldInfo = jest.fn().mockRejectedValue(error);
    const tasks = createDeferredWorkspaceStartup({
        fetchVersion: async () => { throw error; }, setClientVersion: jest.fn(),
        measure: async (_stage, task) => task(),
        initCoreFeatures: async () => { throw error; }, notifyCoreFailure, logError,
        requestIdle: callback => { idle = callback; }, ensureWorldInfo,
    });
    tasks.configure();
    tasks.start();
    idle();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(tasks.version()).toBe('0.0.0');
    expect(logError).toHaveBeenCalledWith("Couldn't get client version", error);
    expect(logError).toHaveBeenCalledWith('Deferred core feature startup failed.', error);
    expect(notifyCoreFailure).toHaveBeenCalledTimes(1);
    expect(ensureWorldInfo).toHaveBeenCalledTimes(1);
});
