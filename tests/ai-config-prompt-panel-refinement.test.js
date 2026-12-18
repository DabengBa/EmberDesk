import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

function read(relativePath) {
    return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

describe('compact AI config + prompt panel refinements', () => {
    test('preset controls use one compact row with accessible icon actions', () => {
        const panel = read('app/components/ai-config/AiConfigPanel.tsx');
        const menu = read('app/components/ai-config/PresetActionsMenu.tsx');
        const styles = read('app/components/ai-config/preset-actions.styles.ts');

        expect(panel).toContain('className={`preset-actions-row');
        expect(panel).toMatch(/<div className=\{`preset-actions-row[\s\S]{0,200}>\s*<select id="settings_preset_openai"[\s\S]{0,900}id="new_oai_preset"/);
        expect(panel).toContain('id="new_oai_preset"');
        expect(panel).toContain('fa-solid fa-file-circle-plus');
        expect(panel).not.toMatch(/>\s*\{translate\('New preset'\)\}/);
        expect(panel).toContain('title={translate(\'New preset\')}');
        expect(menu).toContain('dirty ? translate(\'Save changes\') : translate(\'Save\')');
        expect(menu).toContain('title={dirty ? translate(\'Save changes\') : translate(\'Save\')}');
        expect(menu).toContain('aria-haspopup="menu"');
        expect(styles).toContain('borderColor: \'#22201D\'');
        expect(styles).toContain('backgroundColor: \'#1A1816\'');
        expect(styles).toContain('color: \'#C88A3B\'');
        expect(styles).toContain('borderRadius: \'5px\'');
    });

    test('reply pipeline uses an accessible toggle and numbered steps', () => {
        const panel = (read('app/components/prompt-panel/PromptPanel.tsx') + read('app/components/prompt-panel/PromptPanelRows.tsx'));
        expect(panel).toMatch(/type="checkbox"\s+className="workspace-module-toggle"\s+aria-label=\{translate\('Reply pipeline'\)\}/);
        expect(panel).toContain('bridge.setPipelineEnabled(event.target.checked)');
        expect(panel).not.toContain('No pipeline steps configured. Add a row for another tool round; rows run in order.');
        expect(panel).toContain('{translate(\'Step\')} {index + 1}');
        expect(panel).toContain('bridge.updatePipelineStep(index, { model: event.target.value })');
        expect(panel).toContain('aria-label={translate(\'Step model\')}');
        expect(panel).toContain('list="prompt-panel-pipeline-models"');
    });

    test('system prompt markers are locked, dashed, and never expandable', () => {
        const panel = (read('app/components/prompt-panel/PromptPanel.tsx') + read('app/components/prompt-panel/PromptPanelRows.tsx'));
        const styles = read('app/components/prompt-panel/prompt-list.styles.ts');

        expect(panel).toContain('translate(\'新增\')');
        expect(panel).toContain('listStyles.lockedItem');
        expect(panel).toContain('translate(\'Locked\')');
        expect(panel).toContain('fa-solid fa-lock');
        expect(panel).not.toContain('prompt?.marker ? (');
        expect(panel).not.toContain('Placeholder; content is injected at runtime');
        expect(panel).not.toContain('Placeholder prompt; content is injected at runtime and cannot be edited.');
        expect(styles).toContain('lockedItem:');
        expect(styles).toContain('borderStyle: \'dashed\'');
        expect(styles).toContain('borderColor: \'rgb(234 228 220 / 12%)\'');
        expect(styles).toContain('backgroundColor: \'#1A1816\'');
        expect(styles).toContain('borderRadius: \'10px\'');
    });

    test('generation controls use warm compact styling with inline k units', () => {
        const panel = read('app/components/ai-config/AiConfigPanel.tsx');
        const styles = read('app/components/ai-config/ai-config-controls.styles.ts');

        expect(panel).toContain('unit="k"');
        expect(panel).toContain('data-unit="k"');
        expect(panel).toContain('id="stream_toggle"');
        expect(styles).toContain('backgroundColor: \'#141312\'');
        expect(styles).toContain('borderColor: \'rgb(255 244 230 / 8%)\'');
        expect(styles).toContain('borderRadius: \'5px\'');
        expect(styles).toContain('borderRadius: \'10px\'');
    });
});
