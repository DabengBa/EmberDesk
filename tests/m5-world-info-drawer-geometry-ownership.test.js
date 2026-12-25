import { expect, test } from 'vitest';
import { readRepoFile } from './helpers/frontend-compatibility-contract.js';

test('World Info drawer/holder geometry lives in StyleX and keeps native ownership classes', () => {
    const styles = readRepoFile('app/styles/world-info-workbench.world-info-drawer-geometry-styles.styles.ts');
    const host = (readRepoFile('app/components/workspace/WorkspaceHost.tsx') + readRepoFile('app/components/workspace/WorkspaceHostTemplates.tsx') + readRepoFile('app/components/workspace/WorkspaceHostSelectChatPopup.tsx'));
    const panel = readRepoFile('app/components/panels/WorldInfoPanel.tsx');
    const worldInfo = readRepoFile('app/lib/world-info/world-info.ts');
    const menuUi = readRepoFile('app/lib/world-info/world-info-panel-ui.ts');

    expect(styles).toContain('export const worldInfoDrawerGeometryStyles = stylex.create({');
    expect(host).toMatch(/<(?:div|Stack) id="WorldInfo" \{\.\.\.withLegacyClass\(drawerLegacyClass\('WorldInfo', 'drawer-content', drawerState\), stylex\.props\([^)]*worldInfoDrawerGeometryStyles\.drawer[^)]*\)\)\}>/);
    expect(panel).toContain('stylex.props(worldInfoDrawerGeometryStyles.holder, dragDropStyles.target)');
    expect(panel).toMatch(/<(?:div|Stack) id="wi-holder" .*className=\{`margin5 wi-workbench /);

    const owner = readRepoFile('app/lib/characters/world-info-owner.ts');
    expect(worldInfo).toContain('hideLegacyWorkbench(true)');
    expect(owner).toContain('workbench.classList.toggle(\'wi-workbench-react-owned\', hidden)');
    expect(owner).toContain('workbench.dataset.worldInfoVisibleOwner = hidden ? \'react\' : \'legacy\'');

    expect(menuUi).toContain('classList.toggle(\'wi-more-menu-open\', isVisible)');
    expect(styles).toContain('\':is(.wi-more-menu-open)\'');
    expect(styles).toContain('overflow: \'visible !important\'');

    expect(styles).toContain('const legacyDynamicViewportFallback = \'@supports not (height: 1dvh)\'');
    expect(styles).toContain('\'calc(100dvh - var(--topBarBlockSize)) !important\'');
    expect(styles).toContain('\'calc(100vh - var(--topBarBlockSize)) !important\'');
    expect(styles).toContain('width: stylex.firstThatWorks(\'100dvw !important\', \'100vw !important\')');
    expect(styles).toContain('overflowY: \'auto\'');
    expect(styles).toContain('fillColumn: {');
    expect(styles).toContain('minHeight: 0,');
    expect(styles).toContain('height: \'100%\',');
});
