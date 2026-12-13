import fs from 'node:fs';
import { readRepoFile } from './helpers/frontend-compatibility-contract.js';

const read = relativePath => fs.readFileSync(new URL(`../${relativePath}`, import.meta.url), 'utf8');

describe('M5 legacy stylesheet cutover', () => {
    test('the legacy /style.css asset and its load references are gone', () => {
        expect(fs.existsSync(new URL('../public/style.css', import.meta.url))).toBe(false);
        expect(readRepoFile('app/components/workspace/workspace-entry.ts')).not.toMatch(/\/style\.css/);
        expect(readRepoFile('index.html')).not.toMatch(/\/style\.css/);
    });

    test('the browser entry owns truly global reset, tokens and native effects', () => {
        const globalCss = read('app/styles/workspace-effects.css');

        for (const token of [
            '--mainFontFamily',
            '--monoFontFamily',
            '--SmartThemeBodyColor',
            '--sheldWidth',
            '--mainFontSize',
            '--animation-duration',
        ]) {
            expect(globalCss).toContain(token);
        }
        expect(globalCss).toMatch(/\*\s*\{[^}]*box-sizing:\s*border-box/);
        expect(globalCss).toMatch(/body\s*\{[^}]*background-color:\s*#141312/);
        expect(globalCss).toMatch(/::-webkit-scrollbar/);
        expect(globalCss).toMatch(/@keyframes emberdesk-flash\s*\{[\s\S]*?25%,\s*75%\s*\{\s*opacity:\s*0\.2/);
        expect(globalCss).toMatch(/@media\s*\(prefers-contrast:\s*more\)/);
    });

    test('drawer and shell geometry stays owned by StyleX modules', () => {
        const shellStyles = [
            read('app/styles/workspace-panels.styles.ts'),
            read('app/styles/workspace-shell.styles.ts'),
        ].join('\n');
        const worldInfoStyles = [
            read('app/styles/world-info-workbench.styles.ts'),
            read('app/styles/world-info-workbench.world-info-drawer-geometry-styles.styles.ts'),
        ].join('\n');
        const globalCss = read('app/styles/workspace-effects.css');

        expect(shellStyles).toMatch(/drawerContent[\s\S]*?position:\s*'absolute'/);
        expect(shellStyles).toMatch(/drawerContent[\s\S]*?':is\(\.fillLeft\)'[\s\S]*?position:\s*'fixed'/);
        expect(shellStyles).toMatch(/drawerContent[\s\S]*?':is\(\.fillRight\)'[\s\S]*?position:\s*'fixed'/);
        expect(worldInfoStyles).toContain('export const worldInfoDrawerGeometryStyles = stylex.create({');

        // The global stylesheet keeps only non-geometry compatibility hooks.
        expect(globalCss).not.toMatch(/\.fillLeft\s*\{[\s\S]*?left:\s*0/);
        expect(globalCss).not.toMatch(/\.fillLeft\.openDrawer\s*\{/);
        expect(globalCss).not.toMatch(/\.fillRight\s*\{[\s\S]*?right:\s*0/);
        expect(globalCss).not.toMatch(/\.fillRight\.openDrawer\s*\{/);
        expect(globalCss).toMatch(/#SettingsPanel:not\(\.openDrawer\),\s*#RegexPanel:not\(\.openDrawer\)\s*\{[\s\S]*?pointer-events:\s*none/);
    });
});
