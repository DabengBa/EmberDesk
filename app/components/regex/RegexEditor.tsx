import { CheckboxInput, Collapsible, Divider, Heading, Link, Stack, Text, TextArea, TextInput } from '@astryxdesign/core';
import { ContractButton } from '../contract/ContractButton';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { useImperativeHandle, useRef, useState, type Ref } from 'react';
import type { RegexEditorHandle, RegexScript } from './regex-types';
import * as stylex from '@stylexjs/stylex';
import { regexEditorStyles } from './regex-editor.styles';

const styles = stylex.create({
    validationError: { color: 'var(--clay-warning)', textAlign: 'start', marginTop: 5 },
    options: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))', gap: 20, textAlign: 'start' },
    optionGroup: { display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 6, minWidth: 0, margin: 0, padding: 0, borderWidth: 0, borderStyle: 'none' },
});
const editorClass = stylex.props(
    regexEditorStyles.layout,
    regexEditorStyles.fields,
    regexEditorStyles.info,
    regexEditorStyles.testMode,
    regexEditorStyles.headings,
    regexEditorStyles.validation,
).className ?? '';

const emptyScript: RegexScript = { id: '', scriptName: '', findRegex: '', replaceString: '', trimStrings: [], disabled: false, markdownOnly: true, promptOnly: false, runOnEdit: true, substituteRegex: 0, minDepth: null, maxDepth: null, placement: [] };
type Props = { initial?: RegexScript | null; onRun?: (script: RegexScript, input: string) => string; infoFor?: (script: RegexScript) => string; onValidityChange?: (valid: boolean) => void; ref?: Ref<RegexEditorHandle> };
function isPatternValid(pattern: string, substitute: number) {
    if (!pattern.trim()) return false;
    if (substitute !== 0 && pattern.includes('{{')) return true;
    try {
        const match = pattern.match(/(\/?)(.+)\1([a-z]*)/i);
        if (!match) return false;
        if (match[3] && !/^(?!.*?(.).*?\1)[gmixXsuUAJ]+$/.test(match[3])) new RegExp(pattern);
        else new RegExp(match[2], match[3]);
        return true;
    } catch { return false; }
}
export function RegexEditor({ initial, onRun = (_script, input) => input, infoFor = () => '', onValidityChange, ref }: Props) {
    useTranslated('');
    const root = useRef<HTMLDivElement>(null);
    const [draft, setDraft] = useState<RegexScript>(() => {
        // Existing rules keep legacy semantics: missing flags mean false.
        // Only new rules default markdownOnly/runOnEdit to true.
        const base = initial ? { ...emptyScript, markdownOnly: false, runOnEdit: false, placement: [1] } : emptyScript;
        return { ...base, ...initial, placement: initial?.placement ?? base.placement, trimStrings: initial?.trimStrings ?? [] };
    });
    // Both persisted flags off means rewrite. A separate UI choice prevents an
    // unfinished draft with no timing selected from being saved in that mode.
    const [rewrite, setRewrite] = useState(() => !draft.markdownOnly && !draft.promptOnly);
    const [trimText, setTrimText] = useState(() => (initial?.trimStrings ?? []).join('\n'));
    const [testMode, setTestMode] = useState(false);
    const [testInput, setTestInput] = useState('');
    const [submittedErrors, setErrors] = useState({ name: '', find: '', placement: '', timing: '' });
    const hasTiming = draft.markdownOnly || draft.promptOnly || rewrite;
    const errors = {
        ...submittedErrors,
        placement: draft.placement.length ? '' : submittedErrors.placement,
        timing: hasTiming ? '' : submittedErrors.timing,
    };
    const change = (patch: Partial<RegexScript>) => setDraft(current => ({ ...current, ...patch }));
    useImperativeHandle(ref, () => ({
        getDraft: () => ({ ...draft, scriptName: draft.scriptName.trim() }),
        validate: () => {
            const next = {
                name: draft.scriptName.trim() ? '' : translate('Enter a script name.'),
                find: isPatternValid(draft.findRegex, draft.substituteRegex) ? '' : translate('Enter a valid regular expression.'),
                placement: draft.placement.length ? '' : translate('Select at least one content source.'),
                timing: hasTiming ? '' : translate('Choose when to apply this rule.'),
            };
            setErrors(next);
            const first = next.name ? '#regex_script_name' : next.find ? '#find_regex' : next.placement ? 'input[name="replace_position"]' : next.timing ? 'input[name="only_format_display"]' : '';
            if (first) root.current?.querySelector<HTMLInputElement>(first)?.focus();
            onValidityChange?.(!first);
            return !first;
        },
    }), [draft, hasTiming, onValidityChange]);
    return (
<Stack id="regex_editor_template" ref={root}>
    <Stack className={`regex_editor ${editorClass}`}>
        <Heading level={3} className="regex-editor-header">
            <strong >{translate('Regex Editor')}</strong>
            <Link href="extensions/regex/" className="notes-link" target="_blank" rel="noopener noreferrer" aria-label="Regex documentation">
                <Text className="note-link-span">?</Text>
            </Link>
            <ContractButton id="regex_test_mode_toggle" variant="ghost" label="Test Mode" onClick={() => setTestMode(value => !value)} icon={<i className="fa-solid fa-bug fa-sm" aria-hidden="true" />} />
        </Heading>

        <Stack id="regex_info_block_wrapper">
            <Stack id="regex_info_block" className="info-block">{infoFor(draft)}</Stack>
            <Link id="regex_info_block_flags_hint" href="extensions/regex/#flags" target="_blank" rel="noopener noreferrer" aria-label="Regex flags documentation">
                <i className="fa-solid fa-circle-info" data-i18n="[title]ext_regex_flags_help" title="Click here to learn more about regex flags." />
            </Link>
        </Stack>

        <Stack id="regex_test_mode" direction="horizontal" hidden={!testMode}>
            <Stack>
                <label htmlFor="regex_test_input">
                    <small >{translate('Input')}</small>
                </label>
                <TextArea id="regex_test_input" size="sm" label={translate('Input')} isLabelHidden rows={4} placeholder="Type here..." value={testInput} onChange={setTestInput} />
            </Stack>
            <Stack>
                <label htmlFor="regex_test_output">
                    <small >{translate('Output')}</small>
                </label>
                <TextArea id="regex_test_output" size="sm" label={translate('Output')} isLabelHidden rows={4} placeholder="Empty" value={testMode ? onRun(draft, testInput) : ''} isReadOnly />
            </Stack>
            <Divider />
        </Stack>

        <Stack className="regex-editor-fields">
            <Stack>
                <label htmlFor="regex_script_name">
                    <small >{translate('Script Name')}</small>
                </label>
                <Stack>
                    <TextInput id="regex_script_name" size="sm" label="Script Name" isLabelHidden isRequired aria-describedby="regex_name_error" aria-invalid={!!errors.name} value={draft.scriptName} onChange={value => change({ scriptName: value })} />
                    <small id="regex_name_error" className={`regex-validation-error ${stylex.props(styles.validationError).className}`} role="alert" hidden={!errors.name}>{errors.name}</small>
                </Stack>
            </Stack>
            <Stack>
                <label htmlFor="find_regex">
                    <small >{translate('Find Regex')}</small>
                </label>
                <Stack>
                    <TextInput id="find_regex" size="sm" label="Find Regex" isLabelHidden isRequired aria-describedby="regex_find_error" aria-invalid={!!errors.find} value={draft.findRegex} onChange={value => change({ findRegex: value })} />
                    <small id="regex_find_error" className={`regex-validation-error ${stylex.props(styles.validationError).className}`} role="alert" hidden={!errors.find}>{errors.find}</small>
                </Stack>
            </Stack>
            <Stack>
                <label htmlFor="regex_replace_string">
                    <small >{translate('Replace With')}</small>
                </label>
                <Stack>
                    <TextArea id="regex_replace_string" size="sm" label="Replace With" isLabelHidden placeholder={translate('Leave blank to delete matched text')} rows={3} value={draft.replaceString} onChange={value => change({ replaceString: value })} />
                </Stack>
                <Collapsible defaultIsOpen={false} trigger={<small>{translate('Replacement syntax')}</small>}>
                    <small>{translate('Use {{match}} for the entire match, $1, $2, etc. for numbered capture groups, or $<name> for named capture groups.')}</small>
                </Collapsible>
            </Stack>
            <Stack>
                <label htmlFor="regex_trim_strings">
                    <small >{translate('Trim Out')}</small>
                </label>
                <Stack>
                    <TextArea id="regex_trim_strings" size="sm" label="Trim Out" isLabelHidden placeholder="Globally trims any unwanted parts from a regex match before replacement. Separate each element by an enter." rows={3} value={trimText} onChange={value => { setTrimText(value); change({ trimStrings: value.split('\n').filter(Boolean) }); }} />
                </Stack>
            </Stack>
        </Stack>

        <Stack className="regex-editor-options" xstyle={styles.options}>
            <fieldset className={`regex-editor-option-group ${stylex.props(styles.optionGroup).className}`} aria-labelledby="regex_source_heading" aria-describedby="regex_placement_error">
                <Heading level={4} id="regex_source_heading">{translate('Content source')}</Heading>
                <small id="regex_placement_error" className={`regex-validation-error ${stylex.props(styles.validationError).className}`} role="alert" hidden={!errors.placement}>{errors.placement}</small>
                <Stack>
                    <label className="checkbox" data-i18n="[title]ext_regex_user_input_desc" title="Messages sent by the user.">
                        <input type="checkbox" name="replace_position" value="1" checked={draft.placement.includes(1)} aria-invalid={!!errors.placement} onChange={event => change({ placement: event.target.checked ? [...draft.placement, 1] : draft.placement.filter(value => value !== 1) })} />
                        <Text>{translate('User message')}</Text>
                    </label>
                </Stack>
                <Stack>
                    <label className="checkbox" data-i18n="[title]ext_regex_ai_input_desc" title="Messages received from the Generation API.">
                        <input type="checkbox" name="replace_position" value="2" checked={draft.placement.includes(2)} aria-invalid={!!errors.placement} onChange={event => change({ placement: event.target.checked ? [...draft.placement, 2] : draft.placement.filter(value => value !== 2) })} />
                        <Text>{translate('AI reply')}</Text>
                    </label>
                </Stack>

                <Stack>
                    <label className="checkbox" title={translate('World Info entries are processed before sending to the model.')}>
                        <input type="checkbox" name="replace_position" value="5" checked={draft.placement.includes(5)} aria-invalid={!!errors.placement} onChange={event => change({ placement: event.target.checked ? [...draft.placement, 5] : draft.placement.filter(value => value !== 5) })} />
                        <Text>{translate('World Info')}</Text>
                    </label>
                </Stack>
                <Stack>
                    <label className="checkbox">
                        <input type="checkbox" name="replace_position" value="6" checked={draft.placement.includes(6)} aria-invalid={!!errors.placement} onChange={event => change({ placement: event.target.checked ? [...draft.placement, 6] : draft.placement.filter(value => value !== 6) })} />
                        <Text>{translate('Reasoning content')}</Text>
                    </label>
                </Stack>
                <Stack className="regex-editor-depth">
                    <Stack>
                        <small data-i18n="[title]ext_regex_min_depth_desc" title="When applied to prompts or display, only affect messages that are at least N levels deep. 0 = last message, 1 = penultimate message, etc. System prompt and utility prompts are not affected. When blank / 'Unlimited' or -1, also affect message to continue on Continue.">
                            <Text>{translate('Min Depth')}</Text>
                            <span className="fa-solid fa-circle-question note-link-span"></span>
                        </small>
                        <input name="min_depth" type="number" min="-1" max="9999" aria-label="Min Depth" data-i18n="[aria-label]Min Depth;[placeholder]ext_regex_min_depth_placeholder" placeholder="Unlimited" value={draft.minDepth ?? ''} onChange={event => change({ minDepth: event.target.value === '' ? null : Number(event.target.value) })} />
                    </Stack>
                    <Stack>
                        <small data-i18n="[title]ext_regex_max_depth_desc" title="When applied to prompts or display, only affect messages no more than N levels deep. 0 = last message, 1 = penultimate message, etc. System prompt and utility prompts are not affected. Max must be greater than Min for regex to apply.">
                            <Text>{translate('Max Depth')}</Text>
                            <span className="fa-solid fa-circle-question note-link-span"></span>
                        </small>
                        <input name="max_depth" type="number" min="0" max="9999" aria-label="Max Depth" data-i18n="[aria-label]Max Depth;[placeholder]ext_regex_min_depth_placeholder" placeholder="Unlimited" value={draft.maxDepth ?? ''} onChange={event => change({ maxDepth: event.target.value === '' ? null : Number(event.target.value) })} />
                    </Stack>
                </Stack>
            </fieldset>
            <fieldset className={`regex-editor-option-group ${stylex.props(styles.optionGroup).className}`} aria-labelledby="regex_timing_heading" aria-describedby="regex_timing_error">
                <Heading level={4} id="regex_timing_heading">{translate('When to apply')}</Heading>
                <small id="regex_timing_error" className={`regex-validation-error ${stylex.props(styles.validationError).className}`} role="alert" hidden={!errors.timing}>{errors.timing}</small>
                <CheckboxInput
                    size="sm"
                    htmlName="only_format_display"
                    label={translate('When displaying chat')}
                    value={draft.markdownOnly}
                    aria-invalid={!!errors.timing}
                    onChange={checked => {
                        if (checked) setRewrite(false);
                        change({ markdownOnly: checked });
                    }}
                />
                <CheckboxInput
                    size="sm"
                    htmlName="only_format_prompt"
                    label={translate('Before sending to the model')}
                    value={draft.promptOnly}
                    aria-invalid={!!errors.timing}
                    onChange={checked => {
                        if (checked) setRewrite(false);
                        change({ promptOnly: checked });
                    }}
                />
                <CheckboxInput
                    size="sm"
                    htmlName="rewrite_original"
                    label={translate('Rewrite original chat text')}
                    value={rewrite}
                    aria-invalid={!!errors.timing}
                    onChange={checked => {
                        setRewrite(checked);
                        if (checked) change({ markdownOnly: false, promptOnly: false });
                    }}
                />
            </fieldset>
            <fieldset className={`regex-editor-option-group ${stylex.props(styles.optionGroup).className}`}>
                <Heading level={4}>{translate('Other Options')}</Heading>
                <CheckboxInput
                    size="sm"
                    htmlName="disabled"
                    label={translate('Disabled')}
                    value={draft.disabled}
                    onChange={checked => change({ disabled: checked })}
                />
                <CheckboxInput
                    size="sm"
                    htmlName="run_on_edit"
                    label={translate('Run On Edit')}
                    value={draft.runOnEdit}
                    onChange={checked => change({ runOnEdit: checked })}
                />
                <label className="checkbox" data-i18n="[title]ext_regex_substitute_regex_desc" title={"Substitute {{macros}} in Find Regex before running it"} aria-label="Macros in Find Regex">
                    <Text>
                        <small >{translate('Macros in Find Regex')}</small>
                        <span className="fa-solid fa-circle-question note-link-span"></span>
                    </Text>
                    <select name="substitute_regex" value={draft.substituteRegex} onChange={event => change({ substituteRegex: Number(event.target.value) })}>
                        <option value="0" >{translate("Don't substitute")}</option>
                        <option value="1" >{translate('Substitute (raw)')}</option>
                        <option value="2" >{translate('Substitute (escaped)')}</option>
                    </select>
                </label>

            </fieldset>
        </Stack>
    </Stack>
</Stack>
    );
}
