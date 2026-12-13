import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import * as stylex from '@stylexjs/stylex';
import { listStyles } from './prompt-list.styles';
import { ContractIconButton } from '../contract/ContractIconButton';
import { translate, useTranslated } from '@/compat/i18n.js';

export interface PromptPanelPrompt {
    identifier: string;
    name: string;
    role: string | null;
    content: string;
    marker: boolean;
    system_prompt: boolean;
    forbid_overrides: boolean;
    injection_position: number;
    injection_depth: number | null;
    injection_order: number | null;
    injection_trigger: string[];
}

export interface PromptPanelOrderEntry {
    identifier: string;
    enabled: boolean;
}

export interface PromptPanelPipelineStep {
    id: string;
    /** Binding tool name invoked this round ('' = draft row). */
    tool: string;
    /** Per-round instruction appended to the request tail. */
    prompt: string;
    model: string;
}

export interface PromptPanelState {
    promptsById: Record<string, PromptPanelPrompt>;
    order: PromptPanelOrderEntry[];
    tokenCounts: Record<string, number | null>;
    presetDirty: boolean;
    presetName?: string;
    /**
     * Trigger tags for the runnable reply-pipeline steps of the active preset
     * (e.g. 'pipeline:review'). Rendered as extra checkboxes in the trigger row.
     */
    pipelineTriggerTags?: string[];
    /** Reply-pipeline rows: order is execution order, last row is the final step. */
    pipeline?: { enabled: boolean; steps: PromptPanelPipelineStep[] };
    pipelineModelNames?: string[];
    /** Enabled non-stealth binding names — suggestions for the tool field. */
    bindingToolNames?: string[];
}

export interface PromptPanelBridge {
    subscribe(listener: () => void): () => void;
    getState(): PromptPanelState;
    setPromptEnabled(identifier: string, enabled: boolean): void;
    movePrompt(identifier: string, targetIndex: number): void;
    updatePrompt(identifier: string, patch: Partial<PromptPanelPrompt>, expected?: { presetName?: string }): void;
    addPrompt(): string | null;
    deletePrompt(identifier: string): void;
    setPipelineEnabled(enabled: boolean): void;
    addPipelineStep(): void;
    updatePipelineStep(index: number, patch: Partial<PromptPanelPipelineStep>): void;
    commitPipelineStepTool(index: number, name: string, expected: { presetName?: string; id: string; tool: string }): void;
    deletePipelineStep(index: number): void;
    movePipelineStep(index: number, targetIndex: number): void;
    /**
     * Opens the prompt-inspector overlay (request-level preview of the next
     * send). Owned by the legacy shell; React only triggers it.
     */
    openPromptInspector?(): void;
}

const ROLE_VALUES = ['system', 'user', 'assistant'] as const;
const EMPTY_PIPELINE_STEPS: readonly PromptPanelPipelineStep[] = [];
const promptOrderId = (entry: PromptPanelOrderEntry) => entry.identifier;
const pipelineStepId = (step: PromptPanelPipelineStep) => step.id;

/**
 * Compact "+新增" button rendered next to the prompt manager section header.
 * New entries land at the end of the order list; PromptManagerList
 * auto-expands whichever identifier appears for the first time.
 */
export function PromptManagerAddButton({ bridge }: { bridge: PromptPanelBridge }) {
    useTranslated('');
    return (
        <button
            type="button"
            className={`menu_button prompt-panel-add-btn ${stylex.props(listStyles.headerButton).className ?? ''}`}
            title={translate('New prompt')}
            onClick={() => bridge.addPrompt()}
        >
            <i className="fa-solid fa-plus" aria-hidden="true" /> {translate('新增')}
        </button>
    );
}

/**
 * "View Prompt" header action — opens the prompt-inspector overlay showing
 * the request body the next send would produce (unsent preview).
 */
export function PromptInspectorButton({ bridge }: { bridge: PromptPanelBridge }) {
    useTranslated('');
    return (
        <button
            type="button"
            className={`menu_button prompt-panel-add-btn ${stylex.props(listStyles.headerButton).className ?? ''}`}
            title={translate('Preview the request that would be sent to the AI (nothing is sent)')}
            onClick={() => bridge.openPromptInspector?.()}
        >
            <i className="fa-solid fa-eye" aria-hidden="true" /> {translate('View Prompt')}
        </button>
    );
}

