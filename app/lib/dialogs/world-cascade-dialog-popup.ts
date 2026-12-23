import { t } from '../i18n/runtime.ts';
import { POPUP_TYPE, POPUP_RESULT, Popup, type PopupOptions, type PopupResult } from './popup.ts';

export interface CascadeConfirmPopupOptions {
    content: string;
    okButton: string;
    cancelButton?: string;
    customButtonText: string;
    customButtonClasses?: string[];
    defaultResult?: PopupResult;
    onClosing?: PopupOptions['onClosing'];
    onOpen?: PopupOptions['onOpen'];
}

/**
 * Shared Popup construction for the two World Info cascade confirmations.
 * Only presentation wiring belongs here; callers own result handling.
 */
export function createCascadeConfirmPopup({
    content,
    okButton,
    cancelButton = t`Cancel`,
    customButtonText,
    customButtonClasses = ['popup-button-danger'],
    defaultResult = POPUP_RESULT.NEGATIVE,
    onClosing,
    onOpen,
}: CascadeConfirmPopupOptions): Popup {
    return new Popup(content, POPUP_TYPE.CONFIRM, '', {
        okButton,
        cancelButton,
        wider: true,
        leftAlign: true,
        defaultResult,
        customButtons: [{
            text: customButtonText,
            result: POPUP_RESULT.CUSTOM1,
            classes: customButtonClasses,
        }],
        onClosing,
        onOpen,
    });
}

export function findCascadeCustomButton(popup: Popup): Element | null {
    return popup.dlg.querySelector('[data-result="' + POPUP_RESULT.CUSTOM1 + '"]');
}
