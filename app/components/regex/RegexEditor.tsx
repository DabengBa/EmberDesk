import { Button, CheckboxInput, Collapsible, Divider, Heading, Link, NumberInput, Selector, Stack, Text, TextArea, TextInput } from '@astryxdesign/core';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { useImperativeHandle, useRef, useState, type Ref } from 'react';
import type { RegexEditorHandle, RegexScript } from './regex-types';
import * as stylex from '@stylexjs/stylex';
import { regexEditorStyles } from './regex-editor.styles';
import { AppIcon } from '@/components/icons/AppIcon';

const styles = regexEditorStyles;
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
function RegexEditorOptions({
    draft,
    errors,
    rewrite,
    setRewrite,
    change,
}: {
    draft: RegexScript;
    errors: { placement: string; timing: string };
    rewrite: boolean;
    setRewrite: (value: boolean) => void;
    change: (patch: Partial<RegexScript>) => void;
}) {
    return (
        <Stack className="regex-editor-options" xstyle={styles.options}>
            <fieldset className={`regex-editor-option-group ${stylex.props(styles.optionGroup).className}`} aria-labelledby="regex_source_heading" aria-describedby="regex_placement_error">
                <Heading level={4} id="regex_source_heading">{translate('Content source')}</Heading>
                <small id="regex_placement_error" className={`regex-validation-error ${stylex.props(styles.validationError).className}`} role="alert" hidden={!errors.placement}>{errors.placement}</small>
                {([
                    [1, 'User message'],
                    [2, 'AI reply'],
                    [5, 'World Info'],
                    [6, 'Reasoning content'],
                ] as const).map(([placementCode, labelText]) => (
                    <Stack key={placementCode}>
                        <CheckboxInput
                            size="sm"
                            htmlName="replace_position"
                            label={translate(labelText)}
                            value={draft.placement.includes(placementCode)}
                            aria-invalid={!!errors.placement}
                            onChange={checked => change({ placement: checked ? [...draft.placement, placementCode] : draft.placement.filter(value => value !== placementCode) })}
                        />
                    </Stack>
                ))}
                <Stack className="regex-editor-depth">
                    <Stack>
                        <small data-i18n="[title]ext_regex_min_depth_desc" title="When applied to prompts or display, only affect messages that are at least N levels deep. 0 = last message, 1 = penultimate message, etc. System prompt and utility prompts are not affected. When blank / 'Unlimited' or -1, also affect message to continue on Continue.">
                            <Text>{translate('Min Depth')}</Text>
                            <Text as="span" type="inherit"><AppIcon name="circle-question" /></Text>
                        </small>
                        <NumberInput size="sm" htmlName="min_depth" label="Min Depth" isLabelHidden min={-1} max={9999} placeholder={translate('Unlimited')} value={draft.minDepth ?? null} onChange={value => change({ minDepth: value })} />
                    </Stack>
                    <Stack>
                        <small data-i18n="[title]ext_regex_max_depth_desc" title="When applied to prompts or display, only affect messages no more than N levels deep. 0 = last message, 1 = penultimate message, etc. System prompt and utility prompts are not affected. Max must be greater than Min for regex to apply.">
                            <Text>{translate('Max Depth')}</Text>
                            <Text as="span" type="inherit"><AppIcon name="circle-question" /></Text>
                        </small>
                        <NumberInput size="sm" htmlName="max_depth" label="Max Depth" isLabelHidden min={0} max={9999} placeholder={translate('Unlimited')} value={draft.maxDepth ?? null} onChange={value => change({ maxDepth: value })} />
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
                <Stack className="checkbox" data-i18n="[title]ext_regex_substitute_regex_desc" {...{ title: "Substitute {{macros}} in Find Regex before running it" }}>
                    <Text>
                        <small>{translate('Macros in Find Regex')}</small>
                        <AppIcon name="circle-question" />
                    </Text>
                    <Selector
                        size="sm"
                        htmlName="substitute_regex"
                        label={translate('Macros in Find Regex')}
                        isLabelHidden
                        value={String(draft.substituteRegex)}
                        options={[
                            { value: '0', label: translate("Don't substitute") },
                            { value: '1', label: translate('Substitute (raw)') },
                            { value: '2', label: translate('Substitute (escaped)') },
                        ]}
                        onChange={value => change({ substituteRegex: Number(value) })}
                    />
                </Stack>
            </fieldset>
        </Stack>
    );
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
            <Link href="extensions/regex/" target="_blank" rel="noopener noreferrer" aria-label="Regex documentation">
                <Text>?</Text>
            </Link>
            <Button id="regex_test_mode_toggle" variant="ghost" label={translate('Test Mode')} onClick={() => setTestMode(value => !value)} icon={<AppIcon name="bug" />} />
        </Heading>

        <Stack id="regex_info_block_wrapper">
            <Stack id="regex_info_block" className="info-block">{infoFor(draft)}</Stack>
            <Link id="regex_info_block_flags_hint" href="extensions/regex/#flags" target="_blank" rel="noopener noreferrer" aria-label="Regex flags documentation">
                <Text as="span" type="inherit" data-i18n="[title]ext_regex_flags_help" {...{ title: 'Click here to learn more about regex flags.' }}><AppIcon name="circle-info" /></Text>
            </Link>
        </Stack>

        <Stack id="regex_test_mode" direction="horizontal" hidden={!testMode}>
            <Stack>
                <label htmlFor="regex_test_input">
                    <small >{translate('Input')}</small>
                </label>
                <TextArea id="regex_test_input" size="sm" label={translate('Input')} isLabelHidden rows={4} placeholder={translate('Type here...')} value={testInput} onChange={setTestInput} />
            </Stack>
            <Stack>
                <label htmlFor="regex_test_output">
                    <small >{translate('Output')}</small>
                </label>
                <TextArea id="regex_test_output" size="sm" label={translate('Output')} isLabelHidden rows={4} placeholder={translate('Empty')} value={testMode ? onRun(draft, testInput) : ''} isReadOnly />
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
                    <TextArea id="regex_trim_strings" size="sm" label="Trim Out" isLabelHidden placeholder={translate('Globally trims any unwanted parts from a regex match before replacement. Separate each element by an enter.')} rows={3} value={trimText} onChange={value => { setTrimText(value); change({ trimStrings: value.split('\n').filter(Boolean) }); }} />
                </Stack>
            </Stack>
        </Stack>

        <RegexEditorOptions
            draft={draft}
            errors={errors}
            rewrite={rewrite}
            setRewrite={setRewrite}
            change={change}
        />
    </Stack>
</Stack>
    );
}
