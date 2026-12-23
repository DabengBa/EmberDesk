import { expect, vi, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';

test('import busy state updates native controls and clears its toast', () => {
    const source = stripTypeScriptTypes(readFileSync(new URL('../app/lib/world-info/world-info-import-runtime-state.ts', import.meta.url), 'utf8'), { mode: 'strip' });
    const from = source.indexOf('    let worldInfoImportBusy');
    const to = source.indexOf('    return {', from);
    const icon = { classList: { remove: vi.fn(), add: vi.fn() } };
    const input = {};
    const menu = { querySelector: () => icon, classList: { toggle: vi.fn() }, setAttribute: vi.fn() };
    const toastr = { info: vi.fn(() => ({})), clear: vi.fn() };
    const helper = runInNewContext(`(() => { ${source.slice(from, to)}; return setWorldImportBusy; })()`, {
        document: { querySelector: selector => selector === '#world_import_file' ? input : menu },
        toastr, t: strings => strings[0],
    });    helper(true);
    expect(input.disabled).toBe(true);
    expect(menu.classList.toggle).toHaveBeenCalledWith('disabled', true);
    expect(menu.setAttribute).toHaveBeenCalledWith('aria-disabled', 'true');
    expect(icon.classList.add).toHaveBeenCalledWith('fa-spinner', 'fa-spin');
    helper(false);
    expect(input.disabled).toBe(false);
    expect(icon.classList.add).toHaveBeenCalledWith('fa-file-import');
    expect(toastr.clear).toHaveBeenCalledTimes(1);
});

test('batch progress updates the notification node and cancellation without jQuery methods', async () => {
    const source = stripTypeScriptTypes(readFileSync(new URL('../app/lib/world-info/world-info-import-runtime-progress.ts', import.meta.url), 'utf8'), { mode: 'strip' });
    const from = source.indexOf('    function updateWorldInfoBatchProgress');
    const to = source.indexOf('    return {', from);
    const button = { addEventListener: vi.fn((_event, handler) => { button.handler = handler; }) };
    const message = { setAttribute: vi.fn() }, title = {}, progress = { style: {} };
    const node = { querySelector: selector => ({ '.toast-title': title, '.toast-message': message, '.toast-progress': progress, '.world-info-batch-cancel': button })[selector] };
    const setHtml = vi.fn();
    const make = runInNewContext(`(() => { ${source.slice(from, to)}; return updateWorldInfoBatchProgress; })()`, {
        state: { getImportToast: () => [node], setImportToast: vi.fn() }, toastr: { info: vi.fn() },
        setNotificationHtml: setHtml, buildWorldInfoBatchProgressHtml: () => 'safe html', t: strings => strings[0],
        showLocalDialog: async () => ({ action: 'stop' }),
    });
    const batchState = {};
    make(batchState, 0, 2, { name: 'a.json' });
    expect(title.textContent).toBe('Importing World Info');
    expect(setHtml).toHaveBeenCalledWith(message, 'safe html');
    expect(progress.style.width).toBe('50%');
    await button.handler({ currentTarget: button });
    expect(button.disabled).toBe(true);
    expect(button.textContent).toBe('Cancelling...');
    expect(batchState.cancelRequested).toBe(true);
    expect(batchState.cancelPromptOpen).toBe(false);
});

test('batch progress also accepts a native notification handle', async () => {
    const source = stripTypeScriptTypes(readFileSync(new URL('../app/lib/world-info/world-info-import-runtime-progress.ts', import.meta.url), 'utf8'), { mode: 'strip' });
    const from = source.indexOf('    function updateWorldInfoBatchProgress');
    const to = source.indexOf('    return {', from);
    const button = { addEventListener: vi.fn((_event, handler) => { button.handler = handler; }) };
    const message = { setAttribute: vi.fn() }, title = {}, progress = { style: {} };
    const node = { nodeType: 1, querySelector: selector => ({ '.toast-title': title, '.toast-message': message, '.toast-progress': progress, '.world-info-batch-cancel': button })[selector] };
    const setHtml = vi.fn();
    const make = runInNewContext(`(() => { ${source.slice(from, to)}; return updateWorldInfoBatchProgress; })()`, {
        state: { getImportToast: () => node, setImportToast: vi.fn() }, toastr: { info: vi.fn() },
        setNotificationHtml: setHtml, buildWorldInfoBatchProgressHtml: () => 'content', t: strings => strings[0],
        showLocalDialog: async () => ({ action: 'stop' }),
    });
    const batchState = {};
    make(batchState, 1, 2, { name: 'b.json' });
    expect(setHtml).toHaveBeenCalledWith(message, 'content');
    expect(progress.style.width).toBe('100%');
    await button.handler({ currentTarget: button });
    expect(batchState.cancelRequested).toBe(true);
});
