import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';
import { loadTsModule } from './helpers/load-ts-module.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

function read(relativePath) {
    return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

describe('world info card rendering', () => {
    test('switching books clears search through the command that restores the saved sort', () => {
        const source = read('app/lib/world-info/world-info.js');
        const selection = source.slice(source.indexOf('export async function selectWorldInfoEditorName('), source.indexOf('export async function selectWorldInfoEditorIndex('));
        expect(selection).toContain('applyWorldInfoSearchQuery(\'\')');
    });
    test('selection-dependent confirmation commands check their original selection after awaiting', () => {
        const source = read('app/lib/world-info/world-info-editor-ui.js');
        const sorting = source.slice(source.indexOf('async function promptApplyWorldInfoCurrentSorting()'), source.indexOf('async function bulkDeleteWorldInfoEntries('));
        const deletion = source.slice(source.indexOf('async function bulkDeleteWorldInfoEntries('), source.indexOf('async function bulkSetWorldInfoEntriesEnabled('));
        expect(sorting).toMatch(/captureSelectionGuard\(\)[\s\S]*await showLocalDialog[\s\S]*!isCurrent\(\)[\s\S]*session\.applySortingAsOrder/);
        expect(deletion).toMatch(/captureSelectionGuard\(\)[\s\S]*await showLocalDialog[\s\S]*!isCurrent\(\)[\s\S]*session\.deleteEntries/);
    });
    test('React owns entry list rather than the retired DOM renderer', () => {
        const source = read('app/lib/world-info/world-info.js');
        const workbench = read('app/world-info-workbench-panel.tsx');
        expect(source).not.toContain('displayWorldEntries');
        expect(workbench).toContain('data-world-info-react-entry={entry.uid}');
    });

    test('retired card renderer and form bindings are absent', () => {
        const source = read('app/lib/world-info/world-info.js');
        expect(source).not.toContain('createWorldEntryCard');
        expect(source).not.toContain('setupEditFormBindings');
        expect(source).not.toContain('renderCollapsedCard');
    });

    test('React renders the editable entry instead of a legacy form', () => {
        const source = read('app/lib/world-info/world-info.js');
        const workbench = read('app/world-info-workbench-entry-editor.tsx');
        expect(source).not.toContain('export async function getWorldEntry');
        expect(workbench).toContain('data-world-info-react-editor="active"');
        expect(workbench).toContain('data-world-info-react-field="content"');
    });

    test('React owns global activation separately from editor selection', () => {
        const selector = read('app/components/panels/WorldInfoGlobalSelector.tsx');
        const workbench = read('app/world-info-workbench-panel.tsx');
        const panel = read('app/components/panels/WorldInfoPanel.tsx');
        expect(selector).toContain('id="world_info"');
        expect(selector).toContain('id="wiGlobalCount"');
        expect(selector).toContain('useSyncExternalStore(runtime.subscribe, runtime.getSnapshot, runtime.getSnapshot)');
        expect(selector).toContain('type="checkbox"');
        expect(selector).toContain('runtime.setGlobalActiveNames(');
        expect(selector).toContain('runtime.selectEditorName(name)');
        expect(workbench).toContain('<WorldInfoGlobalSelector runtime={bridgeState.selectorRuntime} />');
        expect(panel).not.toContain('WorldInfoEditorMirror');
    });

    test('global selector replay has no Select2 or DOM-authority path', () => {
        for (const file of ['app/lib/world-info/world-info.js', 'app/lib/world-info/world-info-panel-ui.js', 'app/lib/world-info/world-info-book-sync.js']) {
            const source = read(file);
            expect(source).not.toContain('.select2(');
            expect(source).not.toContain('change.select2');
            expect(source).not.toContain('$(\'#world_info\')');
            expect(source).not.toContain('$(\'#world_editor_select\')');
        }
    });

    test('empty editor state makes new-entry prerequisite visible', () => {
        const workbench = read('app/world-info-workbench-panel.tsx');
        expect(workbench).toContain('disabled={!bridgeState.canCreateEntry}');
    });

    test('React global selector uses translated controls instead of Select2 language callbacks', () => {
        const source = read('app/components/panels/WorldInfoGlobalSelector.tsx');
        expect(source).toContain('translate(\'Select global World Info\')');
        expect(source).toContain('translate(\'Clear all\')');
        expect(source).toContain('translate(\'No matching World Info.\')');
        expect(read('app/lib/world-info/world-info-panel-ui.js')).not.toContain('getWorldInfoSelect2Language');
    });

    test('world info panel rehydrates selected editor after drawer remount', () => {
        const source = read('app/lib/world-info/world-info.js');
        const rehydrateStart = source.indexOf('export function rehydrateWorldInfoPanel');
        const rehydrateEnd = source.indexOf('export async function reloadEditor', rehydrateStart);
        const rehydrateSource = source.slice(rehydrateStart, rehydrateEnd);

        expect(rehydrateStart).toBeGreaterThanOrEqual(0);
        expect(rehydrateEnd).toBeGreaterThan(rehydrateStart);
        expect(rehydrateSource).toContain('syncWorldInfoSettingsUi();');
        expect(rehydrateSource).not.toContain('mountWorldInfoEditorMirror');
        expect(rehydrateSource).toContain('Array.isArray(world_names) && world_names.includes(selectedName)');
        expect(rehydrateSource).toContain('void showWorldEditor(selectedName);');
        expect(rehydrateSource).toContain('resetEmptyEditor = true');
        expect(rehydrateSource).toContain('} else if (resetEmptyEditor) {');
        expect(rehydrateSource).toContain('void hideWorldEditor();');
    });

    test('opening world info closes unpinned drawers while retaining pinned ones', async () => {
        const { createWorkspaceDrawerService } = await loadTsModule('app/lib/workspace-drawer-domain.ts');
        const drawers = [
            { id: 'WorldInfo', open: false, pinned: false },
            { id: 'right-nav-panel', open: true, pinned: false },
            { id: 'left-nav-panel', open: true, pinned: true },
        ];
        const service = createWorkspaceDrawerService({ get: id => drawers.find(drawer => drawer.id === id), list: () => drawers, read: () => null, write: () => {}, notify: () => {} });
        await service.open('WorldInfo');
        expect(drawers.map(drawer => drawer.open)).toEqual([true, false, true]);
        service.close('WorldInfo');
        service.setPinned('right-nav-panel', true);
        drawers[1].open = true;
        await service.open('WorldInfo');
        expect(drawers.map(drawer => drawer.open)).toEqual([true, true, true]);
    });

    test('world book deletion confirmations default to cancel and mark destructive actions', () => {
        const source = read('app/lib/world-info/world-info-book-ui.js');
        const deleteSource = source.slice(
            source.indexOf('async function deleteWorldInfoWithCascade'),
            source.indexOf('async function deleteCurrentWorldInfo'),
        );

        expect(deleteSource).toContain('initialFocus: \'cancel\'');
        expect(deleteSource).toContain('id: \'cancel\', label: t`Cancel`');
        expect(deleteSource).toContain('id: \'delete\', label: t`Delete`, variant: \'destructive\'');
        expect(deleteSource).toContain('id: \'all\', label: t`Delete ${worldInfos.length} linked world book(s)`, variant: \'destructive\'');
        expect(deleteSource).toContain('This action is irreversible!');
    });

    test('world info drawer stays reachable on mobile and tablet widths', () => {
        const styles = read('app/styles/world-info-workbench.world-info-drawer-geometry-styles.styles.ts');
        const host = read('app/components/workspace/WorkspaceHost.tsx');
        const panel = read('app/components/panels/WorldInfoPanel.tsx');

        expect(styles).toMatch(/export const worldInfoDrawerGeometryStyles = stylex\.create\(\{/);
        expect(styles).toContain('\':is(.openDrawer)\'');
        expect(styles).toContain('\':is(.wi-more-menu-open)\'');
        expect(styles).toContain('zIndex: \'4010\'');
        expect(styles).toContain('width: stylex.firstThatWorks(\'100dvw !important\', \'100vw !important\')');
        expect(styles).toContain('maxHeight: \'calc(100dvh - var(--topBarBlockSize))\'');
        expect(styles).toContain('\'calc(100vh - var(--topBarBlockSize)) !important\'');
        expect(styles).toContain('\'calc(100dvh - var(--topBarBlockSize)) !important\'');
        expect(styles).toContain('const legacyDynamicViewportFallback = \'@supports not (height: 1dvh)\'');
        expect(styles).toContain('height: \'calc(100dvh - var(--topBarBlockSize) - 54px)\'');
        expect(styles).toContain('overflowY: \'auto\'');
        expect(host).toContain('worldInfoDrawerGeometryStyles.drawer');
        expect(panel).toContain('const holder = stylex.props(worldInfoDrawerGeometryStyles.holder, dragDropStyles.target);');
        expect(panel).toContain('id="wi-holder" {...holder} className={`margin5 wi-workbench ${holder.className ?? \'\'}`}');
    });

    test('world info drawer keeps the remaining top menu drawers in the top bar', () => {
        const indexHtml = read('app/components/workspace/WorkspaceHost.tsx');

        // sys-settings-button hosted the retired rm_api_block drawer,
        // advanced-formatting-button hosted the retired AdvancedFormatting
        // drawer, ai-config-button hosted the retired AI Response
        // Configuration drawer, and user-settings-button hosted the
        // user-settings drawer merged into Settings; all four are gone.
        // settings-panel-button is the legacy icon entry for the React
        // SettingsPanel drawer.
        const drawerHosts = indexHtml
            .split('\n')
            .filter(line => /id="(WI-SP-button|settings-panel-button|regex-panel-button|leftNavHolder|rightNavHolder)"/.test(line))
            .map(line => line.match(/id="([^"]+)"/)?.[1]);
        expect(drawerHosts).toEqual([
            'WI-SP-button',
            'settings-panel-button',
            'regex-panel-button',
            'leftNavHolder',
            'rightNavHolder',
        ]);
    });

    test('entry active toggle color is independent from entry state', () => {
        const source = read('app/lib/world-info/world-info.js');

        expect(read('app/world-info-workbench-parts.tsx')).toContain('const enabled = enabledOverride ?? !entry.disabled;');
        expect(source).not.toContain('light.addClass(\'wi-status-enabled-constant\');');
        expect(source).not.toContain('light.addClass(\'wi-status-enabled-keyword\');');
    });

    test('content remains editable in the React workbench', () => {
        const source = read('app/world-info-workbench-entry-editor.tsx');
        expect(source).toContain('data-world-info-react-field="content"');
        expect(source).toContain('translate(\'Injected content\')');
    });

    test('world info workbench retires legacy editor panel and keeps React host inside wi-holder', () => {
        const panelTsx = read('app/components/panels/WorldInfoPanel.tsx');
        expect(panelTsx).toContain('id="wi-holder"');
        expect(panelTsx).toContain('<WorkspaceWorldInfoPanel />');
        expect(panelTsx).toContain('id="world_import_file"');
        expect(panelTsx).not.toContain('id="wiEditorPanel"');
        expect(panelTsx).not.toContain('id="world_popup"');
        expect(panelTsx).not.toContain('id="wiGlobalPanel"');
    });

    test('react world info host becomes sole visible owner and hides legacy workbench children', () => {
        const script = read('app/lib/characters/world-info-runtime.js');
        const presenter = read('app/lib/world-info/world-info.js');
        const owner = read('app/lib/characters/world-info-owner.js');
        const bridge = read('app/lib/workspace/panels-bridge.js');

        expect(bridge).not.toContain('groupAuthoring');
        expect(bridge).not.toContain('isReactWorkspacePanelEnabled');
        expect(owner).toContain('function hideLegacyWorkbench(hidden');
        expect(owner).toContain('workbench.dataset.worldInfoVisibleOwner = hidden ? \'react\' : \'legacy\'');
        expect(owner).toContain('legacyWorldInfoHiddenByReact');
        expect(owner).toContain('setAttribute(\'inert\'');
        expect(presenter).toContain('// Sole-owner: React host owns the workbench; legacy editor stays hidden/inert.');
        expect(script).not.toContain('revealGlobalPanel');
        expect(script).not.toContain('setWorldInfoActivationRulesVisible');
        expect(owner).toContain('const workbench = document.getElementById(\'wi-holder\')');
        expect(presenter).toContain('hideLegacyWorkbench(true)');
    });

});
