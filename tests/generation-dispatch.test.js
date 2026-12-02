import { expect, jest, test } from '@jest/globals';
import { createGenerationDispatch } from '../app/lib/generation/dispatch.js';

function fixture() {
    const snapshot = { value: 'draft', contextKey: 'a', contextRevision: 1 };
    const caller = { Generate: jest.fn(async () => 'legacy'), canRegenerateLastReply: () => true, regenerateLastReply: jest.fn(), stopGeneration: jest.fn(() => true) };
    const ports = { caller, workspace: { busy: () => false, canStop: () => false }, greetingPending: () => false, isSending: () => false,
        hasAttachment: () => false, usesWorkspace: () => true, sendIfEmpty: () => '', composerSnapshot: () => snapshot,
        connected: () => true, characterSelected: () => true, neutralCharacter: () => false, startWorkspace: jest.fn(async () => true),
        clearComposer: jest.fn(), target: () => ({ version: '1' }), session: () => 1, pendingEdits: () => [], chat: () => [{ is_user: true }, { is_user: false }] };
    return { ports, caller, snapshot, dispatch: createGenerationDispatch(ports) };
}

test('composer clears only an accepted workspace submission and rejects stale contexts', async () => {
    const f = fixture();
    await expect(f.dispatch.submitComposerMessage(f.snapshot)).resolves.toBe(true);
    expect(f.ports.startWorkspace).toHaveBeenCalledWith('send', 'draft');
    expect(f.ports.clearComposer).toHaveBeenCalledWith(f.snapshot);
    f.ports.clearComposer.mockClear();
    await f.dispatch.submitComposerMessage({ ...f.snapshot, contextRevision: 0 });
    expect(f.ports.clearComposer).not.toHaveBeenCalled();
    f.ports.startWorkspace.mockResolvedValueOnce(false);
    await f.dispatch.submitComposerMessage(f.snapshot);
    expect(f.ports.clearComposer).not.toHaveBeenCalled();
});

test('regenerate waits for edits and refuses changed sessions or failed edits', async () => {
    const f = fixture();
    let release;
    f.ports.pendingEdits = () => [{ session: 1, result: new Promise(resolve => { release = resolve; }) }];
    const pending = f.dispatch.regenerateLastReply();
    f.ports.session = () => 2;
    release(true);
    await expect(pending).resolves.toBe(false);
    expect(f.ports.startWorkspace).not.toHaveBeenCalled();
    f.ports.session = () => 1;
    f.ports.pendingEdits = () => [{ session: 1, result: Promise.resolve(false) }];
    await expect(f.dispatch.regenerateLastReply()).resolves.toBe(false);
});

test('continue dispatch respects dry runs and stop retains synchronous legacy result', async () => {
    const f = fixture();
    await f.dispatch.Generate('continue', {}, true);
    expect(f.caller.Generate).toHaveBeenCalledWith('continue', {}, true);
    await f.dispatch.Generate('continue');
    expect(f.ports.startWorkspace).toHaveBeenCalledWith('continue');
    expect(f.dispatch.stopGeneration()).toBe(true);
});
