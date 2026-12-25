import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Badge, Button, IconButton, Stack, Text } from '@astryxdesign/core';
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
        <Stack as="ul" ref={reorder.containerRef} xstyle={listStyles.list} aria-label={translate('Prompt order')}>
            <Stack as="li" role="presentation" xstyle={[listStyles.row, listStyles.header]}>
                <Text as="span" xstyle={listStyles.headerName}>{translate('Name')}</Text>
                <Text as="span" className="prompt-panel-head-tokens" xstyle={listStyles.headerTokens}>Tokens</Text>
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
                        <Stack className="prompt-panel-item-row" xstyle={listStyles.row}>
                            <IconButton
                                size="sm"
                                variant="ghost"
                                className="prompt-panel-drag-handle"
                                xstyle={[listStyles.dragHandle, !entry.enabled && listStyles.itemDisabledHandle]}
                                label={translate('Drag to reorder ${0}').replace('${0}', displayName)}
                                tooltip={translate('Drag to reorder, or use the up and down arrow keys')}
                                icon={<i className="fa-solid fa-grip-vertical" aria-hidden="true" />}
                                {...reorder.getDragHandleProps(entry.identifier, index)}
                            />
                            <input
                                type="checkbox"
                                className="prompt-panel-enabled workspace-option-check"
                                checked={entry.enabled}
                                aria-label={translate('Enable ${0}').replace('${0}', displayName)}
                                onChange={event => bridge.setPromptEnabled(entry.identifier, event.target.checked)}
                            />
                            {locked ? (
                                <Stack
                                    className="prompt-panel-item-name"
                                    xstyle={[listStyles.itemName, listStyles.lockedName, !entry.enabled && listStyles.itemDisabledName]}
                                    aria-label={`${translate('Locked')} · ${translate('Placeholder')}`}
                                >
                                    <i className="fa-solid fa-lock" aria-hidden="true" title={`${translate('Locked')} · ${translate('Placeholder')}`} />
                                    <Text as="span" className="prompt-panel-item-name-text" xstyle={listStyles.itemNameText}>{displayName}</Text>
                                </Stack>
                            ) : (
                                <Button
                                    size="sm"
                                    variant="ghost"
                                    label={displayName}
                                    className="prompt-panel-item-name"
                                    xstyle={[listStyles.itemName, !entry.enabled && listStyles.itemDisabledName]}
                                    onClick={() => setExpandedId(expanded ? null : entry.identifier)}
                                    tooltip={translate('Expand to edit')}
                                >
                                    <Text as="span" className="prompt-panel-item-name-text" xstyle={listStyles.itemNameText}>{displayName}</Text>
                                    <Stack as="span" className="prompt-panel-item-meta" xstyle={listStyles.itemMeta}>
                                        {prompt?.role ? <Badge className="prompt-panel-badge" variant="neutral" label={roleLabels[prompt.role] ?? prompt.role} xstyle={listStyles.badge} /> : null}
                                        {isAbsolute ? <Badge className="prompt-panel-badge" variant="neutral" label={`@${translate('Depth')}`} xstyle={listStyles.badge} /> : null}
                                    </Stack>
                                </Button>
                            )}
                            <Text as="span" className="prompt-panel-tokens" xstyle={[listStyles.tokens, !entry.enabled && listStyles.itemDisabledTokens]} aria-label={prompt?.marker ? translate('Tokens actually injected in the last request') : translate('Tokens in this prompt content')}>
                                {typeof state.tokenCounts[entry.identifier] === 'number' ? state.tokenCounts[entry.identifier] : '—'}
                            </Text>
                        </Stack>
                        {expanded ? (
                            <Stack className="prompt-panel-item-editor" xstyle={listStyles.editor}>
                                {prompt ? (
                                    <>
                                        <Stack className="prompt-panel-field" xstyle={listStyles.field}>
                                            <label {...stylex.props(listStyles.fieldLabel)}>{translate('Name')}</label>
                                            <input
                                                type="text"
                                                className={`text_pole ${stylex.props(listStyles.fieldControl).className ?? ''}`}
                                                defaultValue={prompt.name}
                                                key={`${entry.identifier}:name`}
                                                onChange={event => bridge.updatePrompt(entry.identifier, { name: event.target.value })}
                                            />
                                        </Stack>
                                        <Stack xstyle={listStyles.field}>
                                            <label {...stylex.props(listStyles.fieldLabel)}>{translate('Role')}</label>
                                            <select
                                                {...stylex.props(listStyles.fieldControl)}
                                                value={prompt.role ?? 'system'}
                                                onChange={event => bridge.updatePrompt(entry.identifier, { role: event.target.value })}
                                            >
                                                {ROLE_VALUES.map(value => (
                                                    <option key={value} value={value}>{roleLabels[value]}</option>
                                                ))}
                                            </select>
                                        </Stack>
                                        <Stack xstyle={listStyles.field}>
                                            <Stack xstyle={listStyles.fieldHead}>
                                                <label {...stylex.props(listStyles.fieldLabel)}>{translate('Content')}</label>
                                                <ContractIconButton
                                                    className="prompt-panel-expand"
                                                    xstyle={listStyles.expand}
                                                    label={translate('Maximize editing ${0} content').replace('${0}', prompt.name ?? entry.identifier)}
                                                    nativeTitle
                                                    title={translate('Maximize editing')}
                                                    icon={<i className="fa-solid fa-expand" aria-hidden="true" />}
                                                    onClick={event => {
                                                        event.currentTarget.focus({ preventScroll: true });
                                                        onEditContent(entry.identifier, prompt.content ?? '', state.presetName);
                                                    }}
                                                />
                                            </Stack>
                                            <textarea
                                                key={`${entry.identifier}:content`}
                                                className={`prompt-panel-content ${stylex.props(listStyles.content, listStyles.fieldControl).className ?? ''}`}
                                                defaultValue={prompt.content ?? ''}
                                                rows={6}
                                                aria-label={translate('${0} content').replace('${0}', prompt.name ?? entry.identifier)}
                                                onChange={event => bridge.updatePrompt(entry.identifier, { content: event.target.value })}
                                            />
                                        </Stack>
                                        <Stack xstyle={listStyles.field}>
                                            <label {...stylex.props(listStyles.fieldLabel)}>{translate('Injection position')}</label>
                                            <select
                                                {...stylex.props(listStyles.fieldControl)}
                                                value={prompt.injection_position ?? INJECTION_POSITION_RELATIVE}
                                                onChange={event => bridge.updatePrompt(entry.identifier, { injection_position: Number(event.target.value) })}
                                            >
                                                <option value={INJECTION_POSITION_RELATIVE}>{translate('Relative position')}</option>
                                                <option value={INJECTION_POSITION_ABSOLUTE}>@{translate('Depth injection')}</option>
                                            </select>
                                        </Stack>
                                        {isAbsolute ? (
                                            <Stack xstyle={listStyles.fieldPair}>
                                                <Stack xstyle={[listStyles.field, listStyles.fieldPairField]}>
                                                    <label {...stylex.props(listStyles.fieldLabel)}>{translate('Injection depth')}</label>
                                                    <input type="number" {...stylex.props(listStyles.fieldControl)} min={0} key={`${entry.identifier}:depth`} defaultValue={prompt.injection_depth ?? 4} onChange={event => bridge.updatePrompt(entry.identifier, { injection_depth: Number(event.target.value) })} />
                                                </Stack>
                                                <Stack xstyle={[listStyles.field, listStyles.fieldPairField]}>
                                                    <label {...stylex.props(listStyles.fieldLabel)}>{translate('Injection order')}</label>
                                                    <input type="number" {...stylex.props(listStyles.fieldControl)} key={`${entry.identifier}:order`} defaultValue={prompt.injection_order ?? 100} onChange={event => bridge.updatePrompt(entry.identifier, { injection_order: Number(event.target.value) })} />
                                                </Stack>
                                            </Stack>
                                        ) : null}
                                        <Stack xstyle={[listStyles.field, listStyles.fieldChecks]}>
                                            <label className="checkbox_label">
                                                <input type="checkbox" checked={Boolean(prompt.system_prompt)} onChange={event => bridge.updatePrompt(entry.identifier, { system_prompt: event.target.checked })} />
                                                <Text as="span">{translate('System prompt')}</Text>
                                            </label>
                                            <label className="checkbox_label">
                                                <input type="checkbox" checked={Boolean(prompt.forbid_overrides)} onChange={event => bridge.updatePrompt(entry.identifier, { forbid_overrides: event.target.checked })} />
                                                <Text as="span">{translate('Forbid character overrides')}</Text>
                                            </label>
                                        </Stack>
                                        <Stack xstyle={listStyles.field}>
                                            <label {...stylex.props(listStyles.fieldLabel)} title={translate('Choose which generation types inject this prompt')}>{translate('Trigger types')}</label>
                                            <Stack className="prompt-panel-trigger-row" xstyle={listStyles.triggerRow}>
                                                {triggerOptions.map(option => (
                                                    <label key={option.value} className="checkbox_label">
                                                        <input type="checkbox" checked={Array.isArray(prompt.injection_trigger) && prompt.injection_trigger.includes(option.value)} onChange={event => onToggleTrigger(prompt, option.value, event.target.checked)} />
                                                        <Text as="span">{option.label}</Text>
                                                    </label>
                                                ))}
                                            </Stack>
                                        </Stack>
                                        <Stack xstyle={listStyles.field}>
                                            <Button
                                                size="sm"
                                                variant="ghost"
                                                className="red_button"
                                                xstyle={listStyles.menuButton}
                                                icon={<i className="fa-solid fa-trash-can" aria-hidden="true" />}
                                                label={translate('Delete prompt')}
                                                onClick={() => {
                                                    bridge.deletePrompt(entry.identifier);
                                                    setExpandedId(null);
                                                }}
                                            />
                                        </Stack>
                                    </>
                                ) : (
                                    <Stack className="prompt-panel-marker-note" xstyle={listStyles.note}>{translate('The prompt referenced by this order entry no longer exists.')}</Stack>
                                )}
                            </Stack>
                        ) : null}
                    </Stack>
                );
            })}
            {state.order.length === 0 ? (
                <Stack as="li" xstyle={listStyles.note}>{translate('No prompt order data yet')}</Stack>
            ) : null}
        </Stack>
    );
}

