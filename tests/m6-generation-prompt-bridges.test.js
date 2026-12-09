import { expect, jest, test } from '@jest/globals';
import { createGenerationPromptBridges } from '../app/lib/generation/prompt-bridges.js';

function fixture(overrides = {}) {
    const storage = {};
    const panelService = jest.fn(() => ({ subscribe: jest.fn(), getState: jest.fn() }));
    const ports = {
        storage,
        createPromptPanelService: panelService,
        settings: () => ({ stream_openai: true }),
        order: () => [],
        ensureOrder: jest.fn(),
        save: jest.fn(),
        syncTools: jest.fn(),
        uuid: () => 'uuid',
        dirty: () => true,
        normalizePipeline: value => value,
        triggerTag: () => 'trigger',
        toolNames: () => ['tool'],
        modelNames: () => ['gpt'],
        count: jest.fn(),
        lastRunCounts: () => ({ a: 3 }),
        bindEvents: jest.fn(),
        openInspector: jest.fn(),
        characterSelected: () => true,
        usesWorkspaceGeneration: () => true,
        getWorkspaceGenerationTarget: () => ({ version: 2, history: [1] }),
        hasContinuableReply: () => true,
        getChat: () => [{ mes: 'hi' }],
        previewWorkspaceGeneration: jest.fn(async () => 'workspace-preview'),
        previewNextGenerationRequest: jest.fn(async () => 'legacy-preview'),
        closeInspector: jest.fn(),
        ...overrides,
    };
    return { ports, storage, panelService, bridges: createGenerationPromptBridges(ports) };
}

test('prompt panel bridge is cached and wires all live ports once', () => {
    const { ports, bridges, panelService } = fixture();
    const presetService = { subscribe: jest.fn() };
    const first = bridges.getPromptPanelBridge(presetService);
    expect(bridges.getPromptPanelBridge(presetService)).toBe(first);
    expect(panelService).toHaveBeenCalledTimes(1);
    const panelPorts = panelService.mock.calls[0][0];
    expect(panelPorts.dirty()).toBe(true);
    expect(panelPorts.toolNames()).toEqual(['tool']);
    panelPorts.ensureOrder();
    expect(ports.ensureOrder).toHaveBeenCalledTimes(1);
    // The returned live array is what prompt-panel-service mutates with .push.
    expect(Array.isArray(panelPorts.ensureOrder())).toBe(true);
    panelPorts.openInspector();
    expect(ports.openInspector).toHaveBeenCalledTimes(1);
    expect(ports.storage.__emberDeskPromptPanelBridge).toBe(first);
});

test('inspector bridge computes actions from the workspace target and routes preview', async () => {
    const { ports, bridges } = fixture();
    const bridge = bridges.getPromptInspectorBridge();
    expect(bridges.getPromptInspectorBridge()).toBe(bridge);
    expect(bridge.actions()).toEqual(['send', 'regenerate', 'continue']);
    await expect(bridge.preview(2, 'regenerate')).resolves.toBe('workspace-preview');
    expect(ports.previewWorkspaceGeneration).toHaveBeenCalledWith(2, 'regenerate');
    expect(ports.previewNextGenerationRequest).not.toHaveBeenCalled();
    bridge.close();
    expect(ports.closeInspector).toHaveBeenCalledTimes(1);
});

test('legacy preview path and absent workspace history keep send-only actions', async () => {
    const { ports, bridges } = fixture({
        usesWorkspaceGeneration: () => false,
        getWorkspaceGenerationTarget: () => null,
    });
    const bridge = bridges.getPromptInspectorBridge();
    expect(bridge.actions()).toEqual(['send']);
    await expect(bridge.preview(3)).resolves.toBe('legacy-preview');
    expect(ports.previewNextGenerationRequest).toHaveBeenCalledWith({ round: 3 });
});

test('panel uses the prompt and preset services and preserves the live order array', () => {
    const order = [];
    const { ports, bridges, panelService } = fixture({ order: () => order });
    const presetService = { subscribe: jest.fn() };
    bridges.getPromptPanelBridge(presetService);
    const panelPorts = panelService.mock.calls[0][0];
    const changed = () => {};
    panelPorts.bindEvents(changed);
    expect(ports.bindEvents).toHaveBeenCalledWith(presetService, changed);
    expect(panelPorts.ensureOrder()).toBe(order);
    order.push({ identifier: 'existing' });
    expect(panelPorts.ensureOrder()).toBe(order);
    expect(ports.ensureOrder).toHaveBeenCalledTimes(1);
});

test('panel does not create an order when there is no active character', () => {
    const { ports, bridges, panelService } = fixture({ characterSelected: () => false });
    bridges.getPromptPanelBridge({});
    expect(panelService.mock.calls[0][0].ensureOrder()).toEqual([]);
    expect(ports.ensureOrder).not.toHaveBeenCalled();
});

