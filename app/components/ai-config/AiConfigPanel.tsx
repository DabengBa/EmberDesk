import { CheckboxInput, IconButton, NumberInput, RadioList, RadioListItem, Stack, Text } from '@astryxdesign/core';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ChangeEvent, ComponentProps, ReactNode } from 'react';
import type { PresetService } from '../../lib/preset-service';
import { SlidingHighlight } from '../controls/SlidingHighlight';
import { PresetActionsMenu } from './PresetActionsMenu';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { disposeLocalDialogScope } from '../local-dialogs/LocalDialog';
import { numericWheelValue } from '../../lib/workspace-drawer-service';
import * as stylex from '@stylexjs/stylex';
import { mobileShellStyles, panelHeaderStyles } from '@/styles/workspace-panels.styles';
import { aiConfigControlStyles } from './ai-config-controls.styles';
import { presetActionStyles } from './preset-actions.styles';
import { toSafeString } from '../../lib/utils/string.ts';
import { AppIcon } from '@/components/icons/AppIcon';

let lastNumericWheel = 0;

function NumericInput({ current, scale = 1, commit, unit, ...props }: Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'type'> & { current: number; scale?: number; commit: (value: number) => boolean; unit?: string }) {
    const input = useRef<HTMLInputElement>(null);
    const [error, setError] = useState(false);
    const lastCommitted = useRef(current);
    const [draftValue, setDraftValue] = useState<number>(current / scale);
    useEffect(() => {
        if (current !== lastCommitted.current) {
            setDraftValue(current / scale);
            if (input.current) input.current.value = String(current / scale);
            setError(false);
        }
        lastCommitted.current = current;
    }, [current, scale]);
    const apply = (element: HTMLInputElement) => {
        if (!element.validity.valid || element.value === '') return false;
        const next = Math.round(element.valueAsNumber * scale * 100) / 100;
        if (Number.isFinite(next) && commit(next)) { lastCommitted.current = next; return true; }
        return false;
    };
    useEffect(() => {
        const element = input.current;
        if (!element) return;
        const onWheel = (event: WheelEvent) => {
            if (document.activeElement !== element) return;
            if (event.target !== element) return;
            event.stopPropagation();
            event.preventDefault();
            const now = Date.now();
            if (lastNumericWheel && now - lastNumericWheel < 25) return;
            lastNumericWheel = now;
            const next = numericWheelValue(parseFloat(element.value), parseFloat(element.step), parseFloat(element.min), parseFloat(element.max), event.deltaY);
            if (next === null) return;
            element.value = String(next);

            if (apply(element)) setError(false);
            element.dispatchEvent(new Event('input', { bubbles: true }));
        };
        document.addEventListener('wheel', onWheel, { passive: false });
        return () => document.removeEventListener('wheel', onWheel);
    });
    const unitInputClass = unit ? stylex.props(aiConfigControlStyles.unitInput).className : undefined;
    const errorId = `${props.id}-error`;
    const control = <NumberInput id={props.id} label={props.id ?? 'Number'} isLabelHidden controlClassName={unit ? `${props.className ?? ''} ${unitInputClass ?? ''}` : props.className} ref={input} data-workspace-numeric="react" data-unit={unit} min={props.min !== undefined ? Number(props.min) : undefined} max={props.max !== undefined ? Number(props.max) : undefined} step={props.step !== undefined ? Number(props.step) : undefined} isRequired value={draftValue} aria-invalid={error || undefined} aria-describedby={error ? errorId : undefined} onChange={next => {
        setDraftValue(next);
        if (input.current && apply(input.current)) setError(false);
    }} onBlur={event => {
        event.stopPropagation();
        setError(!apply(event.currentTarget));
    }} />;
    return <>{unit ? <Stack className={`input-with-unit ${stylex.props(aiConfigControlStyles.unitWrapper).className ?? ''}`} data-unit={unit}>{control}</Stack> : control}{error && <Text as="span" id={errorId} role="alert">{translate('Enter a valid number within the allowed range and step.')}</Text>}</>;
}
/**
 * AI Response Configuration drawer markup (React-owned shell inside
 * #left-nav-panel). Preset parameters use the live preset service; IDs remain
 * for non-owning legacy compatibility. `promptList` is the
 * React-owned prompt list rendered inside #completion_prompt_manager.
 */
