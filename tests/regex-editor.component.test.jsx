import React, { createRef } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { RegexEditor } from '../app/components/regex/RegexEditor';
import { RegexDebugger } from '../app/components/regex/RegexDebugger';
import { RegexSettingsPanel } from '../app/components/regex/RegexSettingsPanel';
import { RegexImportTargetControl } from '../app/components/regex/RegexImportTargetControl';

describe('RegexEditor, RegexDebugger and RegexImportTargetControl (Vitest Browser Mode)', () => {
    let container;
    let root;
    let fixture;

    function mountFixture(initial = null) {
        if (root) {
            root.unmount();
        }
        if (container) {
            container.remove();
        }
        container = document.createElement('div');
        document.body.appendChild(container);
        const calls = [];
        fixture = {
            calls,
            editor: createRef(),
            debugger: createRef(),
            target: createRef(),
            fail: false,
        };
        const record = (name, ...args) => {
            calls.push([name, ...args]);
            if (fixture.fail) {
                throw new Error('preset failed');
            }
        };
        const groups = [
            { key: 'global', label: 'Global', rules: [{ id: 'a', name: 'First' }, { id: 'b', name: 'Second' }] },
            { key: 'preset', label: 'Preset', rules: [] },
            { key: 'scoped', label: 'Scoped', rules: [] },
        ];
        let selected = 'p';
        const presets = {
            list: () => ({ presets: [{ id: 'p', name: 'Preset A' }, { id: 'q', name: 'Preset B' }], selected }),
            select: id => {
                record('select', id);
                selected = id;
            },
            create: () => record('create'),
            update: () => record('update'),
            apply: () => record('apply'),
            delete: () => record('delete'),
        };
        const toolbar = {
            openEditor: type => record('editor', type),
            openDebugger: () => record('debugger'),
            importFiles: files => record('import', files.length),
            setScopedAllowed: allowed => {
                record('scoped', allowed);
                toolbar.scopedAllowed = allowed;
            },
            setPresetAllowed: allowed => {
                record('preset', allowed);
                toolbar.presetAllowed = allowed;
            },
            setGlobalAllowed: allowed => {
                record('global', allowed);
                toolbar.globalAllowed = allowed;
            },
            scopedAllowed: false,
            presetAllowed: false,
            globalAllowed: true,
            presetName: 'Default',
            characterName: 'Character',
            onError: message => calls.push(['error', message]),
        };
        const emptySnapshot = { groups: [0, 2, 1].map(type => ({ type, key: String(type), available: true, rules: [] })) };
        const bridge = { getSnapshot: () => emptySnapshot, subscribe: () => () => {}, execute: async () => 'saved' };

        root = createRoot(container);
        root.render(
            <>
                <RegexEditor
                    ref={fixture.editor}
                    initial={initial}
                    onRun={(draft, input) => `${draft.findRegex}:${input}`}
                    infoFor={draft => `Info ${draft.scriptName}`}
                />
                <RegexDebugger
                    ref={fixture.debugger}
                    getGroups={() => groups}
                    reorder={async (key, ids) => {
                        record('reorder', key, ids);
                        return 'saved';
                    }}
                    runForDebug={(g, input, options) => {
                        calls.push(['run', g, options]);
                        return { steps: [{ label: g[0].rules[0]?.name ?? 'none', html: '<b>step</b>' }], final: `${input} done` };
                    }}
                    openEditor={(type, id) => record('debugEditor', type, id)}
                    commands={{
                        openStepsPopup: html => record('steps', html),
                        openFinalPopup: result => record('final', result),
                    }}
                />
                <RegexImportTargetControl ref={fixture.target} characterName="Character" />
                <RegexSettingsPanel list={bridge} toolbar={toolbar} presets={presets} />
            </>,
        );
    }

    beforeEach(() => {
        mountFixture(null);
    });

    afterEach(() => {
        root?.unmount();
        container?.remove();
        root = null;
        container = null;
    });

    it('StyleX styles the real debugger, import target and settings descendants', async () => {
        await expect.poll(() => container.querySelector('.regex-debugger-rule')).not.toBeNull();
        expect(getComputedStyle(container.querySelector('.regex-debugger-rule')).display).toBe('flex');
        expect(getComputedStyle(container.querySelector('#regex_debugger_steps_output')).maxHeight).toBe('300px');
        expect(getComputedStyle(container.querySelector('.regex-import-targets label')).display).toBe('grid');
        expect(getComputedStyle(container.querySelector('#saved_preset_scripts')).opacity).toBe('0.55');
        await expect.element(page.getByRole('switch', { name: 'Preset Scripts' })).not.toBeChecked();
        expect(getComputedStyle(container.querySelector('#regex_info_block')).paddingLeft).toBe('20px');
    });

    it('retired placement cannot be selected but remains in historical rules', async () => {
        await expect.poll(() => fixture.editor.current).not.toBeNull();
        expect(container.querySelectorAll('[name=replace_position][value="3"]').length).toBe(0);

        mountFixture({ scriptName: 'Legacy', findRegex: '/a/g', placement: [1, 3] });
        await expect.poll(() => fixture.editor.current).not.toBeNull();
        expect(container.querySelectorAll('[name=replace_position][value="3"]').length).toBe(0);
        await expect.element(page.getByRole('checkbox', { name: 'Rewrite original chat text' })).toBeChecked();
        expect(fixture.editor.current.getDraft().placement).toEqual([1, 3]);

        await page.elementLocator(container.querySelector('[name=replace_position][value="1"]')).click();
        await page.elementLocator(container.querySelector('[name=replace_position][value="2"]')).click();
        expect(fixture.editor.current.validate()).toBe(true);
        expect(fixture.editor.current.getDraft().placement).toEqual([3, 2]);
    });

    it('controlled editor validates, exposes draft and runs live test', async () => {
        await expect.poll(() => fixture.editor.current).not.toBeNull();
        expect(fixture.editor.current.validate()).toBe(false);
        await expect.element(page.elementLocator(container.querySelector('#regex_name_error'))).toBeVisible();

        await page.elementLocator(container.querySelector('#regex_script_name')).fill('Example');
        await page.elementLocator(container.querySelector('#find_regex')).fill('/a/g');
        expect(fixture.editor.current.validate()).toBe(false);
        await expect.element(page.elementLocator(container.querySelector('#regex_placement_error'))).toBeVisible();

        await page.elementLocator(container.querySelector('[name=replace_position][value="2"]')).click();
        await expect.element(page.elementLocator(container.querySelector('#regex_placement_error'))).not.toBeVisible();
        expect(fixture.editor.current.validate()).toBe(true);
        expect(fixture.editor.current.getDraft().placement).toEqual([2]);

        await page.elementLocator(container.querySelector('#regex_test_mode_toggle')).click();
        await page.elementLocator(container.querySelector('#regex_test_input')).fill('hello');
        await expect.element(page.elementLocator(container.querySelector('#regex_test_output'))).toHaveValue('/a/g:hello');
        await expect.element(page.elementLocator(container.querySelector('#regex_info_block'))).toHaveTextContent('Info Example');

        await page.elementLocator(container.querySelector('#find_regex')).fill('[');
        expect(fixture.editor.current.validate()).toBe(false);
        await page.elementLocator(container.querySelector('[name=substitute_regex]')).selectOptions('1');
        await page.elementLocator(container.querySelector('#find_regex')).fill('{{invalid');
        expect(fixture.editor.current.validate()).toBe(true);
    });

    it('new rules require an explicit source and never infer a rewrite from empty timing', async () => {
        const sources = page.getByRole('group', { name: 'Content source' });
        const timing = page.getByRole('group', { name: 'When to apply' });
        for (const name of ['User message', 'AI reply', 'World Info', 'Reasoning content']) {
            await expect.element(sources.getByRole('checkbox', { name, exact: true })).not.toBeChecked();
        }
        const display = timing.getByRole('checkbox', { name: 'When displaying chat' });
        const prompt = timing.getByRole('checkbox', { name: 'Before sending to the model' });
        const rewrite = timing.getByRole('checkbox', { name: 'Rewrite original chat text' });
        await expect.element(display).toBeChecked();
        await expect.element(prompt).not.toBeChecked();
        await expect.element(rewrite).not.toBeChecked();

        await page.elementLocator(container.querySelector('#regex_script_name')).fill('Remove options');
        await page.elementLocator(container.querySelector('#find_regex')).fill('/<plot-options>.*<\\/plot-options>/g');
        await sources.getByRole('checkbox', { name: 'AI reply' }).click();
        await display.click();
        expect(fixture.editor.current.validate()).toBe(false);
        await expect.element(timing.getByRole('alert')).toHaveTextContent('Choose when to apply this rule.');
        await expect.element(display).toHaveFocus();

        await prompt.click();
        await expect.poll(() => timing.getByRole('alert').query()).toBeNull();
        await display.click();
        const getDraft = () => ({ valid: fixture.editor.current.validate(), ...fixture.editor.current.getDraft() });
        expect(getDraft()).toMatchObject({ valid: true, placement: [2], markdownOnly: true, promptOnly: true });

        await rewrite.click();
        expect(getDraft()).toMatchObject({ valid: true, markdownOnly: false, promptOnly: false });
        await expect.element(display).not.toBeChecked();
        await expect.element(prompt).not.toBeChecked();

        await prompt.click();
        await expect.element(rewrite).not.toBeChecked();
        expect(getDraft()).toMatchObject({ valid: true, markdownOnly: false, promptOnly: true });
        await expect.element(page.getByPlaceholder('Leave blank to delete matched text')).toHaveValue('');
        await page.getByText('Replacement syntax', { exact: true }).click();
        await expect.element(page.getByText(/\{\{match\}\}.*\$1.*\$<name>/)).toBeVisible();
    });

    it('debugger local order, save, test and expansion', async () => {
        await page.getByRole('button', { name: 'Move Second up' }).click();
        await page.elementLocator(container.querySelector('#regex_debugger_save_order')).click();
        await expect.poll(() => fixture.calls).toContainEqual(['reorder', 'global', ['b', 'a']]);
        await expect.element(page.getByText('Order saved', { exact: true })).toBeVisible();

        await page.elementLocator(container.querySelector('#regex_debugger_raw_input')).fill('input');
        await page.elementLocator(container.querySelector('#regex_debugger_run_test')).click();
        await expect.element(page.elementLocator(container.querySelector('#regex_debugger_final_output'))).toHaveTextContent('input done');

        await page.elementLocator(container.querySelector('#regex_debugger_rules_global .rule-enabled')).click();
        await page.elementLocator(container.querySelector('[name=display_mode][value=highlight]')).click();
        await page.elementLocator(container.querySelector('#regex_debugger_render_mode')).selectOptions('message');
        await page.elementLocator(container.querySelector('#regex_debugger_run_test')).click();
        const run = fixture.calls.filter(c => c[0] === 'run').at(-1);
        expect(run[1][0].rules.map(rule => rule.id)).toEqual(['a']);
        expect(run[2]).toEqual({ displayMode: 'highlight', renderMode: 'message' });

        await page.getByRole('button', { name: 'Edit First' }).click();
        await expect.poll(() => fixture.calls).toContainEqual(['debugEditor', 0, 'a']);

        await page.elementLocator(container.querySelector('#regex_debugger_expand_steps')).click();
        await page.elementLocator(container.querySelector('#regex_debugger_expand_final')).click();
        await expect.poll(() => fixture.calls.some(c => c[0] === 'final' && c[1]?.text === 'input done')).toBe(true);

        fixture.fail = true;
        await page.elementLocator(container.querySelector('#regex_debugger_save_order')).click();
        await expect.element(page.getByText('Order not saved: preset failed')).toBeVisible();
        fixture.debugger.current.refresh();
        await expect.element(page.elementLocator(container.querySelector('#regex_debugger_result_hint'))).toBeVisible();
    });

    it('presets and toolbar dispatch and errors are visible', async () => {
        await expect.poll(() => container.querySelector('#regex_presets')).not.toBeNull();
        await page.elementLocator(container.querySelector('#regex_presets')).selectOptions('q');
        await page.elementLocator(container.querySelector('#regex_preset_create')).click();
        await page.elementLocator(container.querySelector('#regex_preset_update')).click();
        await page.elementLocator(container.querySelector('#regex_preset_apply')).click();
        await page.elementLocator(container.querySelector('#regex_preset_delete')).click();
        await page.elementLocator(container.querySelector('#open_regex_editor')).click();
        await page.elementLocator(container.querySelector('#open_preset_editor')).click();
        await page.elementLocator(container.querySelector('#open_scoped_editor')).click();
        await page.elementLocator(container.querySelector('#open_regex_debugger')).click();
        await page.elementLocator(container.querySelector('#regex_scoped_toggle')).click();
        await page.elementLocator(container.querySelector('#regex_preset_toggle')).click();
        await page.elementLocator(container.querySelector('#regex_global_toggle')).click();
        await expect.element(page.elementLocator(container.querySelector('#regex_global_toggle'))).not.toBeChecked();

        const file = new File(['{}'], 'rules.json', { type: 'application/json' });
        await userEvent.upload(container.querySelector('#import_regex_file'), file);
        await expect.poll(() => fixture.calls).toEqual(expect.arrayContaining([
            ['select', 'q'],
            ['create'],
            ['update'],
            ['apply'],
            ['delete'],
            ['editor', 0],
            ['editor', 1],
            ['editor', 2],
            ['debugger'],
            ['scoped', true],
            ['preset', true],
            ['global', false],
            ['import', 1],
        ]));

        await expect.element(page.elementLocator(container.querySelector('#regex_import_target_preset'))).toBeDisabled();
        await page.elementLocator(container.querySelector('#regex_import_target_scoped')).click();
        expect(fixture.target.current.getTarget()).toBe('scoped');

        fixture.fail = true;
        await page.elementLocator(container.querySelector('#regex_preset_create')).click();
        await expect.poll(() => fixture.calls).toContainEqual(['error', 'preset failed']);
    });
});
