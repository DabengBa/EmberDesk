import { expect, test } from '@jest/globals';
import { readRepoFile } from './helpers/frontend-compatibility-contract.js';

test('World Info drawer/holder geometry lives in StyleX and keeps native ownership classes', () => {
    const styles = (readRepoFile('app/styles/world-info-workbench.world-info-native-popup-styles.styles.ts') + readRepoFile('app/styles/world-info-workbench.world-info-drawer-geometry-styles.styles.ts') + readRepoFile('app/styles/world-info-workbench.world-info-native-editor-styles.styles-part1.ts') + readRepoFile('app/styles/world-info-workbench.world-info-native-editor-styles.styles-part2.ts') + readRepoFile('app/styles/world-info-workbench.world-info-native-editor-styles.styles-part3.ts'));
    const host = (readRepoFile('app/components/workspace/WorkspaceHost.tsx') + readRepoFile('app/components/workspace/WorkspaceHostTemplates.tsx') + readRepoFile('app/components/workspace/WorkspaceHostSelectChatPopup.tsx'));
    const panel = readRepoFile('app/components/panels/WorldInfoPanel.tsx');
    const worldInfo = readRepoFile('public/scripts/world-info.js');
    const menuUi = readRepoFile('public/scripts/world-info-panel-ui.js');

    expect(styles).toContain('export const worldInfoDrawerGeometryStyles = stylex.create({');
    expect(host).toMatch(/<div id="WorldInfo" \{\.\.\.withLegacyClass\(drawerLegacyClass\('WorldInfo', 'drawer-content', drawerState\), stylex\.props\([^)]*worldInfoDrawerGeometryStyles\.drawer[^)]*\)\)\}>/);
    expect(panel).toContain('stylex.props(worldInfoDrawerGeometryStyles.holder, dragDropStyles.target)');
    expect(panel).toMatch(/<div id="wi-holder" .*className=\{`margin5 wi-workbench /);

    const owner = readRepoFile('app/lib/characters/world-info-owner.js');
    expect(worldInfo).toContain('hideLegacyWorkbench(true)');
    expect(owner).toContain('workbench.classList.toggle(\'wi-workbench-react-owned\', hidden)');
    expect(owner).toContain('workbench.dataset.worldInfoVisibleOwner = hidden ? \'react\' : \'legacy\'');
    const editorStyles = (readRepoFile('app/styles/world-info-workbench.world-info-native-popup-styles.styles.ts') + readRepoFile('app/styles/world-info-workbench.world-info-drawer-geometry-styles.styles.ts') + readRepoFile('app/styles/world-info-workbench.world-info-native-editor-styles.styles-part1.ts') + readRepoFile('app/styles/world-info-workbench.world-info-native-editor-styles.styles-part2.ts') + readRepoFile('app/styles/world-info-workbench.world-info-native-editor-styles.styles-part3.ts'));
    expect(editorStyles).toContain('\':is(.wi-workbench.wi-workbench-react-owned)\'');
    expect(editorStyles).toContain('[data-legacy-world-info-hidden-by-react="true"]');

    expect(menuUi).toContain('classList.toggle(\'wi-more-menu-open\', isVisible)');
    expect(styles).toContain('\':is(.wi-more-menu-open)\'');
    expect(styles).toContain('overflow: \'visible !important\'');

    expect(styles).toContain('const legacyDynamicViewportFallback = \'@supports not (height: 1dvh)\'');
    expect(styles).toContain('\'calc(100dvh - var(--topBarBlockSize)) !important\'');
    expect(styles).toContain('\'calc(100vh - var(--topBarBlockSize)) !important\'');
    expect(styles).toContain('width: stylex.firstThatWorks(\'100dvw !important\', \'100vw !important\')');
    expect(styles).toContain('overflowY: \'auto\'');
    expect(styles).toContain('\':is(.emberdesk-react-world-info-panel-host, .emberdesk-react-workspace-panel)\'');
    expect(styles).toContain('\':is(.emberdesk-react-workspace-panel > .flex-container)\'');

    expect(styles).toContain('\':is(#world_popup)\'');
    expect(styles).toContain('\':is(#world_popup_entries_list)\'');
});
