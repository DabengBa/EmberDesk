import { Button, CheckboxInput, Dialog, IconButton, Stack, Text, TextArea } from '@astryxdesign/core';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useHotkey } from '@tanstack/react-hotkeys';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import * as stylex from '@stylexjs/stylex';
import { listStyles } from './prompt-list.styles';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { PipelineStepRows, PromptOrderRows, type RowReorder } from './PromptPanelRows';
import { AppIcon } from '@/components/icons/AppIcon';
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
    subscribe: (listener: () => void) => () => void;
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

function PromptHeaderActionButton({ tooltip, icon, label, onClick }: { tooltip: string; icon: string; label: string; onClick: () => void }) {
    return (
        <Button
            size="sm"
            variant="ghost"
            className="prompt-panel-add-btn"
            xstyle={listStyles.headerButton}
            tooltip={translate(tooltip)}
            icon={<AppIcon name={icon} />}
            label={translate(label)}
            onClick={onClick}
        />
    );
}

/**
 * Compact "+新增" button rendered next to the prompt manager section header.
 * New entries land at the end of the order list; PromptManagerList
 * auto-expands whichever identifier appears for the first time.
 */
export function PromptManagerAddButton({ bridge }: { bridge: PromptPanelBridge }) {
    useTranslated('');
    return <PromptHeaderActionButton tooltip="New prompt" icon="plus" label="新增" onClick={() => bridge.addPrompt()} />;
}

/**
 * "View Prompt" header action — opens the prompt-inspector overlay showing
 * the request body the next send would produce (unsent preview).
 */
export function PromptInspectorButton({ bridge }: { bridge: PromptPanelBridge }) {
    useTranslated('');
    return <PromptHeaderActionButton tooltip="Preview the request that would be sent to the AI (nothing is sent)" icon="eye" label="View Prompt" onClick={() => bridge.openPromptInspector?.()} />;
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
    useHotkey('Escape', cancelDrag, { enabled: Boolean(drag?.id), ignoreInputs: false });

    useEffect(() => {
        if (!drag?.id) return;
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
        return () => {
            cancelAnimationFrame(frame);
        };
    }, [drag?.id, updateDragTarget]);

    return { containerRef, drag, getDragHandleProps };
}

function PromptContentModal({
    contentDialog,
    promptName,
    draft,
    onDraftChange,
    onSave,
    onClose,
}: {
    contentDialog: React.RefObject<HTMLDialogElement | null>;
    promptName: string;
    draft: string;
    onDraftChange: (value: string) => void;
    onSave: () => void;
    onClose: () => void;
}) {
    const ariaLabel = translate('Edit ${0} content').replace('${0}', promptName);
    return createPortal(
        <Dialog
            isOpen
            onOpenChange={open => { if (!open) onClose(); }}
            padding={0}
            width="auto"
            ref={contentDialog}
            {...stylex.props(listStyles.overlay)}
            aria-label={ariaLabel}
        >
            <Stack className="prompt-content-modal" xstyle={listStyles.modal}>
                <Stack direction="horizontal" xstyle={listStyles.modalHead}>
                    <Text as="span" xstyle={listStyles.modalTitle}>{promptName} — {translate('Content')}</Text>
                    <IconButton
                        variant="ghost"
                        className="right_menu_button"
                        label={translate('Close')}
                        tooltip={translate('Close')}
                        icon={<AppIcon name="xmark" />}
                        onClick={onClose}
                    />
                </Stack>
                <Stack xstyle={listStyles.modalBody}>
                    <TextArea
                        size="sm"
                        label={ariaLabel}
                        isLabelHidden
                        value={draft}
                        aria-label={ariaLabel}
                        onChange={onDraftChange}
                        controlXstyle={listStyles.modalTextarea}
                    />
                </Stack>
                <Stack direction="horizontal" className="prompt-content-modal-foot" xstyle={listStyles.modalFoot}>
                    <Button
                        size="sm"
                        variant="ghost"
                        xstyle={[listStyles.menuButton, listStyles.primaryButton]}
                        label={translate('Save')}
                        onClick={onSave}
                    />
                    <Button
                        size="sm"
                        variant="ghost"
                        xstyle={listStyles.menuButton}
                        label={translate('Cancel')}
                        onClick={onClose}
                    />
                </Stack>
            </Stack>
        </Dialog>,
        document.body,
    );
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
        dialog.querySelector('textarea')?.focus();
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
        <Stack xstyle={listStyles.root}>
            <PromptOrderRows bridge={bridge} state={state} expandedId={expandedId} setExpandedId={setExpandedId} reorder={promptReorder} roleLabels={roleLabels} triggerOptions={triggerOptions} onToggleTrigger={toggleTrigger} onEditContent={(id, draft, presetName) => setContentPopup({ id, draft, presetName })} />
            <Stack className="prompt-panel-pipeline" xstyle={listStyles.pipeline}>
                <datalist id="prompt-panel-pipeline-models">
                    {(state.pipelineModelNames ?? []).map(name => <option key={name} value={name}>{name}</option>)}
                </datalist>
                <Stack direction="horizontal" className="prompt-panel-pipeline-head" xstyle={listStyles.pipelineHead}>
                    <Text as="span" xstyle={[listStyles.fieldLabel, listStyles.pipelineHeadLabel]}>{translate('Reply pipeline')}</Text>

                    {state.pipeline?.enabled && pipelineSteps.length > 0 && <Button
                        size="sm"
                        variant="ghost"
                        className="menu_button"
                        xstyle={listStyles.menuButton}
                        onClick={() => bridge.addPipelineStep()}
                        tooltip={translate('Add a tool round')}
                        icon={<AppIcon name="plus" />}
                        label={translate('Step')}
                    />}
                    <CheckboxInput
                        size="sm"
                        className="workspace-module-toggle"
                        label={translate('Reply pipeline')}
                        isLabelHidden
                        value={state.pipeline?.enabled ?? false}
                        onChange={checked => bridge.setPipelineEnabled(checked)}
                    />
                </Stack>
                <PipelineStepRows bridge={bridge} steps={pipelineSteps} enabled={Boolean(state.pipeline?.enabled)} expandedStepId={expandedStepId} setExpandedStepId={setExpandedStepId} reorder={stepReorder} state={state} />
                <datalist id="prompt-panel-pipeline-tools">
                    {(state.bindingToolNames ?? []).map(name => <option key={name} value={name}>{name}</option>)}
                </datalist>
            </Stack>
            {editingContent ? (
                <PromptContentModal
                    contentDialog={contentDialog}
                    promptName={state.promptsById[contentPopup.id]?.name ?? contentPopup.id}
                    draft={contentPopup.draft}
                    onDraftChange={value => setContentPopup({ ...contentPopup, draft: value })}
                    onSave={() => {
                        bridge.updatePrompt(contentPopup.id, { content: contentPopup.draft }, { presetName: contentPopup.presetName });
                        setContentPopup(null);
                    }}
                    onClose={() => setContentPopup(null)}
                />
            ) : null}
        </Stack>
    );
}
