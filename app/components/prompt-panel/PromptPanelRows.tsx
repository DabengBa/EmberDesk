import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Badge, Stack } from '@astryxdesign/core';
import { listStyles } from './prompt-list.styles';
import { ContractIconButton } from '../contract/ContractIconButton';
import { translate } from '../../lib/i18n/index.ts';
import type { PromptPanelBridge, PromptPanelPipelineStep, PromptPanelPrompt, PromptPanelState } from './PromptPanel';

const INJECTION_POSITION_RELATIVE = 0;
const INJECTION_POSITION_ABSOLUTE = 1;
const ROLE_VALUES = ['system', 'user', 'assistant'] as const;

export interface RowReorder {
    containerRef: RefObject<HTMLUListElement | null>;
    drag: { id: string; targetId: string | null; before: boolean; targetIndex: number } | null;
    getDragHandleProps: (id: string, index: number) => {
        onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => void;
        onPointerMove: (event: ReactPointerEvent<HTMLButtonElement>) => void;
        onPointerUp: (event: ReactPointerEvent<HTMLButtonElement>) => void;
        onPointerCancel: () => void;
        onLostPointerCapture: () => void;
        onKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>) => void;
    };
}

export function PromptOrderRows({ bridge, state, expandedId, setExpandedId, reorder, roleLabels, triggerOptions, onToggleTrigger, onEditContent }: {
    bridge: PromptPanelBridge;
    state: PromptPanelState;
    expandedId: string | null;
    setExpandedId: (id: string | null) => void;
    reorder: RowReorder;
    roleLabels: Record<string, string>;
    triggerOptions: { value: string; label: string }[];
    onToggleTrigger: (prompt: PromptPanelPrompt, trigger: string, on: boolean) => void;
    onEditContent: (id: string, draft: string, presetName?: string) => void;
}) {
    return (
        <Stack as="ul" ref={reorder.containerRef} className="prompt-panel-list" xstyle={listStyles.list} aria-label={translate('Prompt order')}>
            <Stack as="li" role="presentation" className="prompt-panel-list-head" xstyle={[listStyles.row, listStyles.header]}>
                <span className={`prompt-panel-head-name ${stylex.props(listStyles.headerName).className}`}>{translate('Name')}</span>
                <span className={`prompt-panel-head-tokens ${stylex.props(listStyles.headerTokens).className}`}>Tokens</span>
            </Stack>
            {state.order.map((entry, index) => {
                const prompt = state.promptsById[entry.identifier];
                const locked = Boolean(prompt?.marker);
                const rawName = prompt?.name ?? entry.identifier;
                const displayName = locked ? translate(rawName) : rawName;
                const expanded = !locked && expandedId === entry.identifier;
                const isAbsolute = (prompt?.injection_position ?? 0) === INJECTION_POSITION_ABSOLUTE;
                return (
                    <Stack
                        as="li"
                        key={`${state.presetName ?? ''}:${entry.identifier}`}
                        className={`prompt-panel-item${entry.enabled ? '' : ' prompt-panel-item-disabled'}${expanded ? ' prompt-panel-item-expanded' : ''}${reorder.drag?.id === entry.identifier ? ' prompt-panel-item-dragging' : ''}`}
                        xstyle={[listStyles.item, locked && listStyles.lockedItem, expanded && listStyles.itemExpanded, reorder.drag?.id === entry.identifier && listStyles.itemDragging, reorder.drag?.targetId === entry.identifier && reorder.drag.targetIndex !== index && (reorder.drag.before ? listStyles.dropBefore : listStyles.dropAfter)]}
                        data-prompt-identifier={entry.identifier}
                        data-drop-position={reorder.drag?.targetId === entry.identifier && reorder.drag.targetIndex !== index ? (reorder.drag.before ? 'before' : 'after') : undefined}
                    >
                        <div className={`prompt-panel-item-row ${stylex.props(listStyles.row).className}`}>
                            <button
                                type="button"
                                className={`prompt-panel-drag-handle ${stylex.props(listStyles.dragHandle, !entry.enabled && listStyles.itemDisabledHandle).className ?? ''}`}
                                aria-label={translate('Drag to reorder ${0}').replace('${0}', displayName)}
                                title={translate('Drag to reorder, or use the up and down arrow keys')}
                                {...reorder.getDragHandleProps(entry.identifier, index)}
                            >
                                <i className="fa-solid fa-grip-vertical" aria-hidden="true" />
                            </button>
                            <input
                                type="checkbox"
                                className="prompt-panel-enabled workspace-option-check"
                                checked={entry.enabled}
                                aria-label={translate('Enable ${0}').replace('${0}', displayName)}
                                onChange={event => bridge.setPromptEnabled(entry.identifier, event.target.checked)}
                            />
                            {locked ? (
                                <div
                                    className={`prompt-panel-item-name ${stylex.props(listStyles.itemName, listStyles.lockedName, !entry.enabled && listStyles.itemDisabledName).className ?? ''}`}
                                    title={`${translate('Locked')} · ${translate('Placeholder')}`}
                                >
                                    <i className="fa-solid fa-lock" aria-hidden="true" />
                                    <span className={`prompt-panel-item-name-text ${stylex.props(listStyles.itemNameText).className ?? ''}`}>{displayName}</span>
                                </div>
                            ) : (
                                <button
                                    type="button"
                                    className={`prompt-panel-item-name ${stylex.props(listStyles.itemName, !entry.enabled && listStyles.itemDisabledName).className ?? ''}`}
                                    onClick={() => setExpandedId(expanded ? null : entry.identifier)}
                                    title={translate('Expand to edit')}
                                >
                                    <span className={`prompt-panel-item-name-text ${stylex.props(listStyles.itemNameText).className ?? ''}`}>{displayName}</span>
                                    <span className={`prompt-panel-item-meta ${stylex.props(listStyles.itemMeta).className ?? ''}`}>
                                        {prompt?.role ? <Badge className="prompt-panel-badge" variant="neutral" label={roleLabels[prompt.role] ?? prompt.role} xstyle={listStyles.badge} /> : null}
                                        {isAbsolute ? <Badge className="prompt-panel-badge" variant="neutral" label={`@${translate('Depth')}`} xstyle={listStyles.badge} /> : null}
                                    </span>
                                </button>
                            )}
                            <span className={`prompt-panel-tokens ${stylex.props(listStyles.tokens, !entry.enabled && listStyles.itemDisabledTokens).className ?? ''}`} title={prompt?.marker ? translate('Tokens actually injected in the last request') : translate('Tokens in this prompt content')}>
                                {typeof state.tokenCounts[entry.identifier] === 'number' ? state.tokenCounts[entry.identifier] : '—'}
                            </span>
                        </div>
                        {expanded ? (
                            <div className={`prompt-panel-item-editor ${stylex.props(listStyles.editor).className ?? ''}`}>
                                {prompt ? (
                                    <>
                                        <div className={`prompt-panel-field ${stylex.props(listStyles.field).className ?? ''}`}>
                                            <label className={`prompt-panel-field-label ${stylex.props(listStyles.fieldLabel).className ?? ''}`}>{translate('Name')}</label>
                                            <input
                                                type="text"
                                                className={`text_pole ${stylex.props(listStyles.fieldControl).className ?? ''}`}
                                                defaultValue={prompt.name}
                                                key={`${entry.identifier}:name`}
                                                onChange={event => bridge.updatePrompt(entry.identifier, { name: event.target.value })}
                                            />
                                        </div>
                                        <div className={`prompt-panel-field ${stylex.props(listStyles.field).className ?? ''}`}>
                                            <label className={`prompt-panel-field-label ${stylex.props(listStyles.fieldLabel).className ?? ''}`}>{translate('Role')}</label>
                                            <select
                                                className={`text_pole ${stylex.props(listStyles.fieldControl).className ?? ''}`}
                                                value={prompt.role ?? 'system'}
                                                onChange={event => bridge.updatePrompt(entry.identifier, { role: event.target.value })}
                                            >
                                                {ROLE_VALUES.map(value => (
                                                    <option key={value} value={value}>{roleLabels[value]}</option>
                                                ))}
                                            </select>
                                        </div>
                                        <div className={`prompt-panel-field ${stylex.props(listStyles.field).className ?? ''}`}>
                                            <div className={`prompt-panel-field-head ${stylex.props(listStyles.fieldHead).className ?? ''}`}>
                                                <label className={`prompt-panel-field-label ${stylex.props(listStyles.fieldLabel).className ?? ''}`}>{translate('Content')}</label>
                                                <ContractIconButton
                                                    className={`prompt-panel-expand ${stylex.props(listStyles.expand).className ?? ''}`}
                                                    label={translate('Maximize editing ${0} content').replace('${0}', prompt.name ?? entry.identifier)}
                                                    nativeTitle
                                                    title={translate('Maximize editing')}
                                                    icon={<i className="fa-solid fa-expand" aria-hidden="true" />}
                                                    onClick={event => {
                                                        event.currentTarget.focus({ preventScroll: true });
                                                        onEditContent(entry.identifier, prompt.content ?? '', state.presetName);
                                                    }}
                                                />
                                            </div>
                                            <textarea
                                                key={`${entry.identifier}:content`}
                                                className={`text_pole prompt-panel-content ${stylex.props(listStyles.content, listStyles.fieldControl).className ?? ''}`}
                                                defaultValue={prompt.content ?? ''}
                                                rows={6}
                                                aria-label={translate('${0} content').replace('${0}', prompt.name ?? entry.identifier)}
                                                onChange={event => bridge.updatePrompt(entry.identifier, { content: event.target.value })}
                                            />
                                        </div>
                                        <div className={`prompt-panel-field ${stylex.props(listStyles.field).className ?? ''}`}>
                                            <label className={`prompt-panel-field-label ${stylex.props(listStyles.fieldLabel).className ?? ''}`}>{translate('Injection position')}</label>
                                            <select
                                                className={`text_pole ${stylex.props(listStyles.fieldControl).className ?? ''}`}
                                                value={prompt.injection_position ?? INJECTION_POSITION_RELATIVE}
                                                onChange={event => bridge.updatePrompt(entry.identifier, { injection_position: Number(event.target.value) })}
                                            >
                                                <option value={INJECTION_POSITION_RELATIVE}>{translate('Relative position')}</option>
                                                <option value={INJECTION_POSITION_ABSOLUTE}>@{translate('Depth injection')}</option>
                                            </select>
                                        </div>
                                        {isAbsolute ? (
                                            <div className={`prompt-panel-field-pair ${stylex.props(listStyles.fieldPair).className ?? ''}`}>
                                                <div className={`prompt-panel-field ${stylex.props(listStyles.field, listStyles.fieldPairField).className ?? ''}`}>
                                                    <label className={`prompt-panel-field-label ${stylex.props(listStyles.fieldLabel).className ?? ''}`}>{translate('Injection depth')}</label>
                                                    <input type="number" className={`text_pole ${stylex.props(listStyles.fieldControl).className ?? ''}`} min={0} key={`${entry.identifier}:depth`} defaultValue={prompt.injection_depth ?? 4} onChange={event => bridge.updatePrompt(entry.identifier, { injection_depth: Number(event.target.value) })} />
                                                </div>
                                                <div className={`prompt-panel-field ${stylex.props(listStyles.field, listStyles.fieldPairField).className ?? ''}`}>
                                                    <label className={`prompt-panel-field-label ${stylex.props(listStyles.fieldLabel).className ?? ''}`}>{translate('Injection order')}</label>
                                                    <input type="number" className={`text_pole ${stylex.props(listStyles.fieldControl).className ?? ''}`} key={`${entry.identifier}:order`} defaultValue={prompt.injection_order ?? 100} onChange={event => bridge.updatePrompt(entry.identifier, { injection_order: Number(event.target.value) })} />
                                                </div>
                                            </div>
                                        ) : null}
                                        <div className={`prompt-panel-field prompt-panel-field-checks ${stylex.props(listStyles.field, listStyles.fieldChecks).className ?? ''}`}>
                                            <label className="checkbox_label">
                                                <input type="checkbox" checked={Boolean(prompt.system_prompt)} onChange={event => bridge.updatePrompt(entry.identifier, { system_prompt: event.target.checked })} />
                                                <span>{translate('System prompt')}</span>
                                            </label>
                                            <label className="checkbox_label">
                                                <input type="checkbox" checked={Boolean(prompt.forbid_overrides)} onChange={event => bridge.updatePrompt(entry.identifier, { forbid_overrides: event.target.checked })} />
                                                <span>{translate('Forbid character overrides')}</span>
                                            </label>
                                        </div>
                                        <div className={`prompt-panel-field ${stylex.props(listStyles.field).className ?? ''}`}>
                                            <label className={`prompt-panel-field-label ${stylex.props(listStyles.fieldLabel).className ?? ''}`} title={translate('Choose which generation types inject this prompt')}>{translate('Trigger types')}</label>
                                            <div className={`prompt-panel-trigger-row ${stylex.props(listStyles.triggerRow).className ?? ''}`}>
                                                {triggerOptions.map(option => (
                                                    <label key={option.value} className="checkbox_label">
                                                        <input type="checkbox" checked={Array.isArray(prompt.injection_trigger) && prompt.injection_trigger.includes(option.value)} onChange={event => onToggleTrigger(prompt, option.value, event.target.checked)} />
                                                        <span>{option.label}</span>
                                                    </label>
                                                ))}
                                            </div>
                                        </div>
                                        <div className={`prompt-panel-field ${stylex.props(listStyles.field).className ?? ''}`}>
                                            <button type="button" className={`menu_button red_button ${stylex.props(listStyles.menuButton).className ?? ''}`} onClick={() => {
                                                bridge.deletePrompt(entry.identifier);
                                                setExpandedId(null);
                                            }}>
                                                <i className="fa-solid fa-trash-can" aria-hidden="true" /> {translate('Delete prompt')}
                                            </button>
                                        </div>
                                    </>
                                ) : (
                                    <div className={`prompt-panel-marker-note ${stylex.props(listStyles.note).className ?? ''}`}>{translate('The prompt referenced by this order entry no longer exists.')}</div>
                                )}
                            </div>
                        ) : null}
                    </Stack>
                );
            })}
            {state.order.length === 0 ? (
                <Stack as="li" className="prompt-panel-empty" xstyle={listStyles.note}>{translate('No prompt order data yet')}</Stack>
            ) : null}
        </Stack>
    );
}

