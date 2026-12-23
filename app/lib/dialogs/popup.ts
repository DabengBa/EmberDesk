import type { PopupRuntime, PopupRuntimeFactory } from '../../components/local-dialogs/PopupRuntime.tsx';
import toastr from '../notifications.js';
import { shouldSendOnEnter } from '../dom/RossAscends-mods.js';
import { translate } from '../i18n/runtime.ts';
import { toastPositionClasses } from '../settings/power-user.js';
import { loadFileToDocument, removeFromArray, runAfterAnimation, uuidv4 } from '../utils/index.ts';

let cropScript: Promise<unknown> | undefined;

function loadCropAssets(): Promise<unknown> {
    // Intentionally kept as an on-demand static asset in public/lib/ to avoid
    // bundling the 51 KB Cropper library into the main SPA entry.
    cropScript ??= loadFileToDocument('/lib/cropper.min.js', 'js').catch(error => { cropScript = undefined; throw error; });
    return cropScript;
}

export const POPUP_TYPE = {
    /** Main popup type. Containing any content displayed, with buttons below. Can also contain additional input controls. */
    TEXT: 1,
    /** Popup mainly made to confirm something, answering with a simple Yes/No or similar. Focus on the button controls. */
    CONFIRM: 2,
    /** Popup who's main focus is the input text field, which is displayed here. Can contain additional content above. Return value for this is the input string. */
    INPUT: 3,
    /** Popup without any button controls. Used to simply display content, with a small X in the corner. */
    DISPLAY: 4,
    /** Popup that displays an image to crop. Returns a cropped image in result. */
    CROP: 5,
} as const;

export type PopupType = (typeof POPUP_TYPE)[keyof typeof POPUP_TYPE] | number;

export const POPUP_RESULT = {
    AFFIRMATIVE: 1,
    NEGATIVE: 0,
    CANCELLED: null,
    CUSTOM1: 1001,
    CUSTOM2: 1002,
    CUSTOM3: 1003,
    CUSTOM4: 1004,
    CUSTOM5: 1005,
    CUSTOM6: 1006,
    CUSTOM7: 1007,
    CUSTOM8: 1008,
    CUSTOM9: 1009,
} as const;

export type PopupResult = (typeof POPUP_RESULT)[keyof typeof POPUP_RESULT] | number | null;
export type PopupValue = string | number | boolean | null | undefined;
export type PopupContent = string | Element | { [index: number]: Element; length: number } | null | undefined;

export interface CustomPopupButton {
    text: string;
    tooltip?: string | null;
    result?: PopupResult;
    classes?: string[] | string | null;
    icon?: string | null;
    action?: (() => void) | null;
    beforeCancel?: boolean | null;
    appendAtEnd?: boolean | null;
}

export interface CustomPopupInput {
    id: string;
    label: string;
    tooltip?: string | null;
    defaultState?: boolean | string;
    type?: 'checkbox' | 'text' | 'textarea' | 'number' | null;
    rows?: number | null;
    min?: number;
    max?: number;
    step?: number;
    disabled?: boolean | null;
}

export interface PopupOptions {
    okButton?: string | boolean | null;
    cancelButton?: string | boolean | null;
    rows?: number | null;
    placeholder?: string | null;
    tooltip?: string | null;
    wide?: boolean | null;
    wider?: boolean | null;
    large?: boolean | null;
    transparent?: boolean | null;
    allowHorizontalScrolling?: boolean | null;
    allowVerticalScrolling?: boolean | null;
    leftAlign?: boolean | null;
    animation?: 'slow' | 'fast' | 'none' | null;
    defaultResult?: PopupResult;
    customButtons?: CustomPopupButton[] | string[] | null;
    customInputs?: CustomPopupInput[] | null;
    allowEscapeClose?: boolean;
    onClosing?: ((popup: Popup) => Promise<boolean | null | undefined> | boolean | null | undefined) | null;
    onClose?: ((popup: Popup) => Promise<void | null | undefined> | void | null | undefined) | null;
    onOpen?: ((popup: Popup) => Promise<void | null | undefined> | void | null | undefined) | null;
    cropAspect?: number | null;
    cropImage?: string | null;
}

export interface PopupLastResult {
    value: PopupValue;
    result: PopupResult | undefined;
    inputResults: Map<string, string | boolean> | undefined;
}

