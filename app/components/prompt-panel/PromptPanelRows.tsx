import { useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Badge, Button, CheckboxInput, IconButton, NumberInput, Selector, Stack, Text, TextArea, TextInput } from '@astryxdesign/core';
import { listStyles } from './prompt-list.styles';
import { translate } from '../../lib/i18n/index.ts';
import type { PromptPanelBridge, PromptPanelPipelineStep, PromptPanelPrompt, PromptPanelState } from './PromptPanel';
import { AppIcon } from '@/components/icons/AppIcon';

const INJECTION_POSITION_RELATIVE = 0;
const INJECTION_POSITION_ABSOLUTE = 1;
const ROLE_VALUES = ['system', 'user', 'assistant'] as const;

function DeleteRowButton({ label, onDelete }: { label: string; onDelete: () => void }) {
    return (
        <Stack xstyle={listStyles.field}>
            <Button
                size="sm"
                variant="ghost"
                className="red_button"
                xstyle={listStyles.menuButton}
                icon={<AppIcon name="trash-can" />}
                label={label}
                onClick={onDelete}
            />
        </Stack>
    );
}

function UncontrolledTextInput({ initialValue, onChange, onBlur, onKeyDown, ...rest }: {
    initialValue: string;
    label: string;
    controlClassName?: string;
    placeholder?: string;
    list?: string;
    onChange?: (value: string) => void;
    onBlur?: (value: string) => void;
    onKeyDown?: (event: ReactKeyboardEvent<HTMLInputElement>) => void;
}) {
    const [value, setValue] = useState(initialValue);
    return (
        <TextInput
            size="sm"
            isLabelHidden
            value={value}
            onChange={next => { setValue(next); onChange?.(next); }}
            onBlur={onBlur ? () => onBlur(value) : undefined}
            onKeyDown={onKeyDown}
            {...rest}
        />
    );
}

function UncontrolledTextArea({ initialValue, onChange, ...rest }: {
    initialValue: string;
    label: string;
    controlClassName?: string;
    rows?: number;
    placeholder?: string;
    onChange: (value: string) => void;
}) {
    const [value, setValue] = useState(initialValue);
    return (
        <TextArea
            size="sm"
            isLabelHidden
            value={value}
            onChange={next => { setValue(next); onChange(next); }}
            {...rest}
        />
    );
}

