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

    return <div className={`regex_settings ${stylex.props(sx.panel).className ?? ''}`}>
        <div {...stylex.props(sx.toolbar, tab === 'tools' && sx.toolsToolbar)}>
            <div className={`wpc-tabs ${stylex.props(aiConfigControlStyles.segmentedControl, sx.tabs, tab === 'tools' && sx.toolsTabs).className ?? ''}`} role="tablist" aria-label={translate('Regex panel sections')}>
                <SlidingHighlight selected='button[aria-selected="true"]' />
                {(['regex', 'tools'] as const).map(value => <button key={value} type="button" role="tab" aria-selected={tab === value} aria-controls={value === 'regex' ? 'regex_tab_content' : 'tool_bindings_tab_content'}
                    className={`wpc-tab${tab === value ? ' wpc-tab-active' : ''} ${stylex.props(aiConfigControlStyles.segmentedOption, tab === value && aiConfigControlStyles.segmentedOptionSelected, tab === 'tools' && sx.toolsTabOption).className ?? ''}`}
                    onClick={() => setTab(value)}>{translate(value === 'regex' ? 'Regex' : 'Tool bindings')}</button>)}
            </div>
            <div hidden={tab !== 'regex'}>
                <div {...stylex.props(sx.actions)}>
                    <button type="button" id="regex_bulk_edit" aria-pressed={list.bulk} {...stylex.props(sx.button, list.bulk && sx.pressed)} disabled={list.pending} onClick={() => list.setBulk(!list.bulk)}>{translate('Bulk Edit')}</button>
                    <button type="button" id="import_regex" {...stylex.props(sx.button)} onClick={() => fileInput.current?.click()}>{translate('Import')}</button>
                    <button type="button" id="open_regex_debugger" {...stylex.props(sx.button)} onClick={() => dispatch(() => toolbar?.openDebugger())}>{translate('Debugger', 'ext_regex_debugger')}</button>
                    <input type="file" id="import_regex_file" hidden accept="*.json" multiple ref={fileInput} onChange={event => { const files = Array.from(event.target.files ?? []); event.target.value = ''; if (files.length) dispatch(() => toolbar?.importFiles(files)); }} />
                </div>
            </div>
            {toolBindings && <div hidden={tab !== 'tools'} {...stylex.props(sx.toolsActions)}><ToolBindingsToolbar bridge={toolBindings} /></div>}
        </div>
        <div id="regex_tab_content" role="tabpanel" aria-label={translate('Regex')} hidden={tab !== 'regex'}>
            <RegexBulkControls list={list} />
            <RegexPresetControls controller={presets} onError={message => toolbar?.onError(message)} />
            {scopes.map(scope => {
                const name = translate(scope.title);
                const binding = 'binding' in scope ? toolbar?.[scope.binding] : undefined;
                const available = list.snapshot.groups.some(group => group.type === scope.type && group.available);
                const allowed = toolbar?.[scope.allowed] ?? (scope.type === 0);
                return <section id={scope.id} key={scope.type} aria-labelledby={`${scope.id}_title`} {...stylex.props(sx.group)}>
                    <div {...stylex.props(sx.groupHeader)}>
                        <div {...stylex.props(sx.scopeLabel)}>
                            <strong id={`${scope.id}_title`} {...stylex.props(sx.scopeName)}>{name}</strong>
                            {binding && <span title={binding} {...stylex.props(sx.binding)}>· {binding}</span>}
                        </div>
                        <div {...stylex.props(sx.actions)}>
                            <button type="button" id={scope.create} title={translate(scope.newTitle)} aria-label={translate(scope.newTitle)} {...stylex.props(sx.button, sx.create)} disabled={!available} onClick={() => dispatch(() => toolbar?.openEditor(scope.type))}>
                                <i className="fa-solid fa-plus" aria-hidden="true" />{translate('New script', 'regex_scope_new')}
                            </button>
                            <FieldSwitch attrs={{ id: scope.toggle }} ariaLabel={name} checked={allowed} disabled={!toolbar || !available || scopePending || list.pending} onToggle={value => void authorize(scope.setAllowed, value)} />
                        </div>
                    </div>
                    <div id={scope.list} className={`regex-script-container ${stylex.props(sx.rules, !allowed && sx.inactiveRules).className ?? ''}`}><RegexRuleGroup list={list} type={scope.type} /></div>
                </section>;
            })}
        </div>
        <div id="tool_bindings_tab_content" role="tabpanel" aria-label={translate('Tool bindings')} hidden={tab !== 'tools'}>
            {toolBindings && <ToolBindingsPanel bridge={toolBindings} />}
        </div>
    </div>;
}
