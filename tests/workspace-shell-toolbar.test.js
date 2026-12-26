import { describe, expect, test } from 'vitest';

import { readRepoFile } from './helpers/frontend-structure-contract.js';

describe('workspace shell toolbar', () => {
    test('groups navigation controls and preserves a clear keyboard and responsive hierarchy', () => {
        const styles = readRepoFile('app/styles/workspace-shell.styles.ts');
        const workspaceSource = readRepoFile('app/workspace-panels.tsx');
        const toolbarStyles = styles.match(/export const workspaceShellStyles = stylex\.create\(([\s\S]*?)\n\}\);/)?.[1] ?? '';
        const navStyles = toolbarStyles.match(/\n {4}nav: \{([\s\S]*?)\n {4}\},/)?.[1] ?? '';
        const navButtonStyles = toolbarStyles.match(/\n {4}navButton: \{([\s\S]*?)\n {4}\},/)?.[1] ?? '';

        expect(navStyles).toContain('flexDirection: \'row\'');
        expect(navStyles).toContain('borderWidth: \'1px\'');
        expect(navStyles).toContain('backgroundColor:');
        expect(navButtonStyles).toMatch(/minHeight:\s*\{[\s\S]*default:\s*'30px'[\s\S]*\[shellChromeNarrow\]:\s*'44px'/);
        expect(navButtonStyles).toContain('\':focus-visible\': \'#c88a3b\'');
        expect(navButtonStyles).toContain('\':focus-visible\': \'0 0 0 2px rgb(200 138 59 / 16%)\'');
        expect(toolbarStyles).toContain('[shellChromeNarrow]');
        expect(workspaceSource).toContain('<Stack as="nav" direction="horizontal" xstyle={workspaceShellStyles.nav} aria-label={translate(\'Workspace navigation\')}>');
        expect(workspaceSource).toContain('aria-label={panelActionLabel}');
        expect(workspaceSource).toMatch(/<ToggleButton\b[^>]*isPressed=\{isNavActive\}/);
        expect(workspaceSource).toContain('<Text as="span" type="inherit" xstyle={workspaceShellStyles.navButtonLabel}>{entry.label}</Text>');
    });
});
