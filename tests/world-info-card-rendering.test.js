import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from '@jest/globals';
import { loadTsModule } from './helpers/load-ts-module.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

function read(relativePath) {
    return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

function getTopSettingsDrawerIds(indexHtml) {
    const tagPattern = /<\/?div\b[^>]*>/gi;
    const stack = [];
    const drawers = [];
    let inTopSettings = false;
    let topSettingsDepth = -1;
    let match;

    while ((match = tagPattern.exec(indexHtml)) !== null) {
        const tag = match[0];
        const isClose = tag.startsWith('</');

        if (!isClose) {
            const id = tag.match(/id="([^"]+)"/)?.[1] ?? '';
            const className = tag.match(/className="([^"]+)"/)?.[1] ?? '';

            if (id === 'top-settings-holder') {
                inTopSettings = true;
                topSettingsDepth = stack.length;
            } else if (inTopSettings && stack.length === topSettingsDepth + 1 && /\bdrawer\b/.test(className)) {
                drawers.push(id);
            }

            stack.push({ id, className });
        } else {
            const openTag = stack.pop();

            if (openTag?.id === 'top-settings-holder') {
                break;
            }
        }
    }

    return drawers;
}

describe('world info card rendering', () => {
    test('switching books clears search through the command that restores the saved sort', () => {
        const source = read('public/scripts/world-info.js');
        const selection = source.slice(source.indexOf('export async function selectWorldInfoEditorName('), source.indexOf('export async function selectWorldInfoEditorIndex('));
        expect(selection).toContain('applyWorldInfoSearchQuery(\'\')');
    });
    test('selection-dependent confirmation commands check their original selection after awaiting', () => {
        const source = read('public/scripts/world-info-editor-ui.js');
        const sorting = source.slice(source.indexOf('async function promptApplyWorldInfoCurrentSorting()'), source.indexOf('async function bulkDeleteWorldInfoEntries('));
        const deletion = source.slice(source.indexOf('async function bulkDeleteWorldInfoEntries('), source.indexOf('async function bulkSetWorldInfoEntriesEnabled('));
        expect(sorting).toMatch(/captureSelectionGuard\(\)[\s\S]*await showLocalDialog[\s\S]*!isCurrent\(\)[\s\S]*session\.applySortingAsOrder/);
        expect(deletion).toMatch(/captureSelectionGuard\(\)[\s\S]*await showLocalDialog[\s\S]*!isCurrent\(\)[\s\S]*session\.deleteEntries/);
    });
    test('React owns entry list rather than the retired DOM renderer', () => {
        const source = read('public/scripts/world-info.js');
        const workbench = read('app/world-info-workbench-panel.tsx');
        expect(source).not.toContain('displayWorldEntries');
        expect(workbench).toContain('data-world-info-react-entry={entry.uid}');
    });

    test('retired card renderer and form bindings are absent', () => {
        const source = read('public/scripts/world-info.js');
        expect(source).not.toContain('createWorldEntryCard');
        expect(source).not.toContain('setupEditFormBindings');
        expect(source).not.toContain('renderCollapsedCard');
    });

    test('React renders the editable entry instead of a legacy form', () => {
        const source = read('public/scripts/world-info.js');
        const workbench = read('app/world-info-workbench-entry-editor.tsx');
        expect(source).not.toContain('export async function getWorldEntry');
        expect(workbench).toContain('data-world-info-react-editor="active"');
        expect(workbench).toContain('data-world-info-react-field="content"');
    });

    test('more menu opener and items support keyboard operation', () => {
        const panelHtml = read('public/panels/world-info-body.html');
        expect(panelHtml).toContain('id="world_more_menu" class="menu_button fa-solid fa-ellipsis" role="button" tabindex="0"');
    });

    test('entry template exposes the collapsed card shell before edit controls', () => {
        const host = read('app/components/workspace/WorkspaceHostTagViewTemplates.tsx') + read('app/components/workspace/WorkspaceHostTemplates.tsx');
        const templateStart = host.indexOf('<WorldEntryTemplate />');
        const templateEnd = host.indexOf('<div id="character_template"', templateStart);
        const entryTemplate = read('app/components/workspace/WorldEntryTemplate.tsx');
        expect(entryTemplate).toContain('<div id="entry_edit_template" className="template_element">');
        const cardIndex = entryTemplate.indexOf('<div className="world_entry">');
        const editIndex = entryTemplate.indexOf('<div className="world_entry_edit">');

        expect(templateStart).toBeGreaterThanOrEqual(0);
        expect(templateEnd).toBeGreaterThan(templateStart);
        expect(cardIndex).toBeGreaterThanOrEqual(0);
        expect(editIndex).toBeGreaterThan(cardIndex);
        expect(entryTemplate).toContain('className="wi-card-expand-button fa-solid fa-chevron-right"');
        expect(entryTemplate).toContain('aria-expanded="false"');
        expect(entryTemplate).toContain('aria-label="Expand entry"');
        expect(entryTemplate).toContain('data-i18n="[title]Expand entry"');
        expect(entryTemplate).toContain('<div className="inline-drawer-content inline-drawer-outlet flex-container paddingBottom5px wide100p">');
    });

    test('collapsed cards expose explicit controls instead of hidden click targets', () => {
        const indexHtml = read('app/components/workspace/WorldEntryTemplate.tsx');
        const source = read('public/scripts/world-info.js');

        expect(indexHtml).toContain('className="wi-card-position-control"');
        expect(indexHtml).toContain('name="position"');
        expect(indexHtml).toContain('className="wi-card-active-toggle killSwitch"');
        expect(source).not.toContain('worldEntriesList.find(');
        expect(read('app/world-info-workbench-parts.tsx')).toContain('data-world-info-react-entry-toggle');
    });

    test('React owns global activation separately from editor selection', () => {
        const selector = read('app/components/panels/WorldInfoGlobalSelector.tsx');
        const mirror = read('app/components/panels/WorldInfoEditorMirror.tsx');
        const workbench = read('app/world-info-workbench-panel.tsx');
        const html = read('public/panels/world-info-body.html');
        expect(selector).toContain('id="world_info"');
        expect(selector).toContain('id="wiGlobalCount"');
        expect(selector).toContain('useSyncExternalStore(runtime.subscribe, runtime.getSnapshot, runtime.getSnapshot)');
        expect(selector).toContain('type="checkbox"');
        expect(selector).toContain('runtime.setGlobalActiveNames(');
        expect(selector).toContain('runtime.selectEditorName(name)');
        expect(workbench).toContain('<WorldInfoGlobalSelector runtime={bridgeState.selectorRuntime} />');
        expect(mirror).toContain('id="world_editor_select" hidden');
        expect(html).not.toContain('id="world_info_editor_mirror_host"');
    });

    test('global selector replay has no Select2 or DOM-authority path', () => {
        for (const file of ['public/scripts/world-info.js', 'public/scripts/world-info-panel-ui.js', 'public/scripts/world-info-book-sync.js']) {
            const source = read(file);
            expect(source).not.toContain('.select2(');
            expect(source).not.toContain('change.select2');
            expect(source).not.toContain('$(\'#world_info\')');
            expect(source).not.toContain('$(\'#world_editor_select\')');
        }
    });

    test('empty editor state makes new-entry prerequisite visible', () => {
        const panelHtml = read('public/panels/world-info-body.html');
        const workbench = read('app/world-info-workbench-panel.tsx');

        expect(panelHtml).toContain('data-i18n="[title]Create or select a World Info file first"');
        expect(workbench).toContain('disabled={!bridgeState.canCreateEntry}');
    });

    test('React global selector uses translated controls instead of Select2 language callbacks', () => {
        const source = read('app/components/panels/WorldInfoGlobalSelector.tsx');
        expect(source).toContain('translate(\'Select global World Info\')');
        expect(source).toContain('translate(\'Clear all\')');
        expect(source).toContain('translate(\'No matching World Info.\')');
        expect(read('public/scripts/world-info-panel-ui.js')).not.toContain('getWorldInfoSelect2Language');
    });

    test('world info panel rehydrates selected editor after drawer remount', () => {
        const source = read('public/scripts/world-info.js');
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
        const source = read('public/scripts/world-info-book-ui.js');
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
        const source = read('public/scripts/world-info.js');
        const styles = read('app/styles/world-info-workbench.world-info-native-editor-styles.styles-part1.ts');

        expect(read('app/world-info-workbench-parts.tsx')).toContain('const enabled = enabledOverride ?? !entry.disabled;');
        expect(source).not.toContain('light.addClass(\'wi-status-enabled-constant\');');
        expect(source).not.toContain('light.addClass(\'wi-status-enabled-keyword\');');
        expect(styles).toContain('\':is(.wi-card-active-toggle.wi-status-enabled .wi-card-active-toggle-track)\'');
        expect(styles).not.toContain('wi-status-enabled-constant');
        expect(styles).not.toContain('wi-status-enabled-keyword');
    });

    test('expanded card uses explicit edit affordances and dense content layout', () => {
        const indexHtml = read('app/components/workspace/WorldEntryTemplate.tsx');
        const styles = read('app/styles/world-info-workbench.world-info-native-editor-styles.styles-part1.ts') + read('app/styles/world-info-workbench.world-info-native-editor-styles.styles-part2.ts') + read('app/styles/world-info-workbench.world-info-native-editor-styles.styles-part3.ts');

        expect(indexHtml).toContain('wi-card-title-edit fa-solid fa-pencil');
        expect(indexHtml).toContain('world_entry_thin_controls wi-content-grid flex2');
        expect(indexHtml).toContain('wi-content-open');
        expect(indexHtml).toContain('wi-content-preview is-empty');
        expect(indexHtml).toContain('wi-content-editor-modal');
        expect(indexHtml).toContain('wi-content-editor-title');
        expect(indexHtml).toContain('wi-content-editor-meta');
        expect(indexHtml).not.toContain('data-i18n="Content" className="mdhotkey_location"');
        expect(styles).toContain('\':is(.wi-content-grid)\'');
        expect(styles).toContain('\':is(.wi-content-open)\'');
        expect(styles).toContain('\':is(.wi-content-editor-modal)\'');
        expect(styles).toContain('\':is(body.wi-content-editor-open)\'');
        expect(styles).toContain('flex: \'1 1 100% !important\'');
        expect(styles).toContain('\':is(.wi-content-editor-panel textarea[name="content"])\'');
        expect(styles).toContain('\':is(.world_entry_form_horizontal[name="WIEntryBottomControls"])\'');
        expect(styles).toContain('borderTop: \'1px solid color-mix(in oklch, var(--SmartThemeBorderColor), transparent 48%)\'');
        expect(styles).not.toContain('grid-template-columns: minmax(0, 1fr) minmax(150px, 0.38fr);');
        expect(styles).not.toContain('border: \'1px solid var(--SmartThemeBorderColor)\'');
    });

    test('content remains editable in the React workbench', () => {
        const source = read('app/world-info-workbench-entry-editor.tsx');
        expect(source).toContain('data-world-info-react-field="content"');
        expect(source).toContain('translate(\'Injected content\')');
    });

    test('world info workbench keeps editor panel inside wi-holder with explicit containment', () => {
        const panelTsx = read('app/components/panels/WorldInfoPanel.tsx');
        const wiHolderOpen = panelTsx.indexOf('id="wi-holder"');
        const wiEditorOpen = panelTsx.indexOf('id="wiEditorPanel"');
        const wiHolderCloseAfterEditor = panelTsx.indexOf('</div>', panelTsx.indexOf('id="world_popup"'));

        expect(wiHolderOpen).toBeGreaterThanOrEqual(0);
        expect(wiEditorOpen).toBeGreaterThan(wiHolderOpen);

        const betweenHolderAndEditor = panelTsx.slice(wiHolderOpen, wiEditorOpen);
        // The global selector belongs to the visible React workbench, not this inert shell.
        expect(betweenHolderAndEditor).not.toContain('id="wiGlobalPanel"');
        expect(betweenHolderAndEditor).not.toMatch(/id="wi-holder"[\s\S]*<\/div>\s*<section id="wiEditorPanel"/);

        const afterEditorStart = panelTsx.slice(wiEditorOpen, wiEditorOpen + 2500);
        expect(afterEditorStart).toContain('id="world_popup"');
        expect(afterEditorStart.indexOf('</section>')).toBeGreaterThan(-1);
        // editor section closes, then wi-holder closes
        const editorSectionClose = afterEditorStart.indexOf('</section>');
        const holderClose = afterEditorStart.indexOf('</div>', editorSectionClose);
        expect(holderClose).toBeGreaterThan(editorSectionClose);
    });

    test('react world info host becomes sole visible owner and hides legacy workbench children', () => {
        const script = read('app/lib/characters/world-info-runtime.js');
        const presenter = read('public/scripts/world-info.js');
        const owner = read('app/lib/characters/world-info-owner.js');
        const styles = read('app/styles/world-info-workbench.world-info-native-editor-styles.styles-part1.ts');
        const bridge = read('public/scripts/workspace-panels-react-bridge.js');

        expect(bridge).not.toContain('groupAuthoring');
        expect(bridge).toContain('worldInfo: true');
        expect(owner).toContain('function hideLegacyWorkbench(hidden');
        expect(owner).toContain('workbench.dataset.worldInfoVisibleOwner = hidden ? \'react\' : \'legacy\'');
        expect(owner).toContain('legacyWorldInfoHiddenByReact');
        expect(owner).toContain('setAttribute(\'inert\'');
        expect(presenter).toContain('// Sole-owner: React host owns the workbench; legacy editor stays hidden/inert.');
        expect(script).not.toContain('revealGlobalPanel');
        expect(script).not.toContain('setWorldInfoActivationRulesVisible');
        expect(owner).toContain('const workbench = document.getElementById(\'wi-holder\')');
        expect(presenter).toContain('hideLegacyWorkbench(true)');
        expect(styles).toContain('\':is(.wi-workbench.wi-workbench-react-owned)\'');
        expect(styles).toContain('[data-legacy-world-info-hidden-by-react="true"]');
        expect(styles).not.toContain('#WorldInfo.openDrawer #wi-holder.wi-workbench-react-owned');
    });

});