export function AiConfigPanel({ presetService, promptList, presetSaveButton, promptHeaderActions }: { presetService: PresetService; promptList?: ReactNode; presetSaveButton?: (onSave: () => void, busy: boolean) => ReactNode; promptHeaderActions?: ReactNode }) {
    useEffect(() => () => disposeLocalDialogScope('presets'), []);
    useTranslated('');
    const snapshot = useSyncExternalStore(presetService.subscribe, presetService.getSnapshot, presetService.getSnapshot);
    const [fieldError, setFieldError] = useState('');
    const [busy, setBusy] = useState(false);

    const run = async (action: () => Promise<unknown> | undefined) => {
        if (busy) return;
        setBusy(true); setFieldError('');
        try { await action(); } catch (error) { setFieldError(error instanceof Error ? error.message : String(error)); }
        finally { setBusy(false); }
    };
    const set = (field: string, value: unknown) => {
        try { presetService.setField(field, value); setFieldError(''); return true; }
        catch (error) { setFieldError(error instanceof Error ? error.message : String(error)); return false; }
    };
    const numeric = (field: string, scale = 1) => ({ current: Number(snapshot.settings[field] ?? 0), scale, commit: (next: number) => set(field, next) });
    const value = (field: string) => toSafeString(snapshot.settings[field] ?? '');
    const text = (field: string) => ({ value: value(field), onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => set(field, event.target.value) });

    const reasoningOptions = ['auto', 'low', 'medium', 'high'] as const;

    const segmentedControlStyle = stylex.props(aiConfigControlStyles.segmentedControl).className ?? '';
    const segmentedOptionStyle = stylex.props(aiConfigControlStyles.segmentedOption).className ?? '';
    const selectedOptionStyle = stylex.props(aiConfigControlStyles.segmentedOption, aiConfigControlStyles.segmentedOptionSelected).className ?? '';
    const segmentedRadioStyle = stylex.props(aiConfigControlStyles.segmentedRadio).className ?? '';
    const baseReasoningStyle = `${segmentedOptionStyle}`;
    const selectedReasoningStyle = selectedOptionStyle;

    const presetActionsRowStyle = stylex.props(presetActionStyles.row).className ?? '';
    const presetActionsRowButtonStyle = stylex.props(presetActionStyles.rowButton).className ?? '';
    const configSectionClass = `ai-config-section width100p ${stylex.props(aiConfigControlStyles.section).className ?? ''}`;
    const dividedConfigSectionClass = `ai-config-section width100p ${stylex.props(aiConfigControlStyles.section, aiConfigControlStyles.dividedSection).className ?? ''}`;

    const headerClass = `config-section-header ${stylex.props(aiConfigControlStyles.sectionHeader).className ?? ''}`;
    const headerTextProps = stylex.props(aiConfigControlStyles.sectionHeaderText);
    const rangePairClass = `range-block-pair ${stylex.props(aiConfigControlStyles.rangePair).className ?? ''}`;
    const gridRangeClass = `range-block ${stylex.props(aiConfigControlStyles.gridRange).className ?? ''}`;

    return (
        <>
                <Stack className={`workspace-panel-header ${stylex.props(panelHeaderStyles.header).className ?? ''}`}>

                    <Stack className={`workspace-panel-title ${stylex.props(panelHeaderStyles.title).className ?? ''}`}>{translate('Presets')}</Stack>
                </Stack>
                <Stack className={`scrollableInner ${stylex.props(mobileShellStyles.scrollableInner, mobileShellStyles.promptHostScrollable).className ?? ''}`}>
                    <Stack gap={0} id="ai_response_configuration">
                        <Stack as="section" className={configSectionClass} id="respective-presets-block" aria-labelledby="ai-config-presets-title">
                            <Stack id="openai_api-presets">
                                <Stack>
                                    <Stack className={headerClass} id="ai-config-presets-title"><Text as="span" {...headerTextProps}>{translate('Preset')}</Text></Stack>
                                    <Stack className={`preset-actions-row${presetActionsRowStyle ? ` ${presetActionsRowStyle}` : ''}`}>
                                        <select id="settings_preset_openai" aria-labelledby="ai-config-presets-title" className="flex1 text_pole" value={snapshot.names.includes(snapshot.selected) ? snapshot.selected : ''} disabled={busy} onChange={event => void run(() => presetService.requestSelect(event.target.value))}>
                                            {!snapshot.names.includes(snapshot.selected) && <option value="">{snapshot.selected ? `${snapshot.selected} (${translate('not installed')})` : translate('No preset applied')}</option>}
                                            {snapshot.names.map(name => <option value={name} key={name}>{name}</option>)}
                                        </select>
                                        {presetSaveButton?.(() => void run(() => presetService.saveCurrent()), busy)}
                                        <IconButton
                                            id="new_oai_preset"
                                            variant="ghost"
                                            size="sm"
                                            className={`menu_button${presetActionsRowButtonStyle ? ` ${presetActionsRowButtonStyle}` : ''}`}
                                            isDisabled={busy}
                                            onClick={() => void run(() => presetService.create())}
                                            tooltip={translate('New preset')}
                                            label={translate('New preset')}
                                            icon={<AppIcon name="file-circle-plus" />}
                                        />
                                        <PresetActionsMenu busy={busy} onRename={() => void run(() => presetService.renameCurrent())} onRestore={() => void run(() => presetService.restoreCurrent())} onDelete={() => void run(() => presetService.deleteCurrent())} onImport={file => void run(() => presetService.importFile(file))} onExport={() => void run(() => presetService.exportFile())} />
                                    </Stack>
                                    {fieldError && <Stack role="alert">{fieldError}</Stack>}
                                </Stack>
                            </Stack>
                        </Stack>
                        <Stack as="section" className={dividedConfigSectionClass} id="advanced-ai-config-block" aria-labelledby="ai-config-prompt-title">
                            <Stack id="openai_settings">
                                <Stack className={`config-section-header prompt-panel-title-row ${stylex.props(aiConfigControlStyles.sectionHeader, aiConfigControlStyles.promptTitleRow).className ?? ''}`} id="ai-config-prompt-title">
                                    <Text as="span" {...headerTextProps}>{translate('Prompt Manager')}</Text>
                                    {promptHeaderActions}
                                </Stack>
                                <Stack className="range-block m-b-1">
                                    <Stack id="completion_prompt_manager" {...stylex.props(aiConfigControlStyles.promptManager)}>{promptList}</Stack>
                                </Stack>
                            </Stack>
                        </Stack>
                        <Stack as="section" className={dividedConfigSectionClass} id="respective-ranges-and-temps" aria-labelledby="ai-config-parameters-title">
                            <Stack className={headerClass} id="ai-config-parameters-title"><Text as="span" {...headerTextProps}>{translate('Generation Parameters')}</Text></Stack>

                            <Stack id="range_block_openai">
                                <Stack className={rangePairClass}>
                                    <Stack className={gridRangeClass}>
                                        <Stack className="range-block-title" >{translate('Context')}</Stack>
                                        <NumericInput key={snapshot.selected} id="openai_max_context" className="text_pole" unit="k" data-unit="k" min="0.5" step="0.5" {...numeric('openai_max_context', 1000)} />
                                    </Stack>
                                    <Stack className={gridRangeClass}>
                                        <Stack className="range-block-title" >{translate('Max Response')}</Stack>
                                        <NumericInput key={snapshot.selected} id="openai_max_tokens" className="text_pole" unit="k" data-unit="k" min="0.1" max="128" step="0.1" {...numeric('openai_max_tokens', 1000)} />
                                    </Stack>
                                </Stack>
                                <Stack className="range-block">
                                    <label htmlFor="stream_toggle" title="Enable OpenAI completion streaming" data-i18n="[title]Enable OpenAI completion streaming" className={`ai-switch-row widthFreeExpand ${stylex.props(aiConfigControlStyles.switchRow).className ?? ''}`}>
                                        <Text as="span">{translate('Streaming')}</Text>
                                        <CheckboxInput id="stream_toggle" label={translate('Streaming')} isLabelHidden className="workspace-module-toggle" value={Boolean(snapshot.settings.stream_openai)} onChange={checked => set('stream_openai', checked)} />
                                    </label>
                                </Stack>
                                <Stack className="range-block" data-source="openai">
                                    <Stack className="range-block-title" >{translate('Reasoning Effort')}</Stack>
                                    <Stack className="wide100p">
                                        <RadioList label={translate('Reasoning Effort')} isLabelHidden htmlName="reasoning_effort_ui" orientation="horizontal" value={value('reasoning_effort')} onChange={next => set('reasoning_effort', next)} controlClassName={`segmented-control ${segmentedControlStyle}`} data-sync-select="openai_reasoning_effort">
                                            <SlidingHighlight selected="label:has(input:checked)" />
                                            {reasoningOptions.map(option => {
                                                const selected = value('reasoning_effort') === option;
                                                return <RadioListItem key={option} value={option} label={translate(option === 'auto' ? 'Auto' : option === 'low' ? 'Low' : option === 'medium' ? 'Medium' : 'High')} className={`seg-option ${selected ? selectedReasoningStyle : baseReasoningStyle} ${segmentedRadioStyle}`} />;
                                            })}
                                        </RadioList>
                                        <select id="openai_reasoning_effort" hidden {...text('reasoning_effort')}>
                                            <option value="auto">Auto</option>
                                            <option value="low">Low</option>
                                            <option value="medium">Medium</option>
                                            <option value="high">High</option>
                                        </select>
                                    </Stack>
                                </Stack>
                            </Stack>
                        </Stack>
                    </Stack>
                </Stack>
        </>
    );
}
