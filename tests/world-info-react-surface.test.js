import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

function readRepoFile(relativePath) {
    return fs.readFileSync(path.join(projectRoot, relativePath), 'utf8');
}

function extractWorldInfoBlock(html) {
    const match = html.match(/<div id="WorldInfo"[^>]*>([\s\S]*?)<\/div>\s*<div id="settings-panel-button"/);
    return match ? match[0] : '';
}

describe('World Info drawer React surface', () => {
    const indexHtml = readRepoFile('app/components/workspace/WorkspaceHost.tsx');
    const panel = readRepoFile('app/components/panels/WorldInfoPanel.tsx');
    const workspace = readRepoFile('app/workspace-panels.tsx');
    const worldInfoJs = readRepoFile('public/scripts/world-info.js');

    test('drawer shell is preserved while owned inner markup is replaced by React host', () => {
        expect(indexHtml).toContain('id="WorldInfo"');
        const block = extractWorldInfoBlock(indexHtml);
        expect(block).toContain('withLegacyClass(drawerLegacyClass(\'WorldInfo\', \'drawer-content\', drawerState), stylex.props(shellStyles.drawerContent, drawerAnimationStyles.open, worldInfoDrawerGeometryStyles.drawer))');
        // Legacy-owned inner markup must be gone from the shell.
        expect(block).not.toContain('id="WorldInfoheader"');
        expect(block).not.toContain('id="wi-holder"');
        expect(block).not.toContain('id="world_info"');
    });

    test('React shell preserves editor anchors without duplicating the migrated global selector', () => {
        // The drawer header is shared chrome (WorkspacePanelChrome); the
        // grabber id arrives as a prop value rather than raw markup.

        const ids = [
            'wi-holder',
            'world_import_file',
        ];
        for (const id of ids) {
            expect(panel).toContain(`id="${id}"`);
        }
        expect(panel).not.toContain('id="wiEditorPanel"');
        expect(panel).not.toContain('id="world_popup"');
        expect(panel).not.toContain('id="world_info"');
        const workbench = readRepoFile('app/world-info-workbench-panel.tsx');
        expect(workbench).toContain('<WorldInfoGlobalSelector runtime={bridgeState.selectorRuntime} />');
    });

    test('activation rules drawer and retired global controls are gone', () => {
        // Only Scan Depth remains configurable, surfaced as a plain number
        // input inside the React workbench global summary row.
        const retiredIds = [
            'wiActivationSettings', 'wiSliders', 'wiCheckboxes',
            'world_info_depth', 'world_info_depth_counter',
            'world_info_case_sensitive', 'world_info_match_whole_words',
            'world_info_include_names', 'world_info_character_strategy',
        ];
        for (const id of retiredIds) {
            expect(panel).not.toContain(`id="${id}"`);
        }
        expect(panel).not.toContain('wi-settings-toggle');
        expect(panel).not.toContain('wi-global-rules-content');
        expect(panel).not.toContain('data-i18n="Activation Rules"');
    });

    test('workspace owns the editor mirror after settings startup', () => {
        expect(indexHtml).toContain('<WorldInfoPanel selectorRuntime={ready ? panels?.worldInfoSelector : undefined} />');
        expect(panel).toContain('<WorldInfoEditorMirror runtime={selectorRuntime} />');
        const entry = readRepoFile('app/components/workspace/workspace-entry.ts');
        const native = readRepoFile('app/compat/workspace-startup-native.ts');
        expect(entry).toMatch(/\bcommitPanels\(\{[\s\S]*?\bworldInfoSelector,/);
        expect(native).toContain('worldInfoSelector: worldInfoSelectorRuntime');
        expect(worldInfoJs).not.toContain('loadWorkspacePanelsModule');
        expect(workspace).not.toContain('mountWorldInfoEditorMirror');
    });

    test('world info is committed with the shell before workspace startup', () => {
        expect(indexHtml).toContain('<WorldInfoPanel selectorRuntime=');
        expect(indexHtml).toContain('void startWorkspace(value => flushSync(() => setPanels(value))');
        expect(indexHtml).toContain('if (!draggableTemplate) return;');
        expect(worldInfoJs).toContain('export const initWorldInfo = createWorldInfoPanelUi(');
    });
});