function UncontrolledNumberInput({ initialValue, min, onChange, ...rest }: {
    initialValue: number;
    label: string;
    controlClassName?: string;
    min?: number;
    onChange: (value: number) => void;
}) {
    const [value, setValue] = useState<number | null>(initialValue);
    return (
        <NumberInput
            size="sm"
            isLabelHidden
            min={min}
            value={value}
            onChange={next => { setValue(next); onChange(next ?? 0); }}
            {...rest}
        />
    );
}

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
                                icon={<AppIcon name="grip-vertical" />}
                                {...reorder.getDragHandleProps(entry.identifier, index)}
                            />
                            <CheckboxInput
                                size="sm"
                                className="prompt-panel-enabled workspace-option-check"
                                value={entry.enabled}
                                label={translate('Enable ${0}').replace('${0}', displayName)}
                                isLabelHidden
                                onChange={checked => bridge.setPromptEnabled(entry.identifier, checked)}
                            />
                            {locked ? (
                                <Stack
                                    direction="horizontal"
                                    className="prompt-panel-item-name"
                                    xstyle={[listStyles.itemName, listStyles.lockedName, !entry.enabled && listStyles.itemDisabledName]}
                                    aria-label={`${translate('Locked')} · ${translate('Placeholder')}`}
                                >
                                    <Text as="span" type="inherit" {...{ title: `${translate('Locked')} · ${translate('Placeholder')}` }}><AppIcon name="lock" /></Text>
                                    <Text as="span" className="prompt-panel-item-name-text" xstyle={listStyles.itemNameText}>{displayName}</Text>
                                </Stack>
                            ) : (
                                <Button
                                    size="sm"
                                    variant="ghost"
                                    width="100%"
                                    label={displayName}
                                    className="prompt-panel-item-name"
                                    xstyle={[listStyles.itemName, !entry.enabled && listStyles.itemDisabledName]}
                                    onClick={() => setExpandedId(expanded ? null : entry.identifier)}
                                    tooltip={translate('Expand to edit')}
                                    endContent={prompt?.role || isAbsolute ? (
                                        <Stack as="span" direction="horizontal" className="prompt-panel-item-meta" xstyle={listStyles.itemMeta}>
                                            {prompt?.role ? <Badge className="prompt-panel-badge" variant="neutral" label={roleLabels[prompt.role] ?? prompt.role} xstyle={listStyles.badge} /> : null}
                                            {isAbsolute ? <Badge className="prompt-panel-badge" variant="neutral" label={`@${translate('Depth')}`} xstyle={listStyles.badge} /> : null}
                                        </Stack>
                                    ) : undefined}
                                >
                                    <Text as="span" className="prompt-panel-item-name-text" xstyle={listStyles.itemNameText}>{displayName}</Text>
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
                                            <UncontrolledTextInput
                                                label={translate('Name')}
                                                controlClassName={`text_pole ${stylex.props(listStyles.fieldControl).className ?? ''}`}
                                                initialValue={prompt.name}
                                                key={`${entry.identifier}:name`}
                                                onChange={value => bridge.updatePrompt(entry.identifier, { name: value })}
                                            />
                                        </Stack>
                                        <Stack xstyle={listStyles.field}>
                                            <label {...stylex.props(listStyles.fieldLabel)}>{translate('Role')}</label>
                                            <Selector
                                                size="sm"
                                                label={translate('Role')}
                                                isLabelHidden
                                                controlClassName={stylex.props(listStyles.fieldControl).className}
                                                value={prompt.role ?? 'system'}
                                                options={ROLE_VALUES.map(value => ({ value, label: roleLabels[value] }))}
                                                onChange={value => bridge.updatePrompt(entry.identifier, { role: value })}
                                            />
                                        </Stack>
                                        <Stack xstyle={listStyles.field}>
                                            <Stack direction="horizontal" xstyle={listStyles.fieldHead}>
                                                <label {...stylex.props(listStyles.fieldLabel)}>{translate('Content')}</label>
                                                <IconButton
                                                    variant="ghost"
                                                    className="prompt-panel-expand"
                                                    xstyle={listStyles.expand}
                                                    label={translate('Maximize editing ${0} content').replace('${0}', prompt.name ?? entry.identifier)}
                                                    tooltip={translate('Maximize editing')}
                                                    icon={<AppIcon name="expand" />}
                                                    onClick={event => {
                                                        event.currentTarget.focus({ preventScroll: true });
                                                        onEditContent(entry.identifier, prompt.content ?? '', state.presetName);
                                                    }}
                                                />
                                            </Stack>
                                            <UncontrolledTextArea
                                                key={`${entry.identifier}:content`}
                                                controlClassName={`prompt-panel-content ${stylex.props(listStyles.content, listStyles.fieldControl).className ?? ''}`}
                                                initialValue={prompt.content ?? ''}
                                                rows={6}
                                                label={translate('${0} content').replace('${0}', prompt.name ?? entry.identifier)}
                                                onChange={value => bridge.updatePrompt(entry.identifier, { content: value })}
                                            />
                                        </Stack>
                                        <Stack xstyle={listStyles.field}>
                                            <label {...stylex.props(listStyles.fieldLabel)}>{translate('Injection position')}</label>
                                            <Selector
                                                size="sm"
                                                label={translate('Injection position')}
                                                isLabelHidden
                                                controlClassName={stylex.props(listStyles.fieldControl).className}
                                                value={String(prompt.injection_position ?? INJECTION_POSITION_RELATIVE)}
                                                options={[
                                                    { value: String(INJECTION_POSITION_RELATIVE), label: translate('Relative position') },
                                                    { value: String(INJECTION_POSITION_ABSOLUTE), label: `@${translate('Depth injection')}` },
                                                ]}
                                                onChange={value => bridge.updatePrompt(entry.identifier, { injection_position: Number(value) })}
                                            />
                                        </Stack>
                                        {isAbsolute ? (
                                            <Stack xstyle={listStyles.fieldPair}>
                                                <Stack xstyle={[listStyles.field, listStyles.fieldPairField]}>
                                                    <label {...stylex.props(listStyles.fieldLabel)}>{translate('Injection depth')}</label>
                                                    <UncontrolledNumberInput label={translate('Injection depth')} controlClassName={stylex.props(listStyles.fieldControl).className} min={0} key={`${entry.identifier}:depth`} initialValue={prompt.injection_depth ?? 4} onChange={value => bridge.updatePrompt(entry.identifier, { injection_depth: value })} />
                                                </Stack>
                                                <Stack xstyle={[listStyles.field, listStyles.fieldPairField]}>
                                                    <label {...stylex.props(listStyles.fieldLabel)}>{translate('Injection order')}</label>
                                                    <UncontrolledNumberInput label={translate('Injection order')} controlClassName={stylex.props(listStyles.fieldControl).className} key={`${entry.identifier}:order`} initialValue={prompt.injection_order ?? 100} onChange={value => bridge.updatePrompt(entry.identifier, { injection_order: value })} />
                                                </Stack>
                                            </Stack>
                                        ) : null}
                                        <Stack xstyle={[listStyles.field, listStyles.fieldChecks]}>
                                            <CheckboxInput size="sm" label={translate('System prompt')} value={Boolean(prompt.system_prompt)} onChange={checked => bridge.updatePrompt(entry.identifier, { system_prompt: checked })} />
                                            <CheckboxInput size="sm" label={translate('Forbid character overrides')} value={Boolean(prompt.forbid_overrides)} onChange={checked => bridge.updatePrompt(entry.identifier, { forbid_overrides: checked })} />
                                        </Stack>
                                        <Stack xstyle={listStyles.field}>
                                            <label {...stylex.props(listStyles.fieldLabel)} title={translate('Choose which generation types inject this prompt')}>{translate('Trigger types')}</label>
                                            <Stack className="prompt-panel-trigger-row" xstyle={listStyles.triggerRow}>
                                                {triggerOptions.map(option => (
                                                    <CheckboxInput key={option.value} size="sm" label={option.label} value={Array.isArray(prompt.injection_trigger) && prompt.injection_trigger.includes(option.value)} onChange={checked => onToggleTrigger(prompt, option.value, checked)} />
                                                ))}
                                            </Stack>
                                        </Stack>
                                        <DeleteRowButton
                                            label={translate('Delete prompt')}
                                            onDelete={() => {
                                                bridge.deletePrompt(entry.identifier);
                                                setExpandedId(null);
                                            }}
                                        />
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
                                icon={<AppIcon name="grip-vertical" />}
                                {...reorder.getDragHandleProps(step.id, index)}
                            />
                            <Text as="span" xstyle={listStyles.pipelineIndex}>{index + 1}</Text>
                            <Button
                                size="sm"
                                variant="ghost"
                                width="100%"
                                label={`${translate('Step')} ${index + 1} · ${step.tool || translate('Unnamed tool')}`}
                                className="prompt-panel-item-name"
                                xstyle={listStyles.itemName}
                                onClick={() => setExpandedStepId(expanded ? null : step.id)}
                                tooltip={`${translate('Step')} ${index + 1}`}
                                endContent={index === steps.length - 1 ? (
                                    <Stack as="span" direction="horizontal" className="prompt-panel-item-meta" xstyle={listStyles.itemMeta}>
                                        <Badge className="prompt-panel-badge" variant="neutral" label={translate('Final')} xstyle={listStyles.badge} />
                                    </Stack>
                                ) : undefined}
                            >
                                <Text as="span" className="prompt-panel-item-name-text" xstyle={listStyles.itemNameText}>{translate('Step')} {index + 1} · {step.tool || translate('Unnamed tool')}</Text>
                            </Button>
                        </Stack>
                        {expanded ? (
                            <Stack className="prompt-panel-item-editor" xstyle={listStyles.editor}>
                                <Stack xstyle={listStyles.field}>
                                    <label {...stylex.props(listStyles.fieldLabel)}>{translate('Tool name')}</label>
                                    <UncontrolledTextInput controlClassName={`prompt-panel-pipeline-tool ${stylex.props(listStyles.fieldControl, listStyles.pipelineTool).className ?? ''}`} label={translate('Tool name')} list="prompt-panel-pipeline-tools" placeholder={translate('Name of the tool binding this round must call')} key={JSON.stringify([state.presetName, index, step.id, step.tool])} initialValue={step.tool} onBlur={val => bridge.commitPipelineStepTool(index, val, { presetName: state.presetName, id: step.id, tool: step.tool })} onKeyDown={event => {
                                        if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                                            event.preventDefault();
                                            event.currentTarget.blur();
                                        }
                                    }} />
                                </Stack>
                                <Stack xstyle={listStyles.field}>
                                    <label {...stylex.props(listStyles.fieldLabel)}>{translate('Step model')}</label>
                                    <TextInput size="sm" isLabelHidden controlClassName={stylex.props(listStyles.fieldControl).className} label={translate('Step model')} {...({ list: 'prompt-panel-pipeline-models' } as Record<string, unknown>)} placeholder={translate('Use preset model')} value={step.model} onChange={value => bridge.updatePipelineStep(index, { model: value })} />
                                </Stack>
                                <Stack xstyle={listStyles.field}>
                                    <label {...stylex.props(listStyles.fieldLabel)}>{translate('Step instruction')}</label>
                                    <UncontrolledTextArea controlClassName={`prompt-panel-content prompt-panel-pipeline-instruction ${stylex.props(listStyles.content, listStyles.fieldControl).className ?? ''}`} label={translate('Step instruction')} rows={4} placeholder={translate('Instruction appended to the request for this round')} key={`${step.id}:prompt`} initialValue={step.prompt} onChange={value => bridge.updatePipelineStep(index, { prompt: value })} />
                                </Stack>
                                <DeleteRowButton
                                    label={translate('Delete step')}
                                    onDelete={() => {
                                        bridge.deletePipelineStep(index);
                                        setExpandedStepId(null);
                                    }}
                                />
                            </Stack>
                        ) : null}
                    </Stack>
                );
            })}
            {steps.length === 0 ? (
                <Stack as="li">
                    <Button size="sm" variant="ghost" xstyle={[listStyles.menuButton, listStyles.pipelineEmpty]} icon={<AppIcon name="plus" />} label={translate('Add step')} onClick={() => bridge.addPipelineStep()} />
                </Stack>
            ) : null}
        </Stack>
    );
}
