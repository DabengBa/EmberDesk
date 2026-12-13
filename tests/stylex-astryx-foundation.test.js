import { describe, expect, test } from '@jest/globals';
import { readRepoFile } from './helpers/frontend-compatibility-contract.js';
import fs from 'node:fs';
import path from 'node:path';
import {
    collectDisallowedCssImports,
    collectTailwindUsage,
    repoRoot,
} from './helpers/stylex-guardrails.js';

describe('StyleX/Astryx foundation (Phase 0)', () => {
    test('wires the StyleX unplugin into the React app but not the lib boundary', () => {
        const viteConfig = readRepoFile('vite.config.ts');

        expect(viteConfig).toContain("import stylex from '@stylexjs/unplugin/vite'");

        const appMode = viteConfig.split('// React application mode')[1];
        const libMode = viteConfig.match(/if \(isLibBuild\)[\s\S]*?\n    \}/)?.[0] ?? '';
        expect(appMode).toContain('stylex()');
        expect(libMode).not.toContain('stylex()');
    });

    test('panel styles are built with the SPA rather than injected by the loader', () => {
        const bridge = readRepoFile('public/scripts/workspace-panels-react-bridge.js');
        const library = (readRepoFile('app/lib/characters/library-runtime.js') + readRepoFile('app/lib/characters/library-panel-bridge.js'));
        const root = readRepoFile('app/routes/__root.tsx');

        expect(root).toContain("import '@astryxdesign/core/astryx.css'");
        expect(bridge).not.toContain('workspace-panels.css');
        expect(library).not.toContain('character-library-panel.css');
    });

    test('the app and portal surfaces apply the EmberDesk Astryx theme', () => {
        const client = readRepoFile('app/client.tsx');
        const workspacePanels = readRepoFile('app/workspace-panels.tsx');

        for (const source of [client, workspacePanels]) {
            expect(source).toContain("import { Theme } from '@astryxdesign/core'");
            expect(source).toContain('emberDeskTheme');
            expect(source).toContain('<Theme theme={emberDeskTheme}');
        }
    });

    test('StyleX conversion keeps diagnostics DOM contract hooks on data attributes', () => {
        const panelShell = readRepoFile('app/components/panels/WorkspacePanelShell.tsx');

        expect(panelShell).toContain("import * as stylex from '@stylexjs/stylex'");
        expect(panelShell).toContain('stylex.create');
        expect(panelShell).toContain('data-workspace-panel-diagnostics={kind}');
        expect(panelShell).not.toContain('className="workspace-panel-diagnostics"');

        const legacyCss = readPublicOrRepoStyle();
        expect(legacyCss).not.toContain('.workspace-panel-diagnostics');
    });

    test('workspace drawer base presentation is owned by StyleX', () => {
        const legacyCss = readPublicOrRepoStyle();
        const workspaceHost = readRepoFile('app/components/workspace/WorkspaceHost.tsx');
        const workspaceStyles = (readRepoFile('app/styles/workspace-panels.styles.ts') + readRepoFile('app/styles/workspace-shell.styles.ts') + readRepoFile('app/styles/workspace-panels.drawer-chrome-styles.styles.ts') + readRepoFile('app/styles/workspace-panels.workspace-panel-styles.styles.ts'));

        expect(legacyCss).not.toMatch(/\.drawer-content\s*\{/);
        expect(workspaceHost.match(/shellStyles\.drawerContent/g)).toHaveLength(5);
        for (const declaration of [
            "backgroundColor: '#1A1816'",
            "color: 'var(--SmartThemeBodyColor)'",
            "borderRadius: '10px'",
            "backdropFilter: 'blur(calc(var(--SmartThemeBlurStrength)))'",
            "WebkitBackdropFilter: 'blur(calc(var(--SmartThemeBlurStrength)))'",
            "transitionBehavior: 'allow-discrete'",
        ]) {
            expect(workspaceStyles).toContain(declaration);
        }
    });

    test('ships a built EmberDesk theme with Neutral styles and live user preferences', async () => {
        const { emberdeskTheme } = await import('../app/lib/generated/emberdesk.js');
        const css = readRepoFile('app/lib/generated/emberdesk.css');
        expect(emberdeskTheme.name).toBe('emberdesk');
        expect(emberdeskTheme.icons).toBeUndefined();
        expect(emberdeskTheme.tokens['--color-on-accent']).toBe('#FFFFFF');
        expect(css).toContain('[data-astryx-theme="emberdesk"]');
        expect(css).not.toContain('@font-face');
        for (const [token, variable] of Object.entries({
            '--color-accent': '--SmartThemeBorderColor',
            '--color-border': '--SmartThemeBorderColor',
            '--color-shadow': '--SmartThemeShadowColor',
            '--color-background-body': '--SmartThemeBlurTintColor',
            '--color-background-muted': '--SmartThemeChatTintColor',
            '--color-text-secondary': '--SmartThemeFadedColor',
            '--color-text-primary': '--SmartThemeBodyColor',
            '--color-background-surface': '--SmartThemeBlurTintColor',
            '--font-family-body': '--mainFontFamily',
            '--font-size-base': '--mainFontSize',
            '--duration-fast': '--animation-duration',
        })) {
            expect(css).toContain(`${token}: var(${variable},`);
        }
    });

    test('renders an Astryx component inside the bridged theme (SSR smoke)', async () => {
        const React = await import('react');
        const { renderToString } = await import('react-dom/server');
        const { Button, Theme } = await import('@astryxdesign/core');
        const { emberdeskTheme: theme } = await import('../app/lib/generated/emberdesk.js');
        const html = renderToString(
            React.createElement(Theme, { theme, mode: 'dark' }, React.createElement(Button, null, 'OK')),
        );

        expect(html).toContain('data-astryx-theme="emberdesk"');
        expect(html).toContain('data-theme="dark"');
        expect(html).toContain('astryx-button');
        expect(html).toContain('>OK<');
    });

    test('guardrails: no component CSS imports or Tailwind utilities inside app/', () => {
        expect(collectDisallowedCssImports()).toEqual([]);
        expect(collectTailwindUsage()).toEqual([]);
    });

    test('keeps protected character-list and extension contracts untouched', () => {
        const library = (readRepoFile('app/lib/characters/library-runtime.js') + readRepoFile('app/lib/characters/library-panel-bridge.js') + readRepoFile('app/components/character-library/CharacterLibraryCharacterRow.tsx'));
        const context = readRepoFile('public/scripts/st-context.js');
        const legacyCss = readPublicOrRepoStyle() + readRepoFile('app/styles/character-contract.styles.ts');
        const indexHtml = readRepoFile('app/components/workspace/WorkspaceHost.tsx');

        for (const protectedSelector of [
            '.character_select',
            '.bogus_folder_select',
            '.character_selected',
            '.bulk_select_checkbox',
            '.tags_inline',
            '.ch_fav',
        ]) {
            expect(legacyCss).toContain(protectedSelector);
        }
        for (const contract of [
            'eventSource',
            'event_types',
            'data-chid',
        ]) {
            expect(library + indexHtml).toContain(contract);
        }
        expect(context).toContain('export function getContext()');
    });
});

function readPublicOrRepoStyle() {
    return readRepoFile('app/styles/workspace-effects.css');
}
