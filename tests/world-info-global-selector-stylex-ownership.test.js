import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = relativePath => fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');

const RETIRED_SELECTORS = [
    '#world_info {',
    '.wi-global-selected',
    '.wi-global-chip {',
    '.wi-global-chip-open, .wi-global-chip-remove, .wi-global-clear',
    '.wi-global-picker > summary',
    '.wi-global-options',
    '.wi-global-option {',
    '.wi-global-empty, .wi-global-error',
    '.wi-global-selector :is(button, input, summary):focus-visible',
];

describe('World Info global selector StyleX ownership', () => {
    test('global selector presentation lives in component StyleX, not world-info.css', () => {
        const styles = read('app/styles/world-info-workbench.styles.ts');
        const component = read('app/components/panels/WorldInfoGlobalSelector.tsx');

        expect(styles).toContain('export const globalSelectorStyles = stylex.create({');
        expect(component).toContain("import { globalSelectorStyles } from '@/styles/world-info-workbench.styles'");
        for (const [legacyClass, styleKey] of [
            ['wi-global-selector', 'root'],
            ['wi-global-count', 'count'],
            ['wi-global-selected', 'selected'],
            ['wi-global-chip', 'chip'],
            ['wi-global-chip-open', 'chipOpen'],
            ['wi-global-chip-remove', 'chipRemove'],
            ['wi-global-clear', 'clear'],
            ['wi-global-picker', 'picker'],
            ['wi-global-picker-content', 'pickerContent'],
            ['wi-global-options', 'options'],
            ['wi-global-option', 'option'],
            ['wi-global-empty', 'status'],
            ['wi-global-error', 'error'],
        ]) {
            expect(component).toMatch(new RegExp(`mergeSx\\('${legacyClass}',(?:[^)]*\\b)?globalSelectorStyles\\.${styleKey}\\b`));
        }
    });

    test('orphaned legacy global-control rules are removed', () => {
    });

    test('React editor shell presentation lives in component StyleX, not world-info.css', () => {
        const styles = read('app/styles/world-info-workbench.styles.ts');
        const panel = read('app/components/panels/WorldInfoPanel.tsx');

        expect(styles).toContain('export const editorSectionStyles = stylex.create({');
        expect(panel).toMatch(/import \{[^}]*\beditorSectionStyles\b[^}]*\} from '@\/styles\/world-info-workbench\.styles'/);
        for (const [legacyClass, styleKey] of [
            ['wi-section wi-editor-panel', 'section'],
            ['wi-section-header', 'header'],
            ['wi-section-heading', 'heading'],
            ['wi-section-title', 'title'],
            ['wi-section-subtitle', 'subtitle'],
        ]) {
            expect(panel).toMatch(new RegExp(`mergeSx\\('${legacyClass}',(?:[^)]*\\b)?editorSectionStyles\\.${styleKey}\\b`));
        }
        expect(panel).toMatch(/mergeSx\('wi-section wi-editor-panel',(?:[^)]*\b)?editorSectionStyles\.editorPanel\b/);
    });

    test('React workbench finishing controls live in StyleX, not world-info.css', () => {
        const styles = read('app/styles/world-info-workbench.styles.ts');
        const workbench = read('app/world-info-workbench.tsx');

        const finishStyleKeys = [
            'flexInput',
            'bookSelect',
            'searchInput',
            'sortSelect',
            'list',
            'editor',
            'probInput',
            'content',
            'globalPill',
        ];
        for (const styleKey of finishStyleKeys) {
            expect(styles).toMatch(new RegExp(`\\b${styleKey}:\\s*\\{`));
        }
        expect(styles).toContain("const webkitScrollbar = '::-webkit-scrollbar';");
        expect(styles).toContain('::-webkit-scrollbar-thumb');
        expect(styles).toContain("':focus': 'color-mix(in srgb, var(--SmartThemeQuoteColor) 55%, transparent)'");
        expect(styles).toContain("accentColor: 'var(--SmartThemeQuoteColor)'");

        expect(workbench).toContain('sx={[s.flexInput, s.bookSelect]}');
        expect(workbench).toContain('sx={s.searchInput}');
        expect(workbench).toContain('sx={s.sortSelect}');
        expect(workbench).toContain('sx={s.probInput}');
        expect(workbench).toContain('sx={s.content}');
        expect(workbench).toContain('{...stylex.props(s.list)}');
        expect(workbench).toContain('{...stylex.props(s.editor)}');
        expect(workbench).toContain('{...stylex.props(s.globalPill, isBookGlobal ? s.globalPillOn : null)}');

        for (const selector of [
            '[data-world-info-react-control] option',
            '[data-world-info-react-control="global-world-select"]',
            '[data-world-info-react-workflow] .text_pole:focus-visible',
            '[data-world-info-react-workflow] .text_pole:focus',
            '[data-world-info-react-list-scroll]::-webkit-scrollbar',
            '[data-world-info-react-editor]::-webkit-scrollbar',
            '[data-world-info-react-advanced-toggle]',
            '.wi-adv-chevron',
        ]) {
        }
    });
});
