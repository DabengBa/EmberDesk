import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from '@jest/globals';

const __filename = fileURLToPath(import.meta.url);
const repoRoot = path.resolve(path.dirname(__filename), '..');

function read(relativePath) {
    return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

describe('AI config control ownership', () => {
    test('configuration grid and headings no longer depend on legacy CSS', () => {
        const panel = read('app/components/ai-config/AiConfigPanel.tsx');
        expect(panel).toContain('aiConfigControlStyles.sectionHeader');
        expect(panel).toContain('aiConfigControlStyles.rangePair');
        expect(panel).toContain('aiConfigControlStyles.featuresGrid');
        expect(read('app/styles/workspace-effects.css')).not.toMatch(/^\s*\.(?:config-section-header|features-grid|range-block-pair)\b/m);
    });

    test('the panel owns its section spacing and separators', () => {
        const panel = read('app/components/ai-config/AiConfigPanel.tsx');
        expect(panel.match(/className=\{configSectionClass\}/g)).toHaveLength(1);
        expect(panel.match(/className=\{dividedConfigSectionClass\}/g)).toHaveLength(2);
        expect(read('app/styles/workspace-effects.css')).not.toMatch(/\.ai-config-section\s*[+{]|#advanced-ai-config-block\s*\{/);
    });

    test('segmented controls use StyleX and native checkboxes share workspace styling', () => {
        const panel = read('app/components/ai-config/AiConfigPanel.tsx');
        const styles = read('app/components/ai-config/ai-config-controls.styles.ts');
        const css = read('app/styles/workspace-effects.css');

        expect(styles).toContain('export const aiConfigControlStyles = stylex.create({');
        expect(panel).toContain("import { aiConfigControlStyles } from './ai-config-controls.styles'");
        expect(panel).toContain('aiConfigControlStyles.segmentedControl');
        expect(panel).toContain('aiConfigControlStyles.segmentedOption');
        expect(panel).toContain('aiConfigControlStyles.switchRow');
        expect(panel).toContain('className="workspace-module-toggle"');
        expect(read('app/components/prompt-panel/PromptPanel.tsx')).toContain('className="workspace-module-toggle"');
        expect(panel).toContain('features-grid');

        for (const selector of [
            '.segmented-control',
            '.seg-option',
            '.ai-switch-row',
            '.ai-switch-input',
            '.ai-switch {',
            '.ai-switch-thumb',
        ]) {
            expect(css).not.toContain(selector);
        }
    });

    test('native labels, radios and runtime selectors stay wired', () => {
        const panel = read('app/components/ai-config/AiConfigPanel.tsx');
        for (const marker of [
            'htmlFor="stream_toggle"',
            'id="stream_toggle"',
            'name="reasoning_effort_ui"',
            'name="verbosity_ui"',
            'data-sync-select="openai_reasoning_effort"',
            'data-sync-select="openai_verbosity"',
            'id="openai_reasoning_effort"',
            'id="openai_verbosity"',
            'aria-hidden="true"',
        ]) {
            expect(panel).toContain(marker);
        }
        expect(panel).toContain("radio('reasoning_effort', 'high')");
        expect(panel).toContain("radio('verbosity', 'high')");
    });

    test('preset action menu visuals are owned by React StyleX with native hooks preserved', () => {
        const panel = read('app/components/ai-config/AiConfigPanel.tsx');
        const menu = read('app/components/ai-config/PresetActionsMenu.tsx');
        const styles = read('app/components/ai-config/preset-actions.styles.ts');
        const css = read('app/styles/workspace-effects.css');

        expect(styles).toContain('export const presetActionStyles = stylex.create({');
        for (const key of [
            'row: {',
            'rowButton: {',
            'menu: {',
            'saveButton: {',
            'trigger: {',
            'popup: {',
            'popupItem: {',
            'popupDanger: {',
        ]) {
            expect(styles).toContain(key);
        }
        expect(styles).toContain("':is(.show)'");
        expect(styles).toContain("':is(.show)'");
        expect(styles).toContain("':is(.is-dirty)'");
        expect(styles).toContain("':is(hr)'");
        expect(styles).toContain("color-mix(in srgb, var(--warning) 14%, transparent)");

        expect(panel).toContain("import { presetActionStyles } from './preset-actions.styles'");
        expect(panel).toContain('presetActionStyles.row');
        expect(panel).toContain('presetActionStyles.rowButton');
        expect(panel).toContain('className={`preset-actions-row');
        expect(menu).toContain("import { presetActionStyles } from './preset-actions.styles'");
        for (const marker of [
            'presetActionStyles.saveButton',
            'presetActionStyles.menu',
            'presetActionStyles.trigger',
            'presetActionStyles.popup',
            'presetActionStyles.popupItem',
            'presetActionStyles.popupDanger',
            'className={`preset-actions-menu',
            'preset-menu-trigger margin0 menu_button menu_button_icon${',
            'id="update_oai_preset"',
            "' is-dirty'",
            'id="openai_preset_import_file"',
            'aria-haspopup="menu"',
            'aria-expanded={open}',
            '.querySelector<HTMLElement>(\'.preset-menu-trigger\')?.focus()',
            ".querySelector<HTMLElement>('.preset-popup-menu-item')?.focus()",
            "event.stopPropagation();",
        ]) {
            expect(menu).toContain(marker);
        }
        for (const marker of [
            'id="import_oai_preset"',
            'id="export_oai_preset"',
            'id="delete_oai_preset"',
            'preset-popup-menu-item preset-menu-danger',
            'xstyle={presetActionStyles.popupItem}',
        ]) {
            expect(menu).toContain(marker);
        }

        for (const selector of [
            '.preset-actions-row {',
            '.preset-actions-row > .menu_button',
            '.preset-actions-row .preset-actions-menu',
            '.preset-actions-menu {',
            '.preset-save-button.is-dirty',
            '.preset-menu-trigger {',
            '.preset-popup-menu {',
            '.preset-popup-menu.show',
            '.preset-popup-menu-item {',
            '.preset-popup-menu-item:hover',
            '.preset-popup-menu hr',
            '.preset-popup-menu-item.preset-menu-danger',
        ]) {
            expect(css).not.toContain(selector);
        }
    });
});
