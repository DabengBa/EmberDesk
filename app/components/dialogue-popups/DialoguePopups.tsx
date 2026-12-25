import { Stack } from '@astryxdesign/core';
import { ContractButton } from '../contract/ContractButton';
import { useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';
import type { createBulkDeleteController, createDialogueController, createDialoguePresentationController } from '../../lib/dialogue-service';
import { delMesStyles } from './dialogue-del-mes.styles';
import { m3PopupStyles } from '../../styles/m3-dialogues.styles';

export function DialoguePopupContent({ controller, renderContent }: { controller: ReturnType<typeof createDialoguePresentationController>; renderContent: (content: unknown) => void }) {
    const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
    useLayoutEffect(() => {
        if (state.revision) renderContent(state.content);
    }, [state, renderContent]);
    return null;
}

export function DialoguePopupInput({ controller }: { controller: ReturnType<typeof createDialogueController> }) {
    const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
    const input = useRef<HTMLTextAreaElement>(null);
    useLayoutEffect(() => {
        if (state.open && state.type === 'input') input.current?.focus();
    }, [state.open, state.type]);
    return <textarea ref={input} id="dialogue_popup_input" className="text_pole" {...stylex.props(m3PopupStyles.input)} data-react-dialogue-input="true" rows={state.rows} value={state.input} style={{ display: state.type === 'input' ? undefined : 'none' }} onChange={event => controller.setInput(event.currentTarget.value)} />;
}

/**
 * Confirmation-popup controls (React-owned inside #dialogue_popup_controls).
 * The shell retains stable hosts; React buttons call the dialogue commands
 * and keep their IDs and result attributes for native consumers.
 */
export function DialoguePopupControls({ commands }: { commands?: { confirmDialoguePopup: () => void; cancelDialoguePopup: () => void } } = {}) {
    return (
        <>
            <ContractButton
                id="dialogue_popup_ok"
                className="menu_button"
                xstyle={[m3PopupStyles.okButton]}
                label="Delete"
                labelClassName="dialogue-popup-btn-label"
                data-result="1"
                onClick={commands?.confirmDialoguePopup}
            />
            <ContractButton id="dialogue_popup_cancel" className="menu_button" xstyle={[m3PopupStyles.cancelButton]} label="Cancel" data-result="0" onClick={commands?.cancelDialoguePopup} />
        </>
    );
}

export interface DialogueDelMesRuntime {
    controller: ReturnType<typeof createBulkDeleteController>;

    deletingLabel: () => string;
    deleteFrom: (index: number) => Promise<boolean>;
    requestComposerFocus: () => void;
}

export function DialogueDelMesControls({ controller, deletingLabel, deleteFrom, requestComposerFocus, children }: DialogueDelMesRuntime & { children: (active: boolean) => ReactNode }) {
    const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
    const wasActive = useRef(false);
    useLayoutEffect(() => {
        if (wasActive.current && !state.active) requestComposerFocus();
        wasActive.current = state.active;
    }, [state.active, requestComposerFocus]);

    return (
        <>
            <Stack id="dialogue_del_mes" hidden={!state.active} style={{ display: state.active ? undefined : 'none' }} aria-busy={state.busy || undefined} {...stylex.props(delMesStyles.root)}>
                <output id="dialogue_del_mes_summary" aria-live="polite" {...stylex.props(delMesStyles.summary)}>{state.summary}</output>
                <ContractButton id="dialogue_del_mes_ok" className="menu_button" label="Delete" ariaLabel={state.ariaLabel} disabled={state.selected === null || state.busy} xstyle={[delMesStyles.button, delMesStyles.okButton]} onClick={() => controller.confirm(deletingLabel(), deleteFrom)} />
                <ContractButton id="dialogue_del_mes_cancel" className="menu_button" label="Cancel" disabled={state.busy} xstyle={[delMesStyles.button, delMesStyles.cancelButton]} onClick={controller.finish} />
            </Stack>
            {children(state.active)}
        </>
    );
}
