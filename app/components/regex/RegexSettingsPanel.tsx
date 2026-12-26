import { Button, Stack, Text } from '@astryxdesign/core';
import { HiddenFileInput } from '@/components/fields/HiddenFileInput';
import { useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { aiConfigControlStyles } from '../ai-config/ai-config-controls.styles';
import { FieldSwitch } from '../fields/FieldSwitch';
import { SlidingHighlight } from '../controls/SlidingHighlight';
import { RegexBulkControls, RegexRuleGroup, useRegexList } from './RegexRuleList';
import { regexSettingsStyles as sx } from './regex-settings.styles';
import type { RegexListBridge } from './regex-list-types';
import type { RegexPresetController, RegexToolbar } from './regex-types';
import { RegexPresetControls } from './RegexPresetControls';
import { ToolBindingsPanel, ToolBindingsToolbar, type ToolBindingsBridge } from './ToolBindingsPanel';
import { AppIcon } from '@/components/icons/AppIcon';

const scopes = [
    { type: 0, id: 'global_scripts_block', list: 'saved_regex_scripts', create: 'open_regex_editor', toggle: 'regex_global_toggle', title: 'Global Scripts', allowed: 'globalAllowed', setAllowed: 'setGlobalAllowed', newTitle: 'New global regex script' },
    { type: 2, id: 'preset_scripts_block', list: 'saved_preset_scripts', create: 'open_preset_editor', toggle: 'regex_preset_toggle', title: 'Preset Scripts', allowed: 'presetAllowed', setAllowed: 'setPresetAllowed', binding: 'presetName', newTitle: 'New preset regex script' },
    { type: 1, id: 'scoped_scripts_block', list: 'saved_scoped_scripts', create: 'open_scoped_editor', toggle: 'regex_scoped_toggle', title: 'Character Scripts', allowed: 'scopedAllowed', setAllowed: 'setScopedAllowed', binding: 'characterName', newTitle: 'New character regex script' },
] as const;

/** Keep both tabs mounted so existing DOM hooks and list state survive tab changes. */
export function RegexSettingsPanel({ list: listBridge, bridge, toolbar, presets, toolBindings }: { list?: RegexListBridge; bridge?: RegexListBridge; toolbar?: RegexToolbar; presets?: RegexPresetController; toolBindings?: ToolBindingsBridge }) {
    useTranslated('');
    const [tab, setTab] = useState<'regex' | 'tools'>('regex');
    const [scopePending, setScopePending] = useState(false);
    const list = useRegexList((listBridge ?? bridge)!);
    const fileInput = useRef<HTMLInputElement>(null);
    const onError = (error: unknown) => toolbar?.onError(error instanceof Error ? error.message : String(error));
    function dispatch(action: () => unknown) { Promise.resolve().then(action).catch(onError); }
    async function authorize(action: (typeof scopes)[number]['setAllowed'], value: boolean) {
        if (!toolbar || scopePending) return;
        setScopePending(true);
        try { await toolbar[action](value); }
        catch (error) { onError(error); }
        finally { setScopePending(false); }
    }

    return <Stack className="regex_settings" xstyle={sx.panel}>
        <Stack direction="horizontal" xstyle={[sx.toolbar, tab === 'tools' && sx.toolsToolbar]}>
            <Stack direction="horizontal" xstyle={[aiConfigControlStyles.segmentedControl, sx.tabs, tab === 'tools' && sx.toolsTabs]} role="tablist" aria-label={translate('Regex panel sections')}>
                <SlidingHighlight selected='button[aria-selected="true"]' />
                {(['regex', 'tools'] as const).map(value => <Button
                    key={value}
                    size="sm"
                    variant="ghost"
                    role="tab"
                    aria-selected={tab === value}
                    aria-controls={value === 'regex' ? 'regex_tab_content' : 'tool_bindings_tab_content'}
                    label={translate(value === 'regex' ? 'Regex' : 'Tool bindings')}
                    xstyle={[aiConfigControlStyles.segmentedOption, sx.tabOption, tab === value && aiConfigControlStyles.segmentedOptionSelected, tab === 'tools' && sx.toolsTabOption]}
                    onClick={() => setTab(value)}
                />)}
            </Stack>
            <Stack hidden={tab !== 'regex'} xstyle={tab !== 'regex' && sx.hidden}>
                <Stack direction="horizontal" xstyle={sx.actions}>
                    <Button id="regex_bulk_edit" size="sm" variant="ghost" label={translate('Bulk Edit')} aria-pressed={list.bulk} xstyle={[sx.button, list.bulk && sx.pressed]} isDisabled={list.pending} onClick={() => list.setBulk(!list.bulk)} />
                    <Button id="import_regex" size="sm" variant="ghost" label={translate('Import')} xstyle={sx.button} onClick={() => fileInput.current?.click()} />
                    <Button id="open_regex_debugger" size="sm" variant="ghost" label={translate('Debugger', 'ext_regex_debugger')} xstyle={sx.button} onClick={() => dispatch(() => toolbar?.openDebugger())} />
                    <HiddenFileInput id="import_regex_file" accept="*.json" multiple ref={fileInput} onChange={event => { const files = Array.from(event.target.files ?? []); event.target.value = ''; if (files.length) dispatch(() => toolbar?.importFiles(files)); }} />
                </Stack>
            </Stack>
            {toolBindings && <Stack hidden={tab !== 'tools'} xstyle={[sx.toolsActions, tab !== 'tools' && sx.hidden]}><ToolBindingsToolbar bridge={toolBindings} /></Stack>}
        </Stack>
        <Stack id="regex_tab_content" role="tabpanel" aria-label={translate('Regex')} hidden={tab !== 'regex'} xstyle={tab !== 'regex' && sx.hidden}>
            <RegexBulkControls list={list} />
            <RegexPresetControls controller={presets} onError={message => toolbar?.onError(message)} />
            {scopes.map(scope => {
                const name = translate(scope.title);
                const binding = 'binding' in scope ? toolbar?.[scope.binding] : undefined;
                const available = list.snapshot.groups.some(group => group.type === scope.type && group.available);
                const allowed = toolbar?.[scope.allowed] ?? (scope.type === 0);
                return <Stack as="section" id={scope.id} key={scope.type} aria-labelledby={`${scope.id}_title`} xstyle={sx.group}>
                    <Stack direction="horizontal" xstyle={sx.groupHeader}>
                        <Stack direction="horizontal" xstyle={sx.scopeLabel}>
                            <strong id={`${scope.id}_title`} {...stylex.props(sx.scopeName)}>{name}</strong>
                            {binding && <Text aria-label={binding} xstyle={sx.binding}>· {binding}</Text>}
                        </Stack>
                        <Stack direction="horizontal" xstyle={sx.actions}>
                            <Button
                                id={scope.create}
                                size="sm"
                                variant="ghost"
                                label={translate('New script', 'regex_scope_new')}
                                tooltip={translate(scope.newTitle)}
                                aria-label={translate(scope.newTitle)}
                                icon={<AppIcon name="plus" />}
                                xstyle={[sx.button, sx.create]}
                                isDisabled={!available}
                                onClick={() => dispatch(() => toolbar?.openEditor(scope.type))}
                            />
                            <FieldSwitch attrs={{ id: scope.toggle }} ariaLabel={name} checked={allowed} disabled={!toolbar || !available || scopePending || list.pending} onToggle={value => void authorize(scope.setAllowed, value)} />
                        </Stack>
                    </Stack>
                    <Stack id={scope.list} className="regex-script-container" xstyle={[sx.rules, !allowed && sx.inactiveRules]}><RegexRuleGroup list={list} type={scope.type} /></Stack>
                </Stack>;
            })}
        </Stack>
        <Stack id="tool_bindings_tab_content" role="tabpanel" aria-label={translate('Tool bindings')} hidden={tab !== 'tools'} xstyle={tab !== 'tools' && sx.hidden}>
            {toolBindings && <ToolBindingsPanel bridge={toolBindings} />}
        </Stack>
    </Stack>;
}
