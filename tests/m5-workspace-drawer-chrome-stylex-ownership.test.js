import fs from 'node:fs';

const read = relativePath => fs.readFileSync(`../${relativePath}`, 'utf8');

describe('M5 workspace drawer chrome StyleX ownership', () => {
    test('top-center drawer chrome and settings shell declarations have React owners', () => {
        const base = read('app/styles/workspace-effects.css');
        const styles = [
            read('app/styles/workspace-panels.styles.ts'),
            read('app/styles/workspace-shell.styles.ts'),
            read('app/styles/workspace-panels.drawer-chrome-styles.styles.ts'),
            read('app/styles/workspace-panels.settings-drawer-styles.styles.ts'),
        ].join('\n');
        const chrome = read('app/components/panels/WorkspacePanelChrome.tsx');
        const settings = read('app/components/workspace/WorkspaceSettingsPanel.tsx');
        const host = read('app/components/workspace/WorkspaceHost.tsx');

        // Replaced declarations must not remain as parallel global owners.
        expect(base).not.toMatch(/\.workspace-panel-chrome\s*\{/);
        expect(base).not.toMatch(/\.wpc-header\s*\{/);
        expect(base).not.toMatch(/\.wpc-title\s*\{/);
        expect(base).not.toMatch(/\.wpc-title-icon\s*\{/);
        expect(base).not.toMatch(/\.wpc-body\s*\{/);
        expect(base).not.toMatch(/#SettingsPanel\.openDrawer\s*\{/);
        expect(base).not.toMatch(/#SettingsPanel\s*>\s*#emberdesk-react-settings-panel-host\s*\{/);
        expect(base).not.toMatch(/#SettingsPanel \.wpc-body\s*\{/);
        expect(base).not.toMatch(/#SettingsPanel \.wpc-body > \.settings-page\s*\{/);

        // Drawer geometry is owned only by the applied StyleX drawerContent.
        expect(base).not.toMatch(/\.fillLeft\s*\{[\s\S]*?left:\s*0/);
        expect(base).not.toMatch(/\.fillLeft\.openDrawer\s*\{/);
        expect(base).not.toMatch(/\.fillRight\.openDrawer\s*\{/);
        expect(styles).toMatch(/drawerContent[\s\S]*?':is\(\.fillLeft\)'[\s\S]*?position:\s*'fixed'/);
        expect(styles).toMatch(/drawerContent[\s\S]*?':is\(\.fillRight\)'[\s\S]*?position:\s*'fixed'/);
        expect(base).toMatch(/#SettingsPanel:not\(\.openDrawer\),\s*#RegexPanel:not\(\.openDrawer\)\s*\{[\s\S]*?pointer-events:\s*none/);
        expect(styles).toContain('\':is(.closedDrawer)\'');
        expect(styles).toContain('\':is(.openDrawer)\'');
        expect(host).toContain('id="SettingsPanel"');
        expect(host).toContain('drawerLegacyClass(\'SettingsPanel\', \'drawer-content\', drawerState)');
        expect(host).toContain('drawerAnimationStyles.open');

        // React components own the migrated declarations through StyleX.
        expect(styles).toMatch(/export const drawerChromeStyles = stylex\.create\(\{/);
        expect(styles).toMatch(/drawerChromeStyles[\s\S]*panel:\s*\{[\s\S]*flexDirection: 'column'/);
        expect(styles).toMatch(/drawerChromeStyles[\s\S]*header:\s*\{[\s\S]*justifyContent: 'space-between'/);
        expect(styles).toMatch(/drawerChromeStyles[\s\S]*title:\s*\{[\s\S]*fontWeight: 600/);
        expect(styles).toMatch(/drawerChromeStyles[\s\S]*titleIcon:\s*\{[\s\S]*opacity: 0\.7/);
        expect(styles).toMatch(/drawerChromeStyles[\s\S]*body:\s*\{[\s\S]*flex: '1 1 auto'/);

        expect(styles).toMatch(/export const settingsDrawerStyles = stylex\.create\(\{/);
        expect(styles).toMatch(/settingsDrawerStyles[\s\S]*drawer:\s*\{[\s\S]*':is\(\.openDrawer\)'/);
        expect(styles).toMatch(/settingsDrawerStyles[\s\S]*maxHeight: 'min\(94dvh, 920px\)'/);
        expect(styles).toMatch(/settingsDrawerStyles[\s\S]*legacyMaxHeight:\s*\{[\s\S]*\[legacyDynamicViewportFallback\]: 'min\(94vh, 920px\)'/);
        expect(styles).toMatch(/settingsDrawerStyles[\s\S]*reactHost:\s*\{[\s\S]*flex: '1 1 auto'/);
        expect(styles).toMatch(/settingsDrawerStyles[\s\S]*body:\s*\{[\s\S]*overflow: 'hidden'/);
        expect(styles).toMatch(/settingsDrawerStyles[\s\S]*settingsPage:\s*\{[\s\S]*flex: '1 1 auto'/);
        expect(styles).toMatch(/settingsDrawerStyles[\s\S]*narrow:\s*\{[\s\S]*'calc\(100vw - 10px\)'/);
        expect(styles).toMatch(/settingsDrawerStyles[\s\S]*narrow:\s*\{[\s\S]*'calc\(100dvw - 10px\)'/);

        // Native hooks remain as hooks while the visual declarations move to StyleX.
        expect(chrome).toContain('`workspace-panel-chrome');
        expect(chrome).toContain('`wpc-header');
        expect(chrome).toContain('`wpc-title');
        expect(chrome).toContain('`wpc-title-icon');
        expect(chrome).toContain('`wpc-body');
        expect(chrome).toContain('stylex.props(');
        expect(chrome).toContain('drawerChromeStyles.panel');
        expect(chrome).toContain('drawerChromeStyles.header');
        expect(chrome).toContain('drawerChromeStyles.title');
        expect(chrome).toContain('drawerChromeStyles.titleIcon');
        expect(chrome).toContain('drawerChromeStyles.body');
        expect(settings).toContain('id="emberdesk-react-settings-panel-host"');
        expect(settings).toContain('stylex.props(settingsDrawerStyles.reactHost)');
        expect(host).toContain('stylex.props(shellStyles.drawerContent, drawerAnimationStyles.open, settingsDrawerStyles.drawer, settingsDrawerStyles.legacyMaxHeight, settingsDrawerStyles.drawerLayout, settingsDrawerStyles.narrow)');
    });
});
