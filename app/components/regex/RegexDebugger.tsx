import { Button, Code, Heading, IconButton, Stack, Text, TextArea } from '@astryxdesign/core';
import { useImperativeHandle, useState, type Ref } from 'react';
import * as stylex from '@stylexjs/stylex';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import type { RegexScriptType } from './regex-list-types';
import type { RegexDebugGroup, RegexDebugResult, RegexDebuggerHandle } from './regex-types';
import { regexDebuggerStyles } from './regex-debugger.styles';

type Props = {
    getGroups?: () => RegexDebugGroup[];
    reorder?: (key: string, ids: string[], snapshot?: { target: unknown }) => Promise<'saved'>;
    runForDebug?: (groups: RegexDebugGroup[], input: string, options: { displayMode: 'replace' | 'highlight'; renderMode: 'text' | 'message' }) => RegexDebugResult;
    openEditor?: (type: RegexScriptType, id?: string) => void;
    commands?: { openStepsPopup(html: string): void; openFinalPopup(result: { text: string; html?: string }): void };
    ref?: Ref<RegexDebuggerHandle>;
};
const noGroups = () => [];
export function RegexDebugger({ getGroups = noGroups, reorder, runForDebug, openEditor, commands, ref }: Props) {
    useTranslated('');
    const [groups, setGroups] = useState<RegexDebugGroup[]>(() => getGroups());
    const [input, setInput] = useState('');
    const [result, setResult] = useState<RegexDebugResult | null>(null);
    const [displayMode, setDisplayMode] = useState<'replace' | 'highlight'>('replace');
    const [renderMode, setRenderMode] = useState<'text' | 'message'>('text');
    const [pending, setPending] = useState(false);
    const [status, setStatus] = useState('');
    useImperativeHandle(ref, () => ({ refresh: () => { setGroups(getGroups()); setResult(null); setStatus(''); } }), [getGroups]);
    function move(groupIndex: number, index: number, direction: number) {
        setGroups(current => current.map((group, i) => {
            if (i !== groupIndex) return group;
            const rules = [...group.rules]; const target = index + direction;
            if (target < 0 || target >= rules.length) return group;
            [rules[index], rules[target]] = [rules[target], rules[index]];
            return { ...group, rules };
        }));
    }
    async function save() {
        if (!reorder || pending) return;
        setPending(true); setStatus('');
        try { for (const group of groups) await reorder(group.key, group.rules.map(rule => rule.id), group.snapshot); setStatus(translate('Order saved')); }
        catch (error) { setStatus(`${translate('Order not saved')}: ${error instanceof Error ? error.message : String(error)}`); }
        finally { setPending(false); }
    }
    function run() {
        try { if (runForDebug) setResult(runForDebug(groups.map(group => ({ ...group, rules: group.rules.filter(rule => rule.enabled !== false) })), input, { displayMode, renderMode })); }
        catch (error) { setStatus(error instanceof Error ? error.message : String(error)); }
    }
    const hasRules = groups.some(group => group.rules.length > 0);
    const stepsHtml = result?.steps.map(step => `<div class="step-result"${step.id ? ` id="step-result-${escapeHtml(step.id)}"` : ''}><div class="step-header"><strong>${escapeHtml(step.label)}</strong></div><pre class="step-output">${step.html}</pre></div>`).join('') ?? '';
    const sx = stylex.props(
        regexDebuggerStyles.shell,
        regexDebuggerStyles.headings,
        regexDebuggerStyles.noRules,
        regexDebuggerStyles.resultHint,
        regexDebuggerStyles.rules,
        regexDebuggerStyles.listHeader,
        regexDebuggerStyles.testHeader,
        regexDebuggerStyles.overlayActions,
        regexDebuggerStyles.input,
        regexDebuggerStyles.steps,
        regexDebuggerStyles.final,
        regexDebuggerStyles.stepHeader,
        regexDebuggerStyles.stepOutput,
        regexDebuggerStyles.stepMetrics,
        regexDebuggerStyles.summary,
        regexDebuggerStyles.highlights,
        regexDebuggerStyles.renderMode,
    ).className ?? '';
    return <Stack id="regex_debugger_popup" className={`regex-debugger-container ${sx}`}>
        <Stack className="regex-debugger-rules-list">
            <Heading level={3}><i className="fa-solid fa-list-ol" /> {translate('Active Rules')}</Heading>
            <Button id="regex_debugger_save_order" label={translate('Save Order')} isDisabled={pending || !hasRules} onClick={() => void save()} />
            <output>{status}</output>
            <Stack id="regex_debugger_empty" className="regex-debugger-no-rules" aria-live="polite" hidden={hasRules}><Text>{translate('Create a regex rule before testing transformations.')}</Text><Button id="regex_debugger_create_rule" label={translate('New global regex script')} onClick={() => openEditor?.(0)} /></Stack>
            <Stack id="regex_debugger_rules">{groups.map((group, groupIndex) => <section key={group.key}><Heading level={4}>{group.label}</Heading><Stack as="ul" id={`regex_debugger_rules_${group.key === 'global' || group.key === 'preset' || group.key === 'scoped' ? group.key : group.type !== undefined ? ({ 0: 'global', 2: 'preset', 1: 'scoped' } as const)[group.type] : groupIndex === 0 ? 'global' : groupIndex === 1 ? 'preset' : 'scoped'}`} className="sortable-list">{group.rules.map((rule, index) => <Stack as="li" key={rule.id} className="regex-debugger-rule" data-id={rule.id}><label className="checkbox"><Text className="sr-only">{translate('Rule enabled')}: {rule.name}</Text><input type="checkbox" className="rule-enabled" checked={rule.enabled !== false} onChange={event => { const enabled = event.target.checked; setGroups(current => current.map((item, i) => i === groupIndex ? { ...item, rules: item.rules.map((r, j) => j === index ? { ...r, enabled } : r) } : item)); }} /></label><Stack className="rule-details"><Text className="rule-name">{rule.name}</Text><Code className="rule-regex">{rule.pattern}</Code><small className="rule-scope">{group.label}</small></Stack><IconButton variant="ghost" label={translate(`Edit ${rule.name}`)} className="edit_rule" icon={<i className="fa-solid fa-pencil" />} onClick={() => openEditor?.(group.type ?? (groupIndex === 0 ? 0 : groupIndex === 1 ? 2 : 1), rule.id)} /><IconButton variant="ghost" label={translate(`Move ${rule.name} up`)} icon={<i className="fa-solid fa-arrow-up" />} isDisabled={index === 0 || pending} onClick={() => move(groupIndex, index, -1)} /><IconButton variant="ghost" label={translate(`Move ${rule.name} down`)} icon={<i className="fa-solid fa-arrow-down" />} isDisabled={index === group.rules.length - 1 || pending} onClick={() => move(groupIndex, index, 1)} /></Stack>)}</Stack></section>)}</Stack>
        </Stack>
        <Stack className="regex-debugger-tester"><Heading level={3}><i className="fa-solid fa-vial" /> {translate('Testing Area')}</Heading><Stack className="regex-debugger-io">
            <label htmlFor="regex_debugger_raw_input">{translate('Raw Input')}</label><TextArea id="regex_debugger_raw_input" size="sm" label={translate('Raw Input')} isLabelHidden rows={4} value={input} onChange={setInput} />
            <Stack id="regex_debugger_run_test_header" direction="horizontal"><Button id="regex_debugger_run_test" label={translate('Run Test')} isDisabled={!hasRules} onClick={run} /><Stack className="radio_group"><label><input type="radio" name="display_mode" value="replace" checked={displayMode === 'replace'} onChange={() => setDisplayMode('replace')} />{translate('Replace')}</label><label><input type="radio" name="display_mode" value="highlight" checked={displayMode === 'highlight'} onChange={() => setDisplayMode('highlight')} />{translate('Highlight')}</label></Stack><select id="regex_debugger_render_mode" aria-label={translate('Render mode')} value={renderMode} onChange={event => setRenderMode(event.target.value as 'text' | 'message')}><option value="text">{translate('Render as Text')}</option><option value="message">{translate('Render as Message')}</option></select></Stack>
            <output id="regex_debugger_result_hint" hidden={!!result}>{translate('Run a test to see each transformation and the final output.')}</output>
            <Stack className="regex-debugger-results" hidden={!result}><Stack className="results-header"><Heading level={4}>{translate('Step-by-step Transformation')}</Heading><IconButton id="regex_debugger_expand_steps" variant="ghost" label={translate('Expand transformation steps')} icon={<i className="fa-solid fa-expand" />} onClick={() => commands?.openStepsPopup(`<div class="regex-debugger-container ${sx}">${stepsHtml}</div>`)} /></Stack><div id="regex_debugger_steps_output" className="results-box" dangerouslySetInnerHTML={{ __html: stepsHtml }} /><Stack className="results-header"><Heading level={4}>{translate('Final Output')}</Heading><IconButton id="regex_debugger_expand_final" variant="ghost" label={translate('Expand final output')} icon={<i className="fa-solid fa-expand" />} onClick={() => commands?.openFinalPopup({ text: result?.final ?? '', html: result?.finalHtml === undefined ? undefined : `<div class="regex-debugger-container ${sx}">${result.finalHtml}</div>` })} /></Stack>{result?.finalHtml !== undefined ? <div id="regex_debugger_final_output" className="results-box final-output" dangerouslySetInnerHTML={{ __html: result.finalHtml }} /> : <Stack id="regex_debugger_final_output" className="results-box final-output">{result?.final}</Stack>}</Stack>
        </Stack></Stack>
        <template id="regex_debugger_rule_template" /><template id="regex_debugger_step_template" />
    </Stack>;
}

function escapeHtml(value: string) { return value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char); }