const INJECTION_POSITION_RELATIVE = 0;
const INJECTION_POSITION_ABSOLUTE = 1;

const TRIGGER_VALUES = ['all', 'normal'] as const;

interface RowReorderDrag {
    id: string;
    targetId: string | null;
    before: boolean;
    targetIndex: number;
}

/**
 * Shared pointer/keyboard reorder for the prompt list's row lists (prompts
 * and pipeline steps share the same drag-handle + drop-indicator UX). Row
 * elements must carry `data-[idDataKey]` and sit inside the returned
 * `containerRef` element; the drop indicator styles itself through the
 * consumer-rendered `data-drop-position` attribute.
 */
function useRowReorder<T>({ entries, getId, onMove, rowSelector, idDataKey }: {
    /** Ordered entries — also the "order settled" signal (reference change → cancel drag + refocus handle). */
    entries: readonly T[];
    getId: (entry: T) => string;
    onMove: (id: string, targetIndex: number) => void;
    rowSelector: string;
    idDataKey: string;
}) {
    const containerRef = useRef<HTMLUListElement>(null);
    const pointerRef = useRef<{ id: string; pointerId: number; startX: number; startY: number; x: number; y: number; active: boolean } | null>(null);
    const keyboardFocusRef = useRef<HTMLButtonElement | null>(null);
    const [drag, setDrag] = useState<RowReorderDrag | null>(null);
    const [observedEntries, setObservedEntries] = useState(entries);

    const cancelDrag = useCallback(() => {
        pointerRef.current = null;
        setDrag(null);
    }, []);

    const updateDragTarget = useCallback(() => {
        const pointer = pointerRef.current;
        const list = containerRef.current;
        if (!pointer?.active || !list) return;
        const bounds = list.getBoundingClientRect();
        const viewport = list.closest<HTMLElement>('.scrollableInner')?.getBoundingClientRect() ?? bounds;
        if (pointer.x < Math.max(bounds.left, viewport.left) || pointer.x > Math.min(bounds.right, viewport.right) || pointer.y < Math.max(bounds.top, viewport.top) || pointer.y > Math.min(bounds.bottom, viewport.bottom)) {
            setDrag(null);
            return;
        }
        const rows = Array.from(list.querySelectorAll<HTMLElement>(rowSelector));
        const target = rows.find(row => pointer.y <= row.getBoundingClientRect().bottom) ?? rows.at(-1);
        if (!target) return;
        // An expanded editor can be much taller than its header. Dropping on
        // the lower half of the header must still mean after that row.
        const rect = target.querySelector<HTMLElement>('.prompt-panel-item-row')?.getBoundingClientRect() ?? target.getBoundingClientRect();
        const before = pointer.y < rect.top + rect.height / 2;
        const targetId = (target.dataset as Record<string, string | undefined>)[idDataKey]!;
        const ids = entries.map(getId);
        const sourceIndex = ids.findIndex(id => id === pointer.id);
        const insertionIndex = ids.findIndex(id => id === targetId) + (before ? 0 : 1);
        const targetIndex = insertionIndex - (sourceIndex < insertionIndex ? 1 : 0);
        const next = { id: pointer.id, targetId, before, targetIndex };
        setDrag(current => current?.targetId === targetId && current.before === before && current.targetIndex === targetIndex ? current : next);
        return next;
    }, [entries, getId, idDataKey, rowSelector]);

    const handlePointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
        const pointer = pointerRef.current;
        if (!pointer || pointer.pointerId !== event.pointerId) return;
        pointer.x = event.clientX;
        pointer.y = event.clientY;
        pointer.active ||= Math.hypot(pointer.x - pointer.startX, pointer.y - pointer.startY) > 4;
        updateDragTarget();
    };

    const getDragHandleProps = (id: string, index: number) => ({
        onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => {
            if (!event.isPrimary || event.button !== 0) return;
            event.preventDefault();
            event.currentTarget.focus({ preventScroll: true });
            event.currentTarget.setPointerCapture(event.pointerId);
            pointerRef.current = { id, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, active: false };
        },
        onPointerMove: handlePointerMove,
        onPointerUp: (event: ReactPointerEvent<HTMLButtonElement>) => {
            const pointer = pointerRef.current;
            if (!pointer || pointer.pointerId !== event.pointerId) return;
            pointer.x = event.clientX;
            pointer.y = event.clientY;
            const destination = updateDragTarget();
            if (destination) onMove(id, destination.targetIndex);
            cancelDrag();
        },
        onPointerCancel: cancelDrag,
        onLostPointerCapture: cancelDrag,
        onKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => {
            if (event.key === 'Escape') cancelDrag();
            if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
            event.preventDefault();
            cancelDrag();
            const targetIndex = index + (event.key === 'ArrowUp' ? -1 : 1);
            if (targetIndex < 0 || targetIndex >= entries.length) return;
            keyboardFocusRef.current = event.currentTarget;
            onMove(id, targetIndex);
        },
    });

    // A completed move changes `entries` — release the drag and put focus
    // back on the handle that initiated a keyboard move.
    if (observedEntries !== entries) {
        setObservedEntries(entries);
        setDrag(null);
    }
    useEffect(() => {
        pointerRef.current = null;
        keyboardFocusRef.current?.focus({ preventScroll: true });
        keyboardFocusRef.current = null;
    }, [entries]);

    // Escape cancels a live drag; a rAF loop auto-scrolls the panel while the
    // pointer hovers near the list edges.
    useEffect(() => {
        if (!drag?.id) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') cancelDrag();
        };
        const scroller = containerRef.current?.closest<HTMLElement>('.scrollableInner');
        let frame: number;
        const scroll = () => {
            const pointer = pointerRef.current;
            if (pointer && scroller) {
                const rect = scroller.getBoundingClientRect();
                if (pointer.x >= rect.left && pointer.x <= rect.right) {
                    const delta = pointer.y < rect.top + 32 ? -8 : pointer.y > rect.bottom - 32 ? 8 : 0;
                    if (delta) {
                        scroller.scrollBy(0, delta);
                        updateDragTarget();
                    }
                }
            }
            frame = requestAnimationFrame(scroll);
        };
        frame = requestAnimationFrame(scroll);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            cancelAnimationFrame(frame);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [drag?.id, cancelDrag, updateDragTarget]);

    return { containerRef, drag, getDragHandleProps };
}