const showPopupHelper = {
    input: async (header: string | null | undefined, text?: string | null, defaultValue = '', popupOptions: PopupOptions = {}): Promise<string | null> => {
        const content = PopupUtils.BuildTextWithHeader(header, text);
        const popup = new Popup(content, POPUP_TYPE.INPUT, defaultValue, popupOptions);
        const value = await popup.show();
        // Return values: If empty string, we explicitly handle that as returning that empty string as "success" provided.
        // Otherwise, all non-truthy values (false, null, undefined) are treated as "cancel" and return null.
        if (value === '') return '';
        return value ? String(value) : null;
    },

    confirm: async (header: string | null | undefined, text?: string | null, popupOptions: PopupOptions = {}): Promise<PopupResult | undefined> => {
        const content = PopupUtils.BuildTextWithHeader(header, text);
        const popup = new Popup(content, POPUP_TYPE.CONFIRM, null, popupOptions);
        const result = await popup.show();
        if (typeof result === 'string' || typeof result === 'boolean') throw new Error(`Invalid popup result. CONFIRM popups only support numbers, or null. Result: ${result}`);
        return result;
    },

    text: async (header: string | null | undefined, text?: string | null, popupOptions: PopupOptions = {}): Promise<PopupResult | undefined> => {
        const content = PopupUtils.BuildTextWithHeader(header, text);
        const popup = new Popup(content, POPUP_TYPE.TEXT, null, popupOptions);
        const result = await popup.show();
        if (typeof result === 'string' || typeof result === 'boolean') throw new Error(`Invalid popup result. TEXT popups only support numbers, or null. Result: ${result}`);
        return result;
    },
};

let popupRuntimeFactory: PopupRuntimeFactory | undefined;

export function installPopupRuntime(factory: PopupRuntimeFactory): void {
    if (typeof factory !== 'function') throw new TypeError('Invalid Popup React runtime factory');
    popupRuntimeFactory = factory;
}

// React creates the public references synchronously and owns the entire dialog.
export class Popup {
    type: number;
    id: string;
    dlg!: HTMLDialogElement;
    body!: HTMLDivElement;
    content!: HTMLDivElement;
    mainInput!: HTMLTextAreaElement;
    inputControls!: HTMLDivElement;
    buttonControls!: HTMLDivElement;
    okButton!: HTMLButtonElement;
    cancelButton!: HTMLButtonElement;
    closeButton!: HTMLButtonElement;
    cropWrap!: HTMLDivElement;
    cropImage!: HTMLImageElement;
    defaultResult: number | null;
    customButtons: CustomPopupButton[] | string[] | null;
    customInputs: CustomPopupInput[] | null;
    onClosing: PopupOptions['onClosing'];
    onClose: PopupOptions['onClose'];
    onOpen: PopupOptions['onOpen'];
    result: number | null | undefined;
    value: PopupValue;
    inputResults: Map<string, string | boolean> | undefined;
    cropData: object | undefined;
    lastFocus: HTMLElement | undefined;
    #runtime: PopupRuntime;

