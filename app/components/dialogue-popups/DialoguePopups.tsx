import { Button, Stack, Text, TextArea } from '@astryxdesign/core';
import { useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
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
    return <TextArea ref={input} id="dialogue_popup_input" label={translate('Input')} isLabelHidden controlClassName={`text_pole ${stylex.props(m3PopupStyles.input).className ?? ''}`.trim()} data-react-dialogue-input="true" rows={state.rows} value={state.input} controlStyle={{ display: state.type === 'input' ? undefined : 'none' }} onChange={next => controller.setInput(next)} />;
}

/**
 * Confirmation-popup controls (React-owned inside #dialogue_popup_controls).
 * The shell retains stable hosts; React buttons call the dialogue commands
 * and keep their IDs and result attributes for native consumers.
 */
export function DialoguePopupControls({ commands }: { commands?: { confirmDialoguePopup: () => void; cancelDialoguePopup: () => void } } = {}) {
    useTranslated('');
    return (
        <>
            <Button
                id="dialogue_popup_ok"
                className="menu_button"
                xstyle={[m3PopupStyles.okButton]}
                label={translate('Delete')}
                data-result="1"
                onClick={commands?.confirmDialoguePopup}
            >
                <Text as="span" type="inherit" className="dialogue-popup-btn-label" data-i18n="Delete">{translate('Delete')}</Text>
            </Button>
            <Button id="dialogue_popup_cancel" className="menu_button" xstyle={[m3PopupStyles.cancelButton]} label={translate('Cancel')} data-result="0" onClick={commands?.cancelDialoguePopup} />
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
    useTranslated('');
    const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
    const wasActive = useRef(false);
    useLayoutEffect(() => {
        if (wasActive.current && !state.active) requestComposerFocus();
        wasActive.current = state.active;
    }, [state.active, requestComposerFocus]);

    return (
        <>
            <Stack id="dialogue_del_mes" hidden={!state.active} aria-busy={state.busy || undefined} {...stylex.props(delMesStyles.root, !state.active && delMesStyles.hidden)}>
                <output id="dialogue_del_mes_summary" aria-live="polite" {...stylex.props(delMesStyles.summary)}>{state.summary}</output>
                <Button id="dialogue_del_mes_ok" className="menu_button" label={translate(state.ariaLabel ?? 'Delete')} isDisabled={state.selected === null || state.busy} xstyle={[delMesStyles.button, delMesStyles.okButton]} onClick={() => controller.confirm(deletingLabel(), deleteFrom)}>{translate('Delete')}</Button>
                <Button id="dialogue_del_mes_cancel" className="menu_button" label={translate('Cancel')} isDisabled={state.busy} xstyle={[delMesStyles.button, delMesStyles.cancelButton]} onClick={controller.finish} />
            </Stack>
            {children(state.active)}
        </>
    );
}