/**
 * Prompt Manager list inside the left prompt panel — rendered into the legacy
 * #completion_prompt_manager container. Preset and advanced sections come from AiConfigPanel
 * legacy IDs; this component only owns prompt ordering, enablement, and field editing.
 * All state comes from the legacy bridge (__emberDeskPromptPanelBridge); no local copy.
 */
export function PromptManagerList({ bridge }: { bridge: PromptPanelBridge }) {
    useTranslated('');
    const roleLabels: Record<string, string> = { system: translate('System'), user: translate('User'), assistant: translate('Assistant') };
    const state = useSyncExternalStore(
        listener => bridge.subscribe(listener),
        () => bridge.getState(),
        () => bridge.getState(),
    );
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const [expandedStepId, setExpandedStepId] = useState<string | null>(null);
    const [contentPopup, setContentPopup] = useState<{ id: string; draft: string; presetName?: string } | null>(null);
    const knownIdsRef = useRef<Set<string> | null>(null);
    const knownStepIdsRef = useRef<Set<string> | null>(null);
    const menuButtonStyle = stylex.props(listStyles.menuButton).className ?? '';

    const [contentPopupPreset, setContentPopupPreset] = useState(state.presetName);
    if (contentPopupPreset !== state.presetName) {
        setContentPopupPreset(state.presetName);
        setContentPopup(null);
    }

    const promptReorder = useRowReorder({
        entries: state.order,
        getId: promptOrderId,
        onMove: (id, targetIndex) => bridge.movePrompt(id, targetIndex),
        rowSelector: '.prompt-panel-item',
        idDataKey: 'promptIdentifier',
    });
    const pipelineSteps = state.pipeline?.steps ?? EMPTY_PIPELINE_STEPS;
    const stepReorder = useRowReorder({
        entries: pipelineSteps,
        getId: pipelineStepId,
        onMove: (id, targetIndex) => {
            const index = pipelineSteps.findIndex(step => step.id === id);
            if (index >= 0) bridge.movePipelineStep(index, targetIndex);
        },
        rowSelector: '.prompt-panel-item',
        idDataKey: 'stepId',
    });

    const contentDialog = useRef<HTMLDialogElement>(null);
    const editingContent = contentPopup !== null && contentPopup.presetName === state.presetName;
    useLayoutEffect(() => {
        const dialog = contentDialog.current;
        if (!editingContent || !dialog) return;
        dialog.showModal();
        dialog.querySelector('textarea')?.focus();
        return () => dialog.close();
    }, [editingContent]);

    const toggleTrigger = (prompt: PromptPanelPrompt, trigger: string, on: boolean) => {
        const current = Array.isArray(prompt.injection_trigger) ? prompt.injection_trigger : [];
        let next = on ? [...new Set([...current, trigger])] : current.filter(item => item !== trigger);
        if (trigger === 'all' && !on && !next.length) {
            next = ['normal'];
        }
        bridge.updatePrompt(prompt.identifier, { injection_trigger: next });
    };

    // Pipeline step tags ('pipeline:analyze') become per-round checkboxes
    // alongside the static all/normal options.
    const triggerOptions = [
        ...TRIGGER_VALUES.map(value => ({ value, label: translate(value === 'all' ? 'All' : 'Regular') })),
        ...(state.pipelineTriggerTags ?? []).map(tag => ({
            value: tag,
            label: translate('Pipeline ${0}').replace('${0}', tag.replace('pipeline:', '')),
        })),
    ];

    // Auto-expand the entry that a header/toolbar "New" click just appended.
    useEffect(() => {
        const ids = new Set(state.order.map(entry => entry.identifier));
        if (knownIdsRef.current) {
            for (const id of ids) {
                if (!knownIdsRef.current.has(id)) {
                    setExpandedId(id);
                }
            }
        }
        knownIdsRef.current = ids;
    }, [state.order]);

    // Auto-expand a freshly added pipeline step so its fields are ready to edit.
    useEffect(() => {
        const ids = new Set(pipelineSteps.map(step => step.id));
        const previous = knownStepIdsRef.current;
        if (previous) {
            for (const id of ids) {
                if (!previous.has(id)) setExpandedStepId(id);
            }
        }
        knownStepIdsRef.current = ids;
    }, [pipelineSteps]);

    return (
        <div className={`prompt-panel-root ${stylex.props(listStyles.root).className ?? ''}`}>
            <ul ref={promptReorder.containerRef} className={`prompt-panel-list ${stylex.props(listStyles.list).className}`} aria-label={translate('Prompt order')}>
                <li role="presentation" className={`prompt-panel-list-head ${stylex.props(listStyles.row, listStyles.header).className}`}>
                    <span className={`prompt-panel-head-name ${stylex.props(listStyles.headerName).className}`}>{translate('Name')}</span>
                    <span className={`prompt-panel-head-tokens ${stylex.props(listStyles.headerTokens).className}`}>Tokens</span>
                </li>
                {state.order.map((entry, index) => {
                    const prompt = state.promptsById[entry.identifier];
                    const locked = Boolean(prompt?.marker);
                    const expanded = !locked && expandedId === entry.identifier;
                    const isAbsolute = (prompt?.injection_position ?? 0) === INJECTION_POSITION_ABSOLUTE;
                    return (
                        <li
                            key={`${state.presetName ?? ''}:${entry.identifier}`}
                            className={`prompt-panel-item${entry.enabled ? '' : ' prompt-panel-item-disabled'}${expanded ? ' prompt-panel-item-expanded' : ''}${promptReorder.drag?.id === entry.identifier ? ' prompt-panel-item-dragging' : ''} ${stylex.props(listStyles.item, locked && listStyles.lockedItem, expanded && listStyles.itemExpanded, promptReorder.drag?.id === entry.identifier && listStyles.itemDragging, promptReorder.drag?.targetId === entry.identifier && promptReorder.drag.targetIndex !== index && (promptReorder.drag.before ? listStyles.dropBefore : listStyles.dropAfter)).className ?? ''}`}
                            data-prompt-identifier={entry.identifier}
                            data-drop-position={promptReorder.drag?.targetId === entry.identifier && promptReorder.drag.targetIndex !== index ? (promptReorder.drag.before ? 'before' : 'after') : undefined}
                        >
                            <div className={`prompt-panel-item-row ${stylex.props(listStyles.row).className}`}>
                                <button
                                    type="button"
                                    className={`prompt-panel-drag-handle ${stylex.props(listStyles.dragHandle, !entry.enabled && listStyles.itemDisabledHandle).className ?? ''}`}
                                    aria-label={translate('Drag to reorder ${0}').replace('${0}', prompt?.name ?? entry.identifier)}
                                    title={translate('Drag to reorder, or use the up and down arrow keys')}
                                    {...promptReorder.getDragHandleProps(entry.identifier, index)}
                                >
                                    <i className="fa-solid fa-grip-vertical" aria-hidden="true" />
                                </button>
                                <input
                                    type="checkbox"
                                    className="prompt-panel-enabled workspace-option-check"
                                    checked={entry.enabled}
                                    aria-label={translate('Enable ${0}').replace('${0}', prompt?.name ?? entry.identifier)}
                                    onChange={event => bridge.setPromptEnabled(entry.identifier, event.target.checked)}
                                />
                                {locked ? (
                                    <div
                                        className={`prompt-panel-item-name ${stylex.props(listStyles.itemName, listStyles.lockedName, !entry.enabled && listStyles.itemDisabledName).className ?? ''}`}
                                        title={`${translate('Locked')} · ${translate('Placeholder')}`}
                                    >
                                        <i className="fa-solid fa-lock" aria-hidden="true" />
                                        <span className={`prompt-panel-item-name-text ${stylex.props(listStyles.itemNameText).className ?? ''}`}>{prompt?.name ?? entry.identifier}</span>

                                    </div>
                                ) : (
                                <button
                                    type="button"
                                    className={`prompt-panel-item-name ${stylex.props(listStyles.itemName, !entry.enabled && listStyles.itemDisabledName).className ?? ''}`}
                                    onClick={() => setExpandedId(expanded ? null : entry.identifier)}
                                    title={translate('Expand to edit')}
                                >
                                    <span className={`prompt-panel-item-name-text ${stylex.props(listStyles.itemNameText).className ?? ''}`}>{prompt?.name ?? entry.identifier}</span>
                                    <span className={`prompt-panel-item-meta ${stylex.props(listStyles.itemMeta).className ?? ''}`}>
                                        {prompt?.role ? <span className={`prompt-panel-badge ${stylex.props(listStyles.badge).className ?? ''}`}>{roleLabels[prompt.role] ?? prompt.role}</span> : null}
                                        {isAbsolute ? <span className={`prompt-panel-badge ${stylex.props(listStyles.badge).className ?? ''}`}>@{translate('Depth')}</span> : null}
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
                                                            setContentPopup({ id: entry.identifier, draft: prompt.content ?? '', presetName: state.presetName });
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
                                                        <input
                                                            type="number"
                                                            className={`text_pole ${stylex.props(listStyles.fieldControl).className ?? ''}`}
                                                            min={0}
                                                            key={`${entry.identifier}:depth`}
                                                            defaultValue={prompt.injection_depth ?? 4}
                                                            onChange={event => bridge.updatePrompt(entry.identifier, { injection_depth: Number(event.target.value) })}
                                                        />
                                                    </div>
                                                    <div className={`prompt-panel-field ${stylex.props(listStyles.field, listStyles.fieldPairField).className ?? ''}`}>
                                                        <label className={`prompt-panel-field-label ${stylex.props(listStyles.fieldLabel).className ?? ''}`}>{translate('Injection order')}</label>
                                                        <input
                                                            type="number"
                                                            className={`text_pole ${stylex.props(listStyles.fieldControl).className ?? ''}`}
                                                            key={`${entry.identifier}:order`}
                                                            defaultValue={prompt.injection_order ?? 100}
                                                            onChange={event => bridge.updatePrompt(entry.identifier, { injection_order: Number(event.target.value) })}
                                                        />
                                                    </div>
                                                </div>
                                            ) : null}
                                            <div className={`prompt-panel-field prompt-panel-field-checks ${stylex.props(listStyles.field, listStyles.fieldChecks).className ?? ''}`}>
                                                <label className="checkbox_label">
                                                    <input
                                                        type="checkbox"
                                                        checked={Boolean(prompt.system_prompt)}
                                                        onChange={event => bridge.updatePrompt(entry.identifier, { system_prompt: event.target.checked })}
                                                    />
                                                    <span>{translate('System prompt')}</span>
                                                </label>
                                                <label className="checkbox_label">
                                                    <input
                                                        type="checkbox"
                                                        checked={Boolean(prompt.forbid_overrides)}
                                                        onChange={event => bridge.updatePrompt(entry.identifier, { forbid_overrides: event.target.checked })}
                                                    />
                                                    <span>{translate('Forbid character overrides')}</span>
                                                </label>
                                            </div>
                                            <div className={`prompt-panel-field ${stylex.props(listStyles.field).className ?? ''}`}>
                                                <label className={`prompt-panel-field-label ${stylex.props(listStyles.fieldLabel).className ?? ''}`} title={translate('Choose which generation types inject this prompt')}>{translate('Trigger types')}</label>
                                                <div className={`prompt-panel-trigger-row ${stylex.props(listStyles.triggerRow).className ?? ''}`}>
                                                    {triggerOptions.map(option => (
                                                        <label key={option.value} className="checkbox_label">
                                                            <input
                                                                type="checkbox"
                                                                checked={Array.isArray(prompt.injection_trigger) && prompt.injection_trigger.includes(option.value)}
                                                                onChange={event => toggleTrigger(prompt, option.value, event.target.checked)}
                                                            />
                                                            <span>{option.label}</span>
                                                        </label>
                                                    ))}
                                                </div>
                                            </div>
                                            <div className={`prompt-panel-field ${stylex.props(listStyles.field).className ?? ''}`}>
                                                <button
                                                    type="button"
                                                    className={`menu_button red_button ${menuButtonStyle}`}
                                                    onClick={() => {
                                                        bridge.deletePrompt(entry.identifier);
                                                        setExpandedId(null);
                                                    }}
                                                >
                                                    <i className="fa-solid fa-trash-can" aria-hidden="true" /> {translate('Delete prompt')}
                                                </button>
                                            </div>
                                        </>
                                    ) : (
                                        <div className={`prompt-panel-marker-note ${stylex.props(listStyles.note).className ?? ''}`}>{translate('The prompt referenced by this order entry no longer exists.')}</div>
                                    )}
                                </div>
                            ) : null}
                        </li>
                    );
                })}
                {state.order.length === 0 ? (
                    <li className={`prompt-panel-empty ${stylex.props(listStyles.note).className ?? ''}`}>{translate('No prompt order data yet')}</li>
                ) : null}
            </ul>
            <div className={`prompt-panel-pipeline ${stylex.props(listStyles.pipeline).className ?? ''}`}>
                <datalist id="prompt-panel-pipeline-models">
                    {(state.pipelineModelNames ?? []).map(name => <option key={name} value={name}>{name}</option>)}
                </datalist>
                <div className={`prompt-panel-pipeline-head ${stylex.props(listStyles.pipelineHead).className ?? ''}`}>
                    <span className={`prompt-panel-field-label ${stylex.props(listStyles.fieldLabel, listStyles.pipelineHeadLabel).className ?? ''}`}>{translate('Reply pipeline')}</span>

                    {state.pipeline?.enabled && pipelineSteps.length > 0 && <button type="button" className={`menu_button ${menuButtonStyle}`} onClick={() => bridge.addPipelineStep()} title={translate('Add a tool round')}>
                        <i className="fa-solid fa-plus" aria-hidden="true" /> {translate('Step')}
                    </button>}
                    <input
                        type="checkbox"
                        className="workspace-module-toggle"
                        aria-label={translate('Reply pipeline')}
                        checked={state.pipeline?.enabled ?? false}
                        onChange={event => bridge.setPipelineEnabled(event.target.checked)}
                    />
                </div>
                {state.pipeline?.enabled && <ul ref={stepReorder.containerRef} className={`prompt-panel-list ${stylex.props(listStyles.list).className}`} aria-label={translate('Pipeline step order')}>
                    {pipelineSteps.map((step, index, steps) => {
                        const expanded = expandedStepId === step.id;
                        return (
                            <li
                                key={step.id}
                                className={`prompt-panel-item${expanded ? ' prompt-panel-item-expanded' : ''}${stepReorder.drag?.id === step.id ? ' prompt-panel-item-dragging' : ''} ${stylex.props(listStyles.item, expanded && listStyles.itemExpanded, stepReorder.drag?.id === step.id && listStyles.itemDragging, stepReorder.drag?.targetId === step.id && stepReorder.drag.targetIndex !== index && (stepReorder.drag.before ? listStyles.dropBefore : listStyles.dropAfter)).className ?? ''}`}
                                data-step-id={step.id}
                                data-drop-position={stepReorder.drag?.targetId === step.id && stepReorder.drag.targetIndex !== index ? (stepReorder.drag.before ? 'before' : 'after') : undefined}
                            >
                                <div className={`prompt-panel-item-row prompt-panel-pipeline-item-row ${stylex.props(listStyles.row, listStyles.pipelineRow).className}`}>
                                    <button
                                        type="button"
                                        className={`prompt-panel-drag-handle ${stylex.props(listStyles.dragHandle).className ?? ''}`}
                                        aria-label={translate('Drag to reorder ${0}').replace('${0}', step.tool || translate('Step ${0}').replace('${0}', String(index + 1)))}
                                        title={translate('Drag to reorder, or use the up and down arrow keys')}
                                        {...stepReorder.getDragHandleProps(step.id, index)}
                                    >
                                        <i className="fa-solid fa-grip-vertical" aria-hidden="true" />
                                    </button>
                                    <span className={`prompt-panel-pipeline-index ${stylex.props(listStyles.pipelineIndex).className ?? ''}`}>{index + 1}</span>
                                    <button
                                        type="button"
                                        className={`prompt-panel-item-name ${stylex.props(listStyles.itemName).className ?? ''}`}
                                        onClick={() => setExpandedStepId(expanded ? null : step.id)}
                                        title={`${translate('Step')} ${index + 1}`}
                                    >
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
                                            <input
                                                type="text"
                                                className={`text_pole prompt-panel-pipeline-tool ${stylex.props(listStyles.fieldControl, listStyles.pipelineTool).className ?? ''}`}
                                                aria-label={translate('Tool name')}
                                                list="prompt-panel-pipeline-tools"
                                                placeholder={translate('Name of the tool binding this round must call')}
                                                key={JSON.stringify([state.presetName, index, step.id, step.tool])}
                                                defaultValue={step.tool}
                                                onBlur={event => bridge.commitPipelineStepTool(index, event.currentTarget.value, {
                                                    presetName: state.presetName, id: step.id, tool: step.tool,
                                                })}
                                                onKeyDown={event => {
                                                    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                                                        event.preventDefault();
                                                        event.currentTarget.blur();
                                                    }
                                                }}
                                            />
                                        </div>
                                        <div className={`prompt-panel-field ${stylex.props(listStyles.field).className ?? ''}`}>
                                            <label className={`prompt-panel-field-label ${stylex.props(listStyles.fieldLabel).className ?? ''}`}>{translate('Step model')}</label>
                                            <input
                                                type="text"
                                                className={`text_pole ${stylex.props(listStyles.fieldControl).className ?? ''}`}
                                                aria-label={translate('Step model')}
                                                list="prompt-panel-pipeline-models"
                                                placeholder={translate('Use preset model')}
                                                value={step.model}
                                                onChange={event => bridge.updatePipelineStep(index, { model: event.target.value })}
                                            />
                                        </div>
                                        <div className={`prompt-panel-field ${stylex.props(listStyles.field).className ?? ''}`}>
                                            <label className={`prompt-panel-field-label ${stylex.props(listStyles.fieldLabel).className ?? ''}`}>{translate('Step instruction')}</label>
                                            <textarea
                                                className={`text_pole prompt-panel-content prompt-panel-pipeline-instruction ${stylex.props(listStyles.content, listStyles.fieldControl).className ?? ''}`}
                                                aria-label={translate('Step instruction')}
                                                rows={4}
                                                placeholder={translate('Instruction appended to the request for this round')}
                                                key={`${step.id}:prompt`}
                                                defaultValue={step.prompt}
                                                onChange={event => bridge.updatePipelineStep(index, { prompt: event.target.value })}
                                            />
                                        </div>
                                        <div className={`prompt-panel-field ${stylex.props(listStyles.field).className ?? ''}`}>
                                            <button
                                                type="button"
                                                className={`menu_button red_button ${menuButtonStyle}`}
                                                onClick={() => {
                                                    bridge.deletePipelineStep(index);
                                                    setExpandedStepId(null);
                                                }}
                                            >
                                                <i className="fa-solid fa-trash-can" aria-hidden="true" /> {translate('Delete step')}
                                            </button>
                                        </div>
                                    </div>
                                ) : null}
                            </li>
                        );
                    })}
                    {pipelineSteps.length === 0 ? (
                        <li><button type="button" {...stylex.props(listStyles.menuButton, listStyles.pipelineEmpty)} onClick={() => bridge.addPipelineStep()}>
                            <i className="fa-solid fa-plus" aria-hidden="true" /> {translate('Add step')}
                        </button></li>
                    ) : null}
                </ul>}
                <datalist id="prompt-panel-pipeline-tools">
                    {(state.bindingToolNames ?? []).map(name => <option key={name} value={name}>{name}</option>)}
                </datalist>
            </div>
            {editingContent ? createPortal(
                <dialog ref={contentDialog}
                    className={`prompt-content-overlay ${stylex.props(listStyles.overlay).className ?? ''}`}
                    onClose={() => setContentPopup(null)}
                    onClickCapture={event => { if (event.target === event.currentTarget) setContentPopup(null); }}
                    aria-label={translate('Edit ${0} content').replace('${0}', state.promptsById[contentPopup.id]?.name ?? contentPopup.id)}
                >
                    <div className={`prompt-content-modal ${stylex.props(listStyles.modal).className ?? ''}`}>
                        <div className={`prompt-content-modal-head ${stylex.props(listStyles.modalHead).className ?? ''}`}>
                            <span className={`prompt-content-modal-title ${stylex.props(listStyles.modalTitle).className ?? ''}`}>{state.promptsById[contentPopup.id]?.name ?? contentPopup.id} — {translate('Content')}</span>
                            <ContractIconButton
                                className="right_menu_button"
                                label={translate('Close')}
                                nativeTitle
                                title={translate('Close')}
                                icon={<i className="fa-solid fa-xmark" aria-hidden="true" />}
                                onClick={() => setContentPopup(null)}
                            />
                        </div>
                        <textarea
                            className={`text_pole prompt-content-modal-textarea ${stylex.props(listStyles.modalTextarea).className ?? ''}`}
                            value={contentPopup.draft}
                            aria-label={translate('Edit ${0} content').replace('${0}', state.promptsById[contentPopup.id]?.name ?? contentPopup.id)}
                            onChange={event => setContentPopup({ ...contentPopup, draft: event.target.value })}
                        />
                        <div className={`prompt-content-modal-foot ${stylex.props(listStyles.modalFoot).className ?? ''}`}>
                            <button
                                type="button"
                                className={`menu_button ${stylex.props(listStyles.menuButton, listStyles.primaryButton).className ?? ''}`}
                                onClick={() => {
                                    bridge.updatePrompt(contentPopup.id, { content: contentPopup.draft }, { presetName: contentPopup.presetName });
                                    setContentPopup(null);
                                }}
                            >
                                {translate('Save')}
                            </button>
                            <button type="button" className={`menu_button ${menuButtonStyle}`} onClick={() => setContentPopup(null)}>
                                {translate('Cancel')}
                            </button>
                        </div>
                    </div>
                </dialog>,
                document.body,
            ) : null}
        </div>
    );
}
