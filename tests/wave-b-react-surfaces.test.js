import { describe, expect, test } from '@jest/globals';
import { readRepoFile } from './helpers/frontend-compatibility-contract.js';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const repoRoot = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..');

describe('Wave B React surfaces', () => {
    test('regex editor/settings/debugger/import-target markup is React-owned', () => {
        const editor = readRepoFile('app/components/regex/RegexEditor.tsx');
        const settings = readRepoFile('app/components/regex/RegexSettingsPanel.tsx');

        const debuggerPanel = readRepoFile('app/components/regex/RegexDebugger.tsx');
        const importTarget = readRepoFile('app/components/regex/RegexImportTargetControl.tsx');
        const indexJs = readRepoFile('public/scripts/extensions/regex/index.js');

        // Editor: React-controlled form keeps the legacy field classes and IDs.
        for (const token of [
            'id="regex_editor_template"',
            'id="regex_test_mode_toggle"',
            'id="regex_test_mode"',
            'id="regex_test_input"',
            'id="regex_test_output"',
            'id="regex_info_block"',
            'className="regex_script_name text_pole textarea_compact"',
            'find_regex',
            'regex_replace_string',
            'regex_trim_strings',
            'name="replace_position"',
            'name="disabled"',
            'name="only_format_display"',
            'name="only_format_prompt"',
            'name="run_on_edit"',
            'name="substitute_regex"',
            'name="min_depth"',
            'name="max_depth"',
        ]) {
            expect(editor).toContain(token);
        }

        // Settings panel: extension drawer buttons bound in index.js init.
        for (const id of ['open_regex_editor', 'open_regex_debugger', 'open_scoped_editor', 'open_preset_editor', 'import_regex_file']) {
            expect(settings).toContain(`id="${id}"`);
        }

        // Debugger: rule/step templates stay as inert <template> nodes for cloning.
        expect(debuggerPanel).toContain('id="regex_debugger_rule_template"');
        expect(debuggerPanel).toContain('id="regex_debugger_step_template"');
        expect(debuggerPanel).toContain('id="regex_debugger_rules"');
        expect(debuggerPanel).toContain('id="regex_debugger_steps_output"');

        // Import target radio group (ids are composed from the target value).
        expect(importTarget).toContain('regex_import_target_');
        for (const value of ["value: 'global'", "value: 'preset'", "value: 'scoped'"]) {
            expect(importTarget).toContain(value);
        }

        // Legacy adapter calls the mounts instead of fetching templates.
        expect(indexJs).toContain('workspacePanels.mountRegexEditor(editorHost, {');
        expect(indexJs).toContain('workspacePanels.mountRegexSettings(regexSettingsHost, {');
        expect(indexJs).toContain('workspacePanels.mountRegexDebugger(debuggerHost, {');
        expect(indexJs).toContain('workspacePanels.mountRegexImportTarget(template, {');
        expect(indexJs).toContain('characterName: getWorkspaceCharacters()[getWorkspaceCharacterIndex()]?.name');
        expect(importTarget).toContain('disabled: !characterName');
        expect(importTarget).toContain('disabled: !presetName');
        expect(indexJs).not.toContain("renderFeatureTemplateAsync('regex', 'editor')");
        expect(indexJs).not.toContain("renderFeatureTemplateAsync('regex', 'dropdown')");
        expect(indexJs).not.toContain("renderFeatureTemplateAsync('regex', 'debugger')");
        expect(indexJs).not.toContain("renderFeatureTemplateAsync('regex', 'importTarget')");

        // No jQuery control bindings remain for migrated regex surfaces.
        for (const binding of [
            "$('#open_regex_editor')",
            "$('#open_regex_debugger')",
            "$('#open_scoped_editor')",
            "$('#open_preset_editor')",
            "$('#import_regex_file')",
            "$('#import_regex')",
            "$('#regex_scoped_toggle')",
            "$('#regex_preset_toggle')",
            "$('#regex_presets')",
            'sortable(',
        ]) {
            expect(indexJs).not.toContain(binding);
        }

        // Migrated templates are deleted; embedded-script alert templates remain.
        for (const gone of ['editor.html', 'dropdown.html', 'debugger.html', 'importTarget.html']) {
            expect(fs.existsSync(path.join(repoRoot, 'public/scripts/extensions/regex', gone))).toBe(false);
        }
        for (const kept of ['embeddedScripts.html', 'presetEmbeddedScripts.html']) {
            expect(fs.existsSync(path.join(repoRoot, 'public/scripts/extensions/regex', kept))).toBe(true);
        }
        expect(fs.existsSync(path.join(repoRoot, 'public/scripts/extensions/regex/scriptTemplate.html'))).toBe(false);
    });

    test('tool bindings surface lives inside the regex drawer', () => {
        const settings = readRepoFile('app/components/regex/RegexSettingsPanel.tsx');
        const panel = readRepoFile('app/components/regex/ToolBindingsPanel.tsx');
        const editor = readRepoFile('app/components/regex/ToolBindingEditor.tsx');
        const bindingsJs = readRepoFile('public/scripts/tool-bindings.js');
        const workspacePanels = readRepoFile('app/workspace-panels.tsx');

        // The regex workbench stays mounted (displayNone toggling) so legacy
        // handler bindings survive tab switches.
        expect(settings).toContain('id="regex_tab_content"');
        expect(settings).toContain('id="tool_bindings_tab_content"');
        expect(settings).toContain('displayNone');
        expect(settings).toContain('<ToolBindingsPanel bridge={toolBindings} />');
        for (const id of ['open_tool_binding_editor', 'saved_tool_bindings', 'tool_choice_required']) {
            expect(panel).toContain(`id="${id}"`);
        }
        expect(panel).toContain('useSyncExternalStore(service.subscribe, service.getSnapshot, service.getSnapshot)');
        expect(panel).toContain('service.setForceTool(event.target.checked)');
        expect(panel).toContain('bridge.openEditor(null)');

        // Controlled editor fields keep the legacy IDs and validation hooks.
        for (const token of [
            'id="tb_name"',
            'id="tb_display_name"',
            'id="tb_description"',
            'id="tb_parameters"',
            'id="tb_action_body"',
            'id="tb_format_message"',
            'name="tb_enabled"',
            'name="tb_stealth"',
            'id="tb_name_error"',
            'id="tb_parameters_error"',
        ]) {
            expect(editor).toContain(token);
        }

        expect(bindingsJs).toContain('workspace.mountToolBindingEditor(host, { existing:');
        expect(workspacePanels).toContain('export function mountToolBindingEditor(container: HTMLElement, options:');
        expect(workspacePanels).toContain('<ToolBindingEditor {...options} />');
    });

    test('tag management popup content is React-owned', () => {
        const component = readRepoFile('app/components/tags/TagManagement.tsx');
        const tags = readRepoFile('public/scripts/tags.js');

        for (const token of [
            'className="menu_button menu_button_icon tag_view_prune"',
            'className="menu_button menu_button_icon tag_view_backup"',
            'className="menu_button menu_button_icon tag_view_restore"',
            'className="menu_button menu_button_icon tag_view_create"',
            'id="tag_view_restore_input"',
            'id="tag_sort_mode_select"',
        ]) {
            expect(component).toContain(token);
        }

        expect(tags).toContain('workspacePanels.mountTagManagement(tagManagementHost,');
        expect(tags).not.toContain("renderTemplateAsync('tagManagement'");
        expect(fs.existsSync(path.join(repoRoot, 'public/scripts/templates/tagManagement.html'))).toBe(false);
    });

    test('macro browser is React-owned; legacy keeps shared detail renderers', () => {
        const component = readRepoFile('app/components/macros/MacroBrowser.tsx');
        const adapter = readRepoFile('public/scripts/macros/engine/MacroBrowser.js');
        const workspacePanels = readRepoFile('app/workspace-panels.tsx');

        // React surface keeps the class contract used by macros.css.
        for (const token of [
            'macroBrowser',
            'macro-toolbar',
            'macro-search-input',
            'macro-sort-btn',
            'macro-container',
            'macro-list-panel',
            'macro-category-header',
            'macro-item',
            'macro-signature',
            'macro-desc-preview',
            'macro-alias-indicator',
            'macro-source',
            'macro-details-panel',
            'macro-details-placeholder',
            'isFiltered',
            'isAlias',
        ]) {
            expect(component).toContain(token);
        }
        // Same fuzzy-search weighting as the legacy implementation.
        expect(component).toContain("weight: 10");
        expect(component).toContain('threshold: 0.2');

        // Adapter passes live registry data and the shared helpers.
        expect(adapter).toContain('getAllMacros({ excludeHiddenAliases: true })');
        expect(adapter).toContain('getAllMacros()');
        expect(adapter).toContain('formatMacroSignature, renderMacroDetails');
        expect(adapter).toContain('module.mountMacroBrowser(host');
        expect(workspacePanels).toContain('export function mountMacroBrowser(');

        // Shared detail renderers stay for the autocomplete consumer.
        expect(adapter).toContain('export function renderMacroDetails(');
        expect(adapter).toContain('export function formatMacroSignature(');
        const autocomplete = readRepoFile('public/scripts/autocomplete/EnhancedMacroAutoCompleteOption.js');
        expect(autocomplete).toContain('renderMacroDetails');
    });

    test('mountSmallPanel commits synchronously for post-mount binding', () => {
        const workspacePanels = readRepoFile('app/workspace-panels.tsx');
        expect(workspacePanels).toContain('flushSync');
    });
});
