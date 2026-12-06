import { expect, test } from '@jest/globals';
import { readRepoFile } from './helpers/frontend-compatibility-contract.js';

test('World Info workbench is a declarative WorkspaceHost descendant', () => {
    const host = readRepoFile('app/components/workspace/WorkspaceHost.tsx');
    const panel = readRepoFile('app/components/panels/WorldInfoPanel.tsx');
    const owner = readRepoFile('app/components/workspace/WorkspaceWorldInfoPanel.tsx');
    const bridge = readRepoFile('app/compat/world-info-panel-props.ts');
    const runtime = readRepoFile('app/compat/workspace-runtime.ts');

    expect(host).toContain('<WorldInfoPanel selectorRuntime=');
    expect(panel).toContain('<WorkspaceWorldInfoPanel />');
    expect(owner).toContain("useSyncExternalStore(subscribeWorldInfoPanelProps, getWorldInfoPanelProps, getWorldInfoServerProps)");
    expect(bridge).toContain("'emberdesk:world-info-panel-props'");
    expect(owner).toContain("lazy(() => import('../../world-info-workbench')");
    expect(owner).toContain('id="emberdesk-react-world-info-panel-host"');
    expect(owner).toContain('data-doc-id="feature.world_info_panel"');
    expect(owner).toContain('legacyBoundary="activation-import-regex-prompt-delete"');
    expect(owner).not.toContain('createWorkspacePortalMount');
    expect(bridge).toContain('export function publishWorldInfoPanelProps');
    expect(bridge).toContain('export function clearWorldInfoPanelProps');
    expect(runtime).toContain("export * from '../compat/world-info-panel-props';");
});

test('native World Info publishes ordered snapshots instead of mounting a second writer', () => {
    const script = readRepoFile('public/script.js');
    const panelModule = readRepoFile('app/workspace-panels.tsx');

    expect(script).toContain("from '/react/login/workspace/runtime.js'");
    expect(script).toContain('publishWorldInfoPanelProps,');
    expect(script).toContain('clearWorldInfoPanelProps,');
    expect(script).toContain('const publishReactWorldInfoPanelSnapshot = createWorldInfoMountScheduler(async () => {');
    expect(script).toContain("await getWorldInfoReactBridgeStateAsync();");
    expect(script).toContain('publishWorldInfoPanelProps({');
    expect(script).toContain('commands: getWorldInfoReactCommands()');
    expect(script).not.toContain("mountWorkspacePanelHost({\n        kind: 'worldInfo'");
    expect(script).not.toContain('function ensureWorldInfoReactHost()');
    expect(script).not.toContain('void mountReactWorldInfoPanel();');

    const openBlock = script.match(/export async function openWorkspaceShellWorldInfo\([\s\S]*?\n\}/)?.[0] ?? '';
    expect(openBlock).toContain("await openWorkspaceChildSlotHost('WorldInfo', { preserveOpenDrawers });");
    expect(openBlock.indexOf('publishReactWorldInfoPanelSnapshot()')).toBeGreaterThan(openBlock.indexOf("openWorkspaceChildSlotHost('WorldInfo'"));
    expect(openBlock.indexOf('publishReactWorldInfoPanelSnapshot()')).toBeLessThan(openBlock.indexOf("ensureWorkspaceShellDeferredPanel('world-info-body')"));

    expect(panelModule).not.toContain('WorldInfoWorkbenchPanel');
    expect(panelModule).not.toContain('WorldInfoWorkspacePanel');
    expect(panelModule).not.toContain("case 'worldInfo':");
    expect(panelModule).not.toContain("case 'mainChatMessageList':");
    expect(panelModule).not.toContain("case 'characterAuthoring':");
});

test('the typed World Info publication bridge notifies and clears subscriptions', async () => {
    const bridge = await import('../app/compat/world-info-panel-props.ts');
    const listeners = new Set();
    const previousDocument = globalThis.document;
    const previousProps = globalThis.__emberDeskWorldInfoPanelProps;
    globalThis.document = {
        addEventListener(type, listener) {
            if (type === bridge.WORLD_INFO_PANEL_PROPS_EVENT) listeners.add(listener);
        },
        removeEventListener(type, listener) {
            if (type === bridge.WORLD_INFO_PANEL_PROPS_EVENT) listeners.delete(listener);
        },
        dispatchEvent(event) {
            if (event.type === bridge.WORLD_INFO_PANEL_PROPS_EVENT) {
                for (const listener of [...listeners]) listener();
            }
            return true;
        },
    };
    bridge.clearWorldInfoPanelProps();
    try {
        const props = { state: { worldNames: ['Alpha'] }, commands: {}, runtime: {} };
        let notifications = 0;
        const unsubscribe = bridge.subscribeWorldInfoPanelProps(() => { notifications += 1; });
        bridge.publishWorldInfoPanelProps(props);
        expect(bridge.getWorldInfoPanelProps()).toBe(props);
        expect(notifications).toBe(1);

        bridge.clearWorldInfoPanelProps();
        expect(bridge.getWorldInfoPanelProps()).toBeNull();
        expect(notifications).toBe(2);

        unsubscribe();
        bridge.publishWorldInfoPanelProps(props);
        expect(notifications).toBe(2);
    } finally {
        bridge.clearWorldInfoPanelProps();
        globalThis.document = previousDocument;
        globalThis.__emberDeskWorldInfoPanelProps = previousProps;
    }
});