export function PipelineStepRows({ bridge, steps, enabled, expandedStepId, setExpandedStepId, reorder, state }: {
    bridge: PromptPanelBridge;
    steps: readonly PromptPanelPipelineStep[];
    enabled: boolean;
    expandedStepId: string | null;
    setExpandedStepId: (id: string | null) => void;
    reorder: RowReorder;
    state: PromptPanelState;
}) {
    if (!enabled) return null;
    return (
        <Stack as="ul" ref={reorder.containerRef} xstyle={listStyles.list} aria-label={translate('Pipeline step order')}>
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
                        <Stack className="prompt-panel-item-row" xstyle={[listStyles.row, listStyles.pipelineRow]}>
                            <IconButton
                                size="sm"
                                variant="ghost"
                                className="prompt-panel-drag-handle"
                                xstyle={listStyles.dragHandle}
                                label={translate('Drag to reorder ${0}').replace('${0}', step.tool || translate('Step ${0}').replace('${0}', String(index + 1)))}
                                tooltip={translate('Drag to reorder, or use the up and down arrow keys')}
                                icon={<i className="fa-solid fa-grip-vertical" aria-hidden="true" />}
                                {...reorder.getDragHandleProps(step.id, index)}
                            />
                            <Text as="span" xstyle={listStyles.pipelineIndex}>{index + 1}</Text>
                            <Button
                                size="sm"
                                variant="ghost"
                                label={`${translate('Step')} ${index + 1} · ${step.tool || translate('Unnamed tool')}`}
                                className="prompt-panel-item-name"
                                xstyle={listStyles.itemName}
                                onClick={() => setExpandedStepId(expanded ? null : step.id)}
                                tooltip={`${translate('Step')} ${index + 1}`}
                            >
                                <Text as="span" className="prompt-panel-item-name-text" xstyle={listStyles.itemNameText}>{translate('Step')} {index + 1} · {step.tool || translate('Unnamed tool')}</Text>
                                <Stack as="span" className="prompt-panel-item-meta" xstyle={listStyles.itemMeta}>
                                    {index === steps.length - 1 ? <Badge className="prompt-panel-badge" variant="neutral" label={translate('Final')} xstyle={listStyles.badge} /> : null}
                                </Stack>
                            </Button>
                        </Stack>
                        {expanded ? (
                            <Stack className="prompt-panel-item-editor" xstyle={listStyles.editor}>
                                <Stack xstyle={listStyles.field}>
                                    <label {...stylex.props(listStyles.fieldLabel)}>{translate('Tool name')}</label>
                                    <input type="text" className={`prompt-panel-pipeline-tool ${stylex.props(listStyles.fieldControl, listStyles.pipelineTool).className ?? ''}`} aria-label={translate('Tool name')} list="prompt-panel-pipeline-tools" placeholder={translate('Name of the tool binding this round must call')} key={JSON.stringify([state.presetName, index, step.id, step.tool])} defaultValue={step.tool} onBlur={event => bridge.commitPipelineStepTool(index, event.currentTarget.value, { presetName: state.presetName, id: step.id, tool: step.tool })} onKeyDown={event => {
                                        if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                                            event.preventDefault();
                                            event.currentTarget.blur();
                                        }
                                    }} />
                                </Stack>
                                <Stack xstyle={listStyles.field}>
                                    <label {...stylex.props(listStyles.fieldLabel)}>{translate('Step model')}</label>
                                    <input type="text" {...stylex.props(listStyles.fieldControl)} aria-label={translate('Step model')} list="prompt-panel-pipeline-models" placeholder={translate('Use preset model')} value={step.model} onChange={event => bridge.updatePipelineStep(index, { model: event.target.value })} />
                                </Stack>
                                <Stack xstyle={listStyles.field}>
                                    <label {...stylex.props(listStyles.fieldLabel)}>{translate('Step instruction')}</label>
                                    <textarea className={`prompt-panel-content prompt-panel-pipeline-instruction ${stylex.props(listStyles.content, listStyles.fieldControl).className ?? ''}`} aria-label={translate('Step instruction')} rows={4} placeholder={translate('Instruction appended to the request for this round')} key={`${step.id}:prompt`} defaultValue={step.prompt} onChange={event => bridge.updatePipelineStep(index, { prompt: event.target.value })} />
                                </Stack>
                                <Stack xstyle={listStyles.field}>
                                    <Button
                                        size="sm"
                                        variant="ghost"
                                        className="red_button"
                                        xstyle={listStyles.menuButton}
                                        icon={<i className="fa-solid fa-trash-can" aria-hidden="true" />}
                                        label={translate('Delete step')}
                                        onClick={() => {
                                            bridge.deletePipelineStep(index);
                                            setExpandedStepId(null);
                                        }}
                                    />
                                </Stack>
                            </Stack>
                        ) : null}
                    </Stack>
                );
            })}
            {steps.length === 0 ? (
                <Stack as="li">
                    <Button
                        size="sm"
                        variant="ghost"
                        xstyle={[listStyles.menuButton, listStyles.pipelineEmpty]}
                        icon={<i className="fa-solid fa-plus" aria-hidden="true" />}
                        label={translate('Add step')}
                        onClick={() => bridge.addPipelineStep()}
                    />
                </Stack>
            ) : null}
        </Stack>
    );
}
