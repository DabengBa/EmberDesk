import { expect, vi, test } from 'vitest';

vi.doMock('../public/scripts/notifications.js', () => ({ default: { info: vi.fn(), success: vi.fn(), warning: vi.fn(), error: vi.fn(), clear: vi.fn() } }));

const settings = { tool_bindings: [] };
const tools = [];
const save = vi.fn();
vi.doMock('../public/scripts/events.js', () => ({ eventSource: { on: vi.fn() }, event_types: { SETTINGS_LOADED: 'settings' } }));
vi.doMock('../public/scripts/feature-settings.js', () => ({ feature_settings: settings }));
vi.doMock('../public/scripts/workspace-panels-react-bridge.js', () => ({ loadWorkspacePanelsModule: vi.fn() }));
vi.doMock('../public/scripts/main-chat-composer-service.js', () => ({ setComposerValue: vi.fn() }));
vi.doMock('../public/scripts/popup.js', () => ({ callGenericPopup: vi.fn(), Popup: class {}, POPUP_RESULT: {}, POPUP_TYPE: {} }));
vi.doMock('../public/scripts/i18n.js', () => ({ t: () => '' }));
vi.doMock('../public/scripts/tool-calling.js', () => ({ ToolManager: {
    tools,
    registerFunctionTool: vi.fn(), unregisterFunctionTool: vi.fn(),
} }));
const { installSharedSettingsSave, resetSharedSettingsSave } = await import('/react/login/workspace/settings.js');

test('synchronous shell calls require one installed service and delegate to the same instance', async () => {
    const api = await import('../public/scripts/tool-bindings.js');
    expect(() => api.getToolBindings()).toThrow('Tool bindings service factory must be installed');
    expect(() => api.reloadUserToolBindings()).toThrow('Tool bindings service factory must be installed');
    expect(() => api.syncPipelineToolBindings(['reply'])).toThrow('Tool bindings service factory must be installed');
    await expect(api.init()).rejects.toThrow('Tool bindings service factory must be installed');
    const instance = { getBindings: vi.fn(() => [{ name: 'reply' }]), refresh: vi.fn(), syncPipeline: vi.fn() };
    const factory = vi.fn(() => instance);
    expect(api.installToolBindingsServiceFactory(factory)).toBe(instance);
    expect(api.installToolBindingsServiceFactory(factory)).toBe(instance);
    expect(factory).toHaveBeenCalledTimes(1);
    expect(api.getToolBindings()).toEqual([{ name: 'reply' }]);
    expect(api.reloadUserToolBindings()).toBeUndefined();
    expect(api.syncPipelineToolBindings(['reply'], { activate: true })).toBeUndefined();
    expect(instance.refresh).toHaveBeenCalledTimes(2);
    expect(instance.syncPipeline).toHaveBeenCalledWith(['reply'], { activate: true });
    globalThis.document = { addEventListener: vi.fn(), getElementById: vi.fn(() => null) };
    installSharedSettingsSave(save);
    try {
        await api.init();
        expect(instance.refresh).toHaveBeenCalledTimes(3);
    } finally {
        resetSharedSettingsSave();
        delete globalThis.document;
    }
});