    constructor(content: PopupContent, type: PopupType, inputValue: string | null = '', options: PopupOptions = {}) {
        if (!popupRuntimeFactory) throw new Error('Popup React runtime has not been installed');
        this.id = uuidv4();
        this.type = type;
        this.defaultResult = options.defaultResult ?? POPUP_RESULT.AFFIRMATIVE;
        this.customButtons = options.customButtons ?? null;
        this.customInputs = options.customInputs ?? null;
        this.onClosing = options.onClosing;
        this.onClose = options.onClose;
        this.onOpen = options.onOpen;
        let forcePopup: Popup | undefined;
        this.#runtime = popupRuntimeFactory({
            popup: this, content: (content ?? '') as string | Element, inputValue: inputValue ?? '', options,
            services: {
                translate, shouldSendOnEnter, loadCropAssets,
                afterAnimation: runAfterAnimation,
                fixToast: fixToastrForDialogs,
                recordResult: () => { Popup.util.lastResult = { value: this.value, result: this.result, inputResults: this.inputResults }; },
                dispose: () => {
                    removeFromArray(Popup.util.popups, this);
                    if (forcePopup?.dlg.open) void forcePopup.completeCancelled();
                },
                confirmForceClose: async () => {
                    forcePopup = new Popup(PopupUtils.BuildTextWithHeader(translate('Force-close Blocking Popup'),
                        '<p>' + translate('This action is blocking and not meant to be closed manually.') + '</p><p>' + translate('Force-closing may leave the application in an inconsistent state.') + '</p><p><strong>' + translate('Are you sure you want to force-close?') + '</strong></p>'),
                    POPUP_TYPE.CONFIRM, '', { okButton: translate('Force Close'), cancelButton: translate('Cancel') });
                    return await forcePopup.show() === POPUP_RESULT.AFFIRMATIVE;
                },
                reportError: (error: unknown) => {
                    console.error('Popup action failed', error);
                    const message = error instanceof Error ? error.message : String(error);
                    toastr.error(message);
                },
            },
        });
        Object.assign(this, this.#runtime.refs);
        Popup.util.popups.push(this);
    }

    show(): Promise<PopupValue> { return this.#runtime.show(); }
    setAutoFocus(options?: { applyAutoFocus?: boolean }): void { this.#runtime.setAutoFocus(options); }
    complete(result: number | null): Promise<PopupValue> { return this.#runtime.complete(result); }
    completeAffirmative(): Promise<PopupValue> { return this.complete(POPUP_RESULT.AFFIRMATIVE); }
    completeNegative(): Promise<PopupValue> { return this.complete(POPUP_RESULT.NEGATIVE); }
    completeCancelled(): Promise<PopupValue> { return this.complete(POPUP_RESULT.CANCELLED); }
    static show = showPopupHelper;
    static util = {
        popups: [] as Popup[],
        lastResult: null as PopupLastResult | null,
        isPopupOpen(): boolean { return Popup.util.popups.some(popup => popup.dlg.open); },
        getTopmostModalLayer,
    };
}

class PopupUtils {
    static BuildTextWithHeader(header: string | null | undefined, text: string | null | undefined): string {
        if (!header) {
            return text ?? '';
        }
        return `<h3>${header}</h3>
            ${text ?? ''}`; // Convert no text to empty string
    }
}

export function callGenericPopup(content: PopupContent, type: PopupType, inputValue: string | null = '', popupOptions: PopupOptions = {}): Promise<PopupValue> {
    const popup = new Popup(
        content,
        type,
        inputValue,
        popupOptions,
    );
    return popup.show();
}

/**
 * Returns the topmost modal layer in the document. If there is an open dialog,
 * it returns the dialog element. Otherwise, it returns the document body.
 */
function getTopmostModalLayer(): HTMLElement {
    const dlg = Array.from(document.querySelectorAll('dialog[open]:not([closing])')).pop();
    if (dlg instanceof HTMLElement) return dlg;
    return document.body;
}

/**
 * Fixes the issue with toastr not displaying on top of the dialog by moving the toastr container inside the dialog or back to the main body
 */
export function fixToastrForDialogs(): void {
    // Hacky way of getting toastr to actually display on top of the popup...
    const dlg = Array.from(document.querySelectorAll('dialog[open]:not([closing])')).pop();

    const positionClass = (toastr.options as { positionClass?: string }).positionClass;
    let toastContainer = document.getElementById('toast-container');
    const isAlreadyPresent = !!toastContainer;
    if (!toastContainer) {
        toastContainer = document.createElement('div');
        toastContainer.setAttribute('id', 'toast-container');
        if (positionClass) toastContainer.classList.add(positionClass);
    }

    // Check if toastr is already a child. If not, we need to move it inside this dialog.
    // This is either the existing toastr container or the newly created one.
    if (dlg && !dlg.contains(toastContainer)) {
        dlg.appendChild(toastContainer);
        return;
    }

    // Now another case is if we only have one popup and that is currently closing. In that case the toastr container exists,
    // but we don't have an open dialog to move it into. It's just inside the existing one that will be gone in milliseconds.
    // To prevent new toasts from being showing up in there and then vanish in an instant,
    // we move the toastr back to the main body, or delete if its empty
    if (!dlg && isAlreadyPresent) {
        if (!toastContainer.childNodes.length) {
            toastContainer.remove();
        } else {
            document.body.appendChild(toastContainer);
            toastContainer.classList.remove(...toastPositionClasses);
            if (positionClass) toastContainer.classList.add(positionClass);
        }
    }
}
