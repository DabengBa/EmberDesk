import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import * as stylex from '@stylexjs/stylex';
import { listStyles } from './prompt-list.styles';
import { ContractIconButton } from '../contract/ContractIconButton';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { PipelineStepRows, PromptOrderRows, type RowReorder } from './PromptPanelRows';
// Row geometry contract: listStyles.row + pipelineRow and the model input binding are owned by this panel.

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

interface PromptPanelOrderEntry {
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

    const promptReorder: RowReorder = useRowReorder({
        entries: state.order,
        getId: promptOrderId,
        onMove: (id, targetIndex) => bridge.movePrompt(id, targetIndex),
        rowSelector: '.prompt-panel-item',
        idDataKey: 'promptIdentifier',
    });
    const pipelineSteps = state.pipeline?.steps ?? EMPTY_PIPELINE_STEPS;
    const stepReorder: RowReorder = useRowReorder({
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
            <PromptOrderRows bridge={bridge} state={state} expandedId={expandedId} setExpandedId={setExpandedId} reorder={promptReorder} roleLabels={roleLabels} triggerOptions={triggerOptions} onToggleTrigger={toggleTrigger} onEditContent={(id, draft, presetName) => setContentPopup({ id, draft, presetName })} />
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
                <PipelineStepRows bridge={bridge} steps={pipelineSteps} enabled={Boolean(state.pipeline?.enabled)} expandedStepId={expandedStepId} setExpandedStepId={setExpandedStepId} reorder={stepReorder} state={state} menuButtonStyle={menuButtonStyle} />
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