export function PipelineStepRows({ bridge, steps, enabled, expandedStepId, setExpandedStepId, reorder, state, menuButtonStyle }: {
    bridge: PromptPanelBridge;
    steps: readonly PromptPanelPipelineStep[];
    enabled: boolean;
    expandedStepId: string | null;
    setExpandedStepId: (id: string | null) => void;
    reorder: RowReorder;
    state: PromptPanelState;
    menuButtonStyle: string;
}) {
    if (!enabled) return null;
    return (
        <Stack as="ul" ref={reorder.containerRef} className="prompt-panel-list" xstyle={listStyles.list} aria-label={translate('Pipeline step order')}>
            {steps.map((step, index) => {
                const expanded = expandedStepId === step.id;
                return (
                    <Stack
                        as="li"
                        key={step.id}
                        className={`prompt-panel-item${expanded ? ' prompt-panel-item-expanded' : ''}${reorder.drag?.id === step.id ? ' prompt-panel-item-dragging' : ''}`}
                        xstyle={[listStyles.item, expanded && listStyles.itemExpanded, reorder.drag?.id === step.id && listStyles.itemDragging, reorder.drag?.targetId === step.id && reorder.drag.targetIndex !== index && (reorder.drag.before ? listStyles.dropBefore : listStyles.dropAfter)]}
                        data-step-id={step.id}
                        data-drop-position={reorder.drag?.targetId === step.id && reorder.drag.targetIndex !== index ? (reorder.drag.before ? 'before' : 'after') : undefined}
                    >
                        <div className={`prompt-panel-item-row prompt-panel-pipeline-item-row ${stylex.props(listStyles.row, listStyles.pipelineRow).className}`}>
                            <button type="button" className={`prompt-panel-drag-handle ${stylex.props(listStyles.dragHandle).className ?? ''}`} aria-label={translate('Drag to reorder ${0}').replace('${0}', step.tool || translate('Step ${0}').replace('${0}', String(index + 1)))} title={translate('Drag to reorder, or use the up and down arrow keys')} {...reorder.getDragHandleProps(step.id, index)}>
                                <i className="fa-solid fa-grip-vertical" aria-hidden="true" />
                            </button>
                            <span className={`prompt-panel-pipeline-index ${stylex.props(listStyles.pipelineIndex).className ?? ''}`}>{index + 1}</span>
                            <button type="button" className={`prompt-panel-item-name ${stylex.props(listStyles.itemName).className ?? ''}`} onClick={() => setExpandedStepId(expanded ? null : step.id)} title={`${translate('Step')} ${index + 1}`}>
                                <span className={`prompt-panel-item-name-text ${stylex.props(listStyles.itemNameText).className ?? ''}`}>{translate('Step')} {index + 1} · {step.tool || translate('Unnamed tool')}</span>
                                <span className={`prompt-panel-item-meta ${stylex.props(listStyles.itemMeta).className ?? ''}`}>
                                    {index === steps.length - 1 ? <span className={`prompt-panel-badge ${stylex.props(listStyles.badge).className ?? ''}`} title={translate('The last step produces the final reply')}>{translate('Final')}</span> : null}
                                </span>
                            </button>
                        </div>
                        {expanded ? (
                            <div className={`prompt-panel-item-editor ${stylex.props(listStyles.editor).className ?? ''}`}>
                                <div className={`prompt-panel-field ${stylex.props(listStyles.field).className ?? ''}`}>
                                    <label className={`prompt-panel-field-label ${stylex.props(listStyles.fieldLabel).className ?? ''}`}>{translate('Tool name')}</label>
                                    <input type="text" className={`text_pole prompt-panel-pipeline-tool ${stylex.props(listStyles.fieldControl, listStyles.pipelineTool).className ?? ''}`} aria-label={translate('Tool name')} list="prompt-panel-pipeline-tools" placeholder={translate('Name of the tool binding this round must call')} key={JSON.stringify([state.presetName, index, step.id, step.tool])} defaultValue={step.tool} onBlur={event => bridge.commitPipelineStepTool(index, event.currentTarget.value, { presetName: state.presetName, id: step.id, tool: step.tool })} onKeyDown={event => {
                                        if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                                            event.preventDefault();
                                            event.currentTarget.blur();
                                        }
                                    }} />
                                </div>
                                <div className={`prompt-panel-field ${stylex.props(listStyles.field).className ?? ''}`}>
                                    <label className={`prompt-panel-field-label ${stylex.props(listStyles.fieldLabel).className ?? ''}`}>{translate('Step model')}</label>
                                    <input type="text" className={`text_pole ${stylex.props(listStyles.fieldControl).className ?? ''}`} aria-label={translate('Step model')} list="prompt-panel-pipeline-models" placeholder={translate('Use preset model')} value={step.model} onChange={event => bridge.updatePipelineStep(index, { model: event.target.value })} />
                                </div>
                                <div className={`prompt-panel-field ${stylex.props(listStyles.field).className ?? ''}`}>
                                    <label className={`prompt-panel-field-label ${stylex.props(listStyles.fieldLabel).className ?? ''}`}>{translate('Step instruction')}</label>
                                    <textarea className={`text_pole prompt-panel-content prompt-panel-pipeline-instruction ${stylex.props(listStyles.content, listStyles.fieldControl).className ?? ''}`} aria-label={translate('Step instruction')} rows={4} placeholder={translate('Instruction appended to the request for this round')} key={`${step.id}:prompt`} defaultValue={step.prompt} onChange={event => bridge.updatePipelineStep(index, { prompt: event.target.value })} />
                                </div>
                                <div className={`prompt-panel-field ${stylex.props(listStyles.field).className ?? ''}`}>
                                    <button type="button" className={`menu_button red_button ${menuButtonStyle}`} onClick={() => {
                                        bridge.deletePipelineStep(index);
                                        setExpandedStepId(null);
                                    }}>
                                        <i className="fa-solid fa-trash-can" aria-hidden="true" /> {translate('Delete step')}
                                    </button>
                                </div>
                            </div>
                        ) : null}
                    </Stack>
                );
            })}
            {steps.length === 0 ? (
                <Stack as="li"><button type="button" {...stylex.props(listStyles.menuButton, listStyles.pipelineEmpty)} onClick={() => bridge.addPipelineStep()}>
                    <i className="fa-solid fa-plus" aria-hidden="true" /> {translate('Add step')}
                </button></Stack>
            ) : null}
        </Stack>
    );
}
