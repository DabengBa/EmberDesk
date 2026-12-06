import { describe, expect, test } from '@jest/globals';
import { readRepoFile } from './helpers/frontend-compatibility-contract.js';

describe('retired Advanced Formatting drawer', () => {
    test('drawer host, mount adapter, and panel component are gone', () => {
        const indexHtml = readRepoFile('app/components/workspace/WorkspaceHost.tsx');
        const adapter = readRepoFile('public/scripts/power-user.js');
        const workspacePanels = readRepoFile('app/workspace-panels.tsx');
        const script = readRepoFile('public/script.js');

        expect(indexHtml).not.toContain('id="AdvancedFormatting"');
        expect(indexHtml).not.toContain('id="advanced-formatting-button"');
        expect(adapter).not.toContain('mountAdvancedFormattingPanel');
        expect(workspacePanels).not.toContain('AdvancedFormattingPanel');
        expect(script).not.toContain('mountAdvancedFormattingPanel()');
    });

    test('retired drawer element ids are not rebound by legacy modules', () => {
        const powerUser = readRepoFile('public/scripts/power-user.js');
        const reasoning = readRepoFile('public/scripts/reasoning.js');

        for (const source of [powerUser, reasoning]) {
            expect(source).not.toContain('#sysprompt_select');
            expect(source).not.toContain('#sysprompt_content');
            expect(source).not.toContain('#reasoning_select');
            expect(source).not.toContain('#tokenizer');
            expect(source).not.toContain('#start_reply_with');
        }
    });

    test('tokenizer options are data-driven, not DOM-discovered', () => {
        const tokenizers = readRepoFile('public/scripts/tokenizers.js');
        expect(tokenizers).toContain('TOKENIZER_OPTIONS');
        expect(tokenizers).not.toContain("$('#tokenizer')");
        expect(tokenizers).not.toContain("$('#tokenizer').find('option')");
    });
});

describe('retired formatting preset managers', () => {
    test('preset rows and master import/export are gone from the settings surface', () => {
        const surface = readRepoFile('app/components/settings/SettingsSurface.tsx');

        expect(surface).not.toContain('apiId="sysprompt"');
        expect(surface).not.toContain('apiId="reasoning"');
        expect(surface).not.toContain('FormattingPresetRow');
        expect(surface).not.toContain('FormattingMasterActions');
        expect(surface).not.toContain('TemplatePresetManager');
    });

    test('legacy preset-manager keeps openai delegation only', () => {
        const presetManager = readRepoFile('public/scripts/preset-manager.js');

        for (const helper of [
            'getFormattingPresetList',
            'syncFormattingPresetList',
            'saveFormattingPreset',
            'deleteFormattingPreset',
            'restoreFormattingPreset',
        ]) {
            expect(presetManager).not.toContain(helper);
        }
        // React owns preset actions; compatibility calls use the live service.
        expect(presetManager).toContain('getOpenAIPresetService().delete(name)');
        expect(presetManager).not.toContain('data-preset-manager-');
        expect(presetManager).not.toContain('af_master');
        expect(presetManager).not.toContain('performMasterImport');
        expect(presetManager).not.toContain('performMasterExport');
    });

    test('runtime command contract has no formattingPreset bridge', () => {
        const provider = readRepoFile('public/scripts/react-runtime-provider.js');
        const script = readRepoFile('public/script.js');
        const port = readRepoFile('app/compat/runtime-port.ts');

        expect(provider).not.toContain('formattingPreset');
        expect(script).not.toContain('formattingPreset');
        expect(port).not.toContain('formattingPreset');
    });

    test('workspace panels commit before runtime settings hydration', () => {
        const startup = readRepoFile('app/lib/workspace-startup.ts');
        const stageIndex = startup.indexOf("await ports.measure('workspacePanels', () => ports.commitPanels(workspace));");
        const settingsIndex = startup.indexOf('await tasks.loadSettings();');
        expect(stageIndex).toBeGreaterThan(-1);
        expect(settingsIndex).toBeGreaterThan(-1);
        expect(stageIndex).toBeLessThan(settingsIndex);
    });
});
