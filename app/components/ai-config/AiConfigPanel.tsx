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

let lastNumericWheel = 0;

function NumericInput({ current, scale = 1, commit, unit, ...props }: Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'type'> & { current: number; scale?: number; commit: (value: number) => boolean; unit?: string }) {
    const input = useRef<HTMLInputElement>(null);
    const [error, setError] = useState(false);
    const lastCommitted = useRef(current);
    useEffect(() => {
        if (current !== lastCommitted.current && input.current) {
            input.current.value = String(current / scale);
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
    const control = <input {...props} className={unit ? `${props.className ?? ''} ${unitInputClass ?? ''}` : props.className} ref={input} data-workspace-numeric="react" type="number" inputMode="decimal" required defaultValue={current / scale} aria-invalid={error || undefined} aria-describedby={error ? errorId : undefined} onChange={event => {
        if (apply(event.currentTarget)) setError(false);
    }} onBlur={event => {
        event.stopPropagation();
        setError(!apply(event.currentTarget));
    }} />;
    return <>{unit ? <div className={`input-with-unit ${stylex.props(aiConfigControlStyles.unitWrapper).className ?? ''}`} data-unit={unit}>{control}</div> : control}{error && <span id={errorId} role="alert">{translate('Enter a valid number within the allowed range and step.')}</span>}</>;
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
    const checkbox = (field: string) => ({ checked: Boolean(snapshot.settings[field]), onChange: (event: ChangeEvent<HTMLInputElement>) => set(field, event.target.checked) });
    const radio = (field: string, option: string) => ({ value: option, checked: value(field) === option, onChange: () => set(field, option) });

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
                <div className={`workspace-panel-header ${stylex.props(panelHeaderStyles.header).className ?? ''}`}>

                    <div className={`workspace-panel-title ${stylex.props(panelHeaderStyles.title).className ?? ''}`}>{translate('Presets')}</div>
                </div>
                <div className={`scrollableInner ${stylex.props(mobileShellStyles.scrollableInner, mobileShellStyles.promptHostScrollable).className ?? ''}`}>
                    <div className="flex-container flexNoGap" id="ai_response_configuration">
                        <section className={configSectionClass} id="respective-presets-block" aria-labelledby="ai-config-presets-title">
                            <div id="openai_api-presets">
                                <div>
                                    <div className={headerClass} id="ai-config-presets-title"><span {...headerTextProps}>{translate('Preset')}</span></div>
                                    <div className={`preset-actions-row${presetActionsRowStyle ? ` ${presetActionsRowStyle}` : ''}`}>
                                        <select id="settings_preset_openai" className="flex1 text_pole" value={snapshot.names.includes(snapshot.selected) ? snapshot.selected : ''} disabled={busy} onChange={event => void run(() => presetService.requestSelect(event.target.value))}>
                                            {!snapshot.names.includes(snapshot.selected) && <option value="">{snapshot.selected ? `${snapshot.selected} (${translate('not installed')})` : translate('No preset applied')}</option>}
                                            {snapshot.names.map(name => <option value={name} key={name}>{name}</option>)}
                                        </select>
                                        {presetSaveButton?.(() => void run(() => presetService.saveCurrent()), busy)}
                                        <button type="button" id="new_oai_preset" className={`menu_button${presetActionsRowButtonStyle ? ` ${presetActionsRowButtonStyle}` : ''}`} disabled={busy} onClick={() => void run(() => presetService.create())} title={translate('New preset')} aria-label={translate('New preset')}>
                                            <i className="fa-solid fa-file-circle-plus" aria-hidden="true" />
                                        </button>
                                        <PresetActionsMenu busy={busy} onRename={() => void run(() => presetService.renameCurrent())} onRestore={() => void run(() => presetService.restoreCurrent())} onDelete={() => void run(() => presetService.deleteCurrent())} onImport={file => void run(() => presetService.importFile(file))} onExport={() => void run(() => presetService.exportFile())} />
                                    </div>
                                    {fieldError && <div role="alert">{fieldError}</div>}
                                </div>
                            </div>
                        </section>
                        <section className={dividedConfigSectionClass} id="advanced-ai-config-block" aria-labelledby="ai-config-prompt-title">
                            <div id="openai_settings">
                                <div className={`config-section-header prompt-panel-title-row ${stylex.props(aiConfigControlStyles.sectionHeader, aiConfigControlStyles.promptTitleRow).className ?? ''}`} id="ai-config-prompt-title">
                                    <span {...headerTextProps}>{translate('Prompt Manager')}</span>
                                    {promptHeaderActions}
                                </div>
                                <div className="range-block m-b-1">
                                    <div id="completion_prompt_manager" {...stylex.props(aiConfigControlStyles.promptManager)}>{promptList}</div>
                                </div>
                            </div>
                        </section>
                        <section className={dividedConfigSectionClass} id="respective-ranges-and-temps" aria-labelledby="ai-config-parameters-title">
                            <div className={headerClass} id="ai-config-parameters-title"><span {...headerTextProps}>{translate('Generation Parameters')}</span></div>

                            <div id="range_block_openai">
                                <div className={rangePairClass}>
                                    <div className={gridRangeClass}>
                                        <div className="range-block-title" >{translate('Context')}</div>
                                        <NumericInput key={snapshot.selected} id="openai_max_context" className="text_pole" unit="k" data-unit="k" min="0.5" step="0.5" {...numeric('openai_max_context', 1000)} />
                                    </div>
                                    <div className={gridRangeClass}>
                                        <div className="range-block-title" >{translate('Max Response')}</div>
                                        <NumericInput key={snapshot.selected} id="openai_max_tokens" className="text_pole" unit="k" data-unit="k" min="0.1" max="128" step="0.1" {...numeric('openai_max_tokens', 1000)} />
                                    </div>
                                </div>
                                <div className="range-block">
                                    <label htmlFor="stream_toggle" title="Enable OpenAI completion streaming" data-i18n="[title]Enable OpenAI completion streaming" className={`ai-switch-row widthFreeExpand ${stylex.props(aiConfigControlStyles.switchRow).className ?? ''}`}>
                                        <span >{translate('Streaming')}</span>
                                        <input id="stream_toggle" type="checkbox" className="workspace-module-toggle" {...checkbox('stream_openai')} />
                                    </label>
                                </div>
                                <div className="range-block" data-source="openai">
                                    <div className="range-block-title" >{translate('Reasoning Effort')}</div>
                                    <div className="wide100p">
                                        <div className={`segmented-control ${segmentedControlStyle}`} data-sync-select="openai_reasoning_effort">
                                            <SlidingHighlight selected="label:has(input:checked)" />
                                            {reasoningOptions.map(option => {
                                                const selected = value('reasoning_effort') === option;
                                                return <label key={option} className={`seg-option ${selected ? selectedReasoningStyle : baseReasoningStyle}`}><input type="radio" name="reasoning_effort_ui" className={segmentedRadioStyle} {...radio('reasoning_effort', option)} /><span >{translate(option === 'auto' ? 'Auto' : option === 'low' ? 'Low' : option === 'medium' ? 'Medium' : 'High')}</span></label>;
                                            })}
                                        </div>
                                        <select id="openai_reasoning_effort" className="displayNone" {...text('reasoning_effort')}>
                                            <option value="auto">Auto</option>
                                            <option value="low">Low</option>
                                            <option value="medium">Medium</option>
                                            <option value="high">High</option>
                                        </select>
                                    </div>
                                </div>
                            </div>
                        </section>
                    </div>
                </div>
        </>
    );
}
