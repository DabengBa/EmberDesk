import { expect, jest, test } from '@jest/globals';
import { completeWorkspaceStartup } from '../app/lib/workspace-startup.ts';

test('cold startup awaits ready and route hydration before marking ready and deferring work', async () => {
    const events = [];
    let resolveReady;
    let resolveHydration;
    const ready = new Promise(resolve => { resolveReady = resolve; });
    const hydration = new Promise(resolve => { resolveHydration = resolve; });
    let unload;
    let saving = false;
    const startup = completeWorkspaceStartup({
        registerBeforeUnload: handler => { events.push('register'); unload = handler; },
        shouldWarnBeforeUnload: () => saving,
        reveal: () => events.push('reveal'),
        measure: async (stage, task) => { events.push(stage); await task(); },
        emitAppReady: () => { events.push('ready'); return ready; },
        startRealtime: () => events.push('realtime'),
        hydrateRoute: () => { events.push('hydrate'); return hydration; },
        recordReadyTime: () => events.push('timestamp'),
        mark: stage => events.push(stage),
        defer: callback => { events.push('queue'); queueMicrotask(callback); },
        startDeferred: () => events.push('deferred'),
    });
    expect(events).toEqual(['register', 'reveal', 'emitAppReady', 'ready']);
    const event = { preventDefault: jest.fn(), returnValue: false };
    unload(event);
    expect(event.preventDefault).not.toHaveBeenCalled();
    saving = true;
    unload(event);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(event.returnValue).toBe(true);
    resolveReady();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(events).toEqual(['register', 'reveal', 'emitAppReady', 'ready', 'realtime', 'hydrate']);
    resolveHydration();
    await startup;
    expect(events).toEqual(['register', 'reveal', 'emitAppReady', 'ready', 'realtime', 'hydrate', 'timestamp', 'app:ready', 'queue', 'deferred']);
});

test('deferred startup does not run synchronously when hydration finishes', async () => {
    const events = [];
    let scheduled;
    await completeWorkspaceStartup({
        registerBeforeUnload: () => {}, shouldWarnBeforeUnload: () => false,
        reveal: () => {}, measure: async (_stage, task) => task(), emitAppReady: () => {},
        startRealtime: () => {}, hydrateRoute: async () => {}, recordReadyTime: () => {}, mark: () => {},
        defer: callback => { scheduled = callback; }, startDeferred: () => events.push('deferred'),
    });
    expect(events).toEqual([]);
    scheduled();
    expect(events).toEqual(['deferred']);
});
