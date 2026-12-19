import { afterEach, expect, vi, test } from 'vitest';

vi.doMock('../app/compat/workspace-notifications.js', () => ({ default: { info: vi.fn(), success: vi.fn(), warning: vi.fn(), error: vi.fn(), clear: vi.fn() } }));

vi.doMock('../app/lib/dom/RossAscends-mods.js', () => ({ shouldSendOnEnter: () => true }));
vi.doMock('../app/lib/i18n/runtime.ts', () => ({ t: strings => strings.join(''), translate: text => text }));
vi.doMock('../app/lib/settings/power-user.js', () => ({ toastPositionClasses: [] }));
vi.doMock('../app/lib/utils/index.ts', () => ({
    loadFileToDocument: vi.fn(async () => {}),
    removeFromArray: (array, item) => { const index = array.indexOf(item); if (index >= 0) array.splice(index, 1); },
    runAfterAnimation: (_element, callback) => { void callback(); },
    uuidv4: () => 'popup-id',
}));

afterEach(async () => {
    const { Popup } = await import('../app/lib/dialogs/popup.js');
    Popup.util.popups.length = 0;
    Popup.util.lastResult = null;
});

test('constructing a popup requires the React runtime', async () => {
    const { Popup, POPUP_TYPE, installPopupRuntime } = await import('../app/lib/dialogs/popup.js');
    expect(() => new Popup('content', POPUP_TYPE.CONFIRM)).toThrow(/popup.*runtime/i);
    expect(() => installPopupRuntime(null)).toThrow(TypeError);
});

test('consumers receive synchronous references and keep the runtime result and callbacks', async () => {
    const { Popup, POPUP_TYPE, POPUP_RESULT, installPopupRuntime } = await import('../app/lib/dialogs/popup.js');
    const result = Promise.resolve('saved input');
    const refs = { dlg: { open: true }, content: {}, okButton: {}, closeButton: {} };
    const runtime = { refs, show: vi.fn(() => result), complete: vi.fn(() => result), setAutoFocus: vi.fn() };
    const factory = vi.fn(() => runtime);
    installPopupRuntime(factory);
    const content = {};
    const options = { onOpen: vi.fn(), onClosing: vi.fn(), onClose: vi.fn(), customInputs: [{ id: 'enabled' }] };
    const popup = new Popup(content, POPUP_TYPE.INPUT, 'initial', options);

    expect(popup.dlg).toBe(refs.dlg);
    expect(popup.content).toBe(refs.content);
    expect(popup.okButton).toBe(refs.okButton);
    expect(factory).toHaveBeenCalledWith(expect.objectContaining({ popup, content, inputValue: 'initial', options }));
    expect(popup.onClosing).toBe(options.onClosing);
    expect(popup.onOpen).toBe(options.onOpen);
    expect(popup.onClose).toBe(options.onClose);
    expect(Popup.util.isPopupOpen()).toBe(true);
    expect(popup.show()).toBe(result);
    popup.setAutoFocus({ applyAutoFocus: true });
    expect(runtime.setAutoFocus).toHaveBeenCalledWith({ applyAutoFocus: true });
    expect(popup.completeAffirmative()).toBe(result);
    popup.completeNegative();
    popup.completeCancelled();
    expect(runtime.complete.mock.calls).toEqual([[POPUP_RESULT.AFFIRMATIVE], [POPUP_RESULT.NEGATIVE], [POPUP_RESULT.CANCELLED]]);

    const { services } = factory.mock.calls[0][0];
    popup.value = 'saved input';
    popup.result = POPUP_RESULT.AFFIRMATIVE;
    popup.inputResults = new Map([['enabled', true]]);
    services.recordResult();
    expect(Popup.util.lastResult).toEqual({ value: 'saved input', result: POPUP_RESULT.AFFIRMATIVE, inputResults: popup.inputResults });
    services.dispose();
    expect(Popup.util.isPopupOpen()).toBe(false);
    expect(Popup.util.popups).toEqual([]);
});

test('callGenericPopup forwards input cancellation without converting its value', async () => {
    const { callGenericPopup, installPopupRuntime, POPUP_TYPE } = await import('../app/lib/dialogs/popup.js');
    const show = vi.fn(async () => false);
    installPopupRuntime(() => ({ refs: { dlg: { open: false } }, show, complete: vi.fn(), setAutoFocus: vi.fn() }));
    expect(await callGenericPopup('Input', POPUP_TYPE.INPUT, 'draft', { rows: 2 })).toBe(false);
    expect(show).toHaveBeenCalledTimes(1);
});
