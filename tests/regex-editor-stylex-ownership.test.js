import { existsSync, readFileSync } from 'node:fs';

test('regex editor owns option and validation styles without losing hooks', () => {
    const editor = readFileSync(new URL('../app/components/regex/RegexEditor.tsx', import.meta.url), 'utf8');
    const path = new URL('../public/scripts/extensions/regex/style.css', import.meta.url);
    const legacy = existsSync(path) ? readFileSync(path, 'utf8') : '';
    expect(editor).toContain('stylex.create(');
    expect(editor).toContain('regex-editor-option-group');
    expect(editor).toContain('regex-validation-error');
    expect(legacy).not.toMatch(/\.regex_editor \.regex-validation-error\s*\{/);
    expect(legacy).not.toMatch(/\.regex-editor-options\s*\{/);
    expect(legacy).not.toMatch(/\.regex-editor-options > \.regex-editor-option-group\s*\{/);
});

test('regex React surfaces own their debugger, import target, list and settings styles', () => {
    const read = relativePath => readFileSync(new URL(relativePath, import.meta.url), 'utf8');
    const readStyles = relativePath => read(relativePath);
    const legacy = ['../public/scripts/extensions/regex/style.css', '../public/scripts/extensions/regex/debugger.css']
        .map(path => existsSync(new URL(path, import.meta.url)) ? read(path) : '').join('\n');
    const workspaceEntry = read('../app/components/workspace/workspace-entry.ts');

    const debuggerComponent = read('../app/components/regex/RegexDebugger.tsx') + '\n' + read('../app/components/regex/regex-debugger.styles.ts');
    const debuggerStyles = readStyles('../app/components/regex/regex-debugger.styles.ts');
    for (const hook of ['regex-debugger-container', 'regex-debugger-rules-list', 'regex-debugger-no-rules', 'regex-debugger-rule', 'regex-debugger-tester', 'regex-debugger-results', 'regex-debugger-io', 'step-header', 'step-output', 'regex_debugger_expand_steps', 'regex_debugger_save_order', 'regex_debugger_raw_input', 'regex_debugger_steps_output', 'regex_debugger_final_output', 'regex_debugger_result_hint', 'regex_debugger_run_test_header', 'regex_debugger_rules', 'step-metrics', 'regex-debugger-summary', 'green_hl', 'red_hl']) {
        expect(debuggerComponent).toContain(hook);
    }
    expect(debuggerStyles).toMatch(/:is\([^)]*regex-debugger-container/);
    expect(debuggerStyles).toContain(':is(#regex_debugger_rules)');
    expect(debuggerStyles).toContain(':is(.step-metrics)');
    expect(debuggerStyles).toContain(':is(mark.green_hl)');
    expect(debuggerStyles).toContain(':is(mark.red_hl)');

    const importTarget = read('../app/components/regex/RegexImportTargetControl.tsx');
    const importStyles = readStyles('../app/components/regex/regex-import-target.styles.ts');
    expect(importTarget).toContain('regex-import-targets');
    expect(importStyles).toContain(':is(.regex-import-targets) :is(label)');
    expect(read('../app/components/local-dialogs/popup-controls.styles.ts')).toContain(':is(.popup:has(.regex-import-targets) .popup-button-close)');

    const ruleList = read('../app/components/regex/RegexRuleList.tsx');
    const listStyles = readStyles('../app/components/regex/regex-list.styles.ts');
    for (const hook of ['regex-script-label', 'regex-react-row', 'regex-react-disabled', 'regex-react-actions', 'regex-react-bulk', 'regex-react-drag', 'regex-react-menu', 'regex-react-menu-items', 'regex-list-status']) {
        expect(ruleList).toContain(hook);
    }
    expect(listStyles).toContain(':is(.regex-react-row)');
    expect(listStyles).toContain(':is(.regex-list-status:not(:empty))');

    const settings = read('../app/components/regex/RegexSettingsPanel.tsx');
    const settingsStyles = readStyles('../app/components/regex/regex-settings.styles.ts');
    for (const hook of ['regex_settings', 'regex-script-container', 'scoped_scripts_block', 'preset_scripts_block', 'regex_scoped_toggle', 'regex_preset_toggle', 'enable_scoped', 'regex-toggle-on', 'regex-toggle-off', 'regex_bulk_edit']) {
        expect(settings).toContain(hook);
    }
    expect(settingsStyles).toContain('#preset_scripts_block:not(:has(#regex_preset_toggle:checked))');
    expect(settingsStyles).toContain('.enable_scoped:checked ~ .regex-toggle-on');

    const editor = read('../app/components/regex/RegexEditor.tsx');
    const editorStyles = readStyles('../app/components/regex/regex-editor.styles.ts');
    for (const hook of ['regex_editor', 'regex_test_mode', 'regex_info_block_wrapper', 'regex_info_block', 'regex_info_block_flags_hint']) {
        expect(editor).toContain(hook);
    }
    expect(editorStyles).toContain(':is(#regex_info_block_wrapper:has(#regex_info_block:empty))');

    for (const selector of ['.regex-debugger-container', '.regex-debugger-rule', '.step-header', '.step-metrics', 'mark.green_hl', 'mark.red_hl', '.regex-import-targets label', '.regex-react-row', '.regex-script-container', '#regex_info_block_wrapper', '#regex_test_mode']) {
        expect(legacy).not.toContain(selector);
    }
    expect(legacy).not.toContain('@import "debugger.css"');
    expect(workspaceEntry).not.toContain('/scripts/extensions/regex/style.css');
});
