import fs from 'node:fs';

const read = relativePath => fs.readFileSync(`../${relativePath}`, 'utf8');

describe('M5 character popup shell StyleX ownership', () => {
    test('advanced definition shell geometry has a React StyleX owner, not public/style.css', () => {
        const base = read('app/styles/workspace-effects.css');
        const host = read('app/components/workspace/WorkspaceHost.tsx');
        const styles = read('app/styles/character-contract.styles.ts');

        expect(base).not.toMatch(/^#character_popup\s*\{[\s\S]*?^\}/m);
        expect(host).toContain('id="character_popup"');
        expect(host).toContain('className={mergeSx(\'flex-container flexFlowColumn flexNoGap\', characterShellStyles.popupShell).className}');
        expect(styles).toMatch(/characterShellStyles[\s\S]*popupShell:\s*\{/);
    });

    test('migrated shell preserves legacy appearance, computed variables, viewport fallbacks and display contract', () => {
        const base = read('app/styles/workspace-effects.css');
        const styles = read('app/styles/character-contract.styles.ts');
        const script = read('app/lib/characters/export-popup-adapter.js');
        const popup = read('app/components/character-popup/CharacterPopup.tsx');

        expect(base).toContain('body:has(#character_popup.open)');
        expect(styles).toContain("const legacyDynamicViewportFallback = '@supports not (height: 1dvh)'");
        expect(styles).toMatch(/popupShell:\s*\{[\s\S]*display: 'none'/);
        expect(styles).toMatch(/popupShell:\s*\{[\s\S]*backgroundColor: 'var\(--SmartThemeBlurTintColor\)'/);
        expect(styles).toMatch(/popupShell:\s*\{[\s\S]*backdropFilter: 'blur\(calc\(var\(--SmartThemeBlurStrength\)\s*\*\s*2\)\)'/);
        expect(styles).toMatch(/popupShell:\s*\{[\s\S]*WebkitBackdropFilter: 'blur\(calc\(var\(--SmartThemeBlurStrength\)\s*\*\s*2\)\)'/);
        expect(styles).toMatch(/popupShell:\s*\{[\s\S]*minWidth: '100px'/);
        expect(styles).toMatch(/popupShell:\s*\{[\s\S]*maxWidth: 'var\(--sheldWidth\)'/);
        expect(styles).toMatch(/popupShell:\s*\{[\s\S]*height: 'calc\(100dvh - 84px\)'/);
        expect(styles).toMatch(/popupShell:\s*\{[\s\S]*minHeight: 'calc\(100dvh - 84px\)'/);
        expect(styles).toMatch(/popupShell:\s*\{[\s\S]*maxHeight: 'calc\(100dvh - 84px\)'/);
        expect(styles).toMatch(/popupShell:\s*\{[\s\S]*\[legacyDynamicViewportFallback\]: \{[\s\S]*height: 'calc\(100vh - 84px\)'/);
        expect(styles).toMatch(/popupShell:\s*\{[\s\S]*\[legacyDynamicViewportFallback\]: \{[\s\S]*minHeight: 'calc\(100vh - 84px\)'/);
        expect(styles).toMatch(/popupShell:\s*\{[\s\S]*\[legacyDynamicViewportFallback\]: \{[\s\S]*maxHeight: 'calc\(100vh - 84px\)'/);
        expect(styles).toMatch(/popupShell:\s*\{[\s\S]*position: 'absolute'/);
        expect(styles).toMatch(/popupShell:\s*\{[\s\S]*zIndex: 4001/);
        expect(styles).toMatch(/popupShell:\s*\{[\s\S]*marginLeft: 'auto'/);
        expect(styles).toMatch(/popupShell:\s*\{[\s\S]*marginRight: 'auto'/);
        expect(styles).toMatch(/popupShell:\s*\{[\s\S]*left: 0/);
        expect(styles).toMatch(/popupShell:\s*\{[\s\S]*right: 0/);
        expect(styles).toMatch(/popupShell:\s*\{[\s\S]*top: 'var\(--topBarBlockSize\)'/);
        expect(styles).toMatch(/popupShell:\s*\{[\s\S]*boxShadow: '0 0 20px var\(--black70a\)'/);
        expect(styles).toMatch(/popupShell:\s*\{[\s\S]*padding: '10px'/);
        expect(styles).toMatch(/popupShell:\s*\{[\s\S]*border: '1px solid var\(--SmartThemeBorderColor\)'/);
        expect(styles).toMatch(/popupShell:\s*\{[\s\S]*borderRadius: '0 0 10px 10px'/);
        expect(styles).toMatch(/popupShell:\s*\{[\s\S]*overflowY: 'auto'/);
        expect(script).toContain("popup.style.display = 'none'");
        expect(popup).toContain("if (popup) popup.style.display = 'none';");
    });
});
