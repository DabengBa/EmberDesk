import { expect, jest, test } from '@jest/globals';
import { initializeWorkspaceUi } from '../app/lib/workspace-startup.ts';
import { bindWorkspacePanelDismissal } from '../app/lib/workspace-drawer-domain.ts';

test('workspace UI composition retains startup order', () => {
    const events = [];
    const task = name => () => events.push(name);
    initializeWorkspaceUi({ installPopupRuntime: task('popup'), installContexts: task('contexts'), bindNumericInputWheel: task('wheel'), bindDismissal: task('dismissal'), initStandaloneMode: task('pwa'), patchMarkdownProcessor: task('patch'), addDOMPurifyHooks: task('purify'), reloadMarkdownProcessor: task('reload'), applyBrowserFixes: task('browser') });
    expect(events).toEqual(['popup', 'contexts', 'wheel', 'dismissal', 'pwa', 'patch', 'purify', 'reload', 'browser']);
});

test('dismissal handles escape and passes pointer targets to export and drawer owners', () => {
    const handlers = {};
    const page = { addEventListener: (type, fn) => { handlers[type] = fn; }, documentElement: { addEventListener: (type, fn) => { handlers[type] = fn; } } };
    const dismissal = { key: jest.fn(() => true), pointer: jest.fn() };
    const drawer = { handleOutsidePointer: jest.fn() };
    class ElementStub { closest(selector) { return selector === '#export_button' ? this : null; } }
    bindWorkspacePanelDismissal({ page, ElementType: ElementStub, createExportDismissal: () => dismissal, getDrawerService: () => drawer });
    const key = { key: 'Escape', preventDefault: jest.fn(), stopImmediatePropagation: jest.fn() };
    handlers.keydown(key);
    expect(dismissal.key).toHaveBeenCalledWith('Escape');
    expect(key.preventDefault).toHaveBeenCalled();
    expect(key.stopImmediatePropagation).toHaveBeenCalled();
    const target = new ElementStub();
    handlers.touchstart({ target });
    handlers.mousedown({ target: { parentElement: target } });
    expect(dismissal.pointer).toHaveBeenCalledTimes(2);
    expect(dismissal.pointer).toHaveBeenCalledWith(true, false);
    expect(drawer.handleOutsidePointer).toHaveBeenCalledWith(target);
});
