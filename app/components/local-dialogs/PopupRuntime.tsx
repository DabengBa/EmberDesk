import { useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type Ref } from 'react';
import DOMPurify from 'dompurify';
import { createWorkspacePortalMount } from '../workspace/workspace-portals';
import { Button, CheckboxInput, IconButton, NumberInput, Stack, Text, TextArea, TextInput, Theme } from '@astryxdesign/core';
import { AppIcon } from '@/components/icons/AppIcon';
import { emberDeskTheme } from '../../lib/theme-tokens';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { m3PopupStyles } from '../../styles/m3-dialogues.styles';
import { popupCropStyles } from './popup-crop.styles';
import { popupControlStyles } from './popup-controls.styles';
import { popupSafariStyles } from './popup-safari.styles';
import { popupAnimationStyles } from './popup-animation.styles';
import { importConfirmStyles } from './import-confirm.styles';
import { popupLayoutStyles } from './popup-layout.styles';
import type { Popup, PopupOptions, CustomPopupButton, CustomPopupInput } from '../../lib/dialogs/popup.ts';

type PopupValue = string | number | boolean | null | undefined;
type PopupRefs = Pick<Popup, 'dlg' | 'body' | 'content' | 'mainInput' | 'inputControls' | 'buttonControls' | 'okButton' | 'cancelButton' | 'closeButton' | 'cropWrap' | 'cropImage'>;
type CropRect = { x: number; y: number; width: number; height: number };
type CropperImage = HTMLElement & {
    rotatable: boolean; scalable: boolean; skewable: boolean; translatable: boolean;
    $ready(): Promise<HTMLImageElement>;
    $setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
};
type CropperSelection = HTMLElement & CropRect & {
    aspectRatio: number; initialCoverage: number; precise: boolean;
    $change(x: number, y: number, width: number, height: number, aspectRatio: number): void;
    $toCanvas(options: { width: number }): Promise<HTMLCanvasElement>;
};
type CropperConstructor = new (image: HTMLImageElement) => {
    getCropperCanvas(): HTMLElement | null;
    getCropperImage(): CropperImage | null;
    getCropperSelection(): CropperSelection | null;
    destroy(): void;
};
type CropControls = { adjust(x: number, y: number, factor: number): void; preview(): Promise<string> };

const DELETE_DIALOG_CLASS = /(?:^|[\s"'])(?:delete-dialog-|world-cascade-|bulk-delete-avatars|popup-button-danger)/;

function styleImportConfirmContent(content: HTMLElement) {
    const selectors: Array<[string, StyleXStyles]> = [
        ['.import-confirm-dialog', importConfirmStyles.dialog],
        ['.import-opt-title', importConfirmStyles.title],
        ['.import-opt-char', importConfirmStyles.character],
        ['.import-opt-list', importConfirmStyles.list],
        ['.import-opt-item', importConfirmStyles.item],
        ['.import-opt-item input[type="checkbox"]', importConfirmStyles.checkbox],
        ['.import-opt-body', importConfirmStyles.body],
        ['.import-opt-label', importConfirmStyles.label],
        ['.import-opt-meta', importConfirmStyles.meta],
        ['.import-opt-chip', importConfirmStyles.chip],
        ['.import-opt-overwrite', importConfirmStyles.overwrite],
    ];
    for (const [selector, style] of selectors) {
        const className = stylex.props(style).className;
        if (className) for (const element of content.querySelectorAll<HTMLElement>(selector)) element.classList.add(...className.split(' '));
    }
}

/** StyleX-owned compatibility for legacy delete/world-cascade popup markup. */
function styleDeleteDialogContent(content: HTMLElement) {
    const selectors: Array<[string, StyleXStyles]> = [
        ['.delete-dialog-option', m3PopupStyles.option],
        ['.world-cascade-section', m3PopupStyles.section],
        ['.world-cascade-section-header', m3PopupStyles.sectionHeader],
        ['.world-cascade-list', m3PopupStyles.list],
        ['.world-cascade-item', m3PopupStyles.item],
        ['.world-cascade-item.world-cascade-warn', m3PopupStyles.itemWarn],
        ['.world-cascade-label', m3PopupStyles.label],
        ['.world-cascade-label strong', m3PopupStyles.labelStrong],
        ['.world-cascade-meta', m3PopupStyles.meta],
        ['.world-cascade-warning', m3PopupStyles.warning],
        ['.bulk-delete-avatars', m3PopupStyles.avatars],
        ['.delete-dialog-info', m3PopupStyles.info],
        ['.delete-dialog-names', m3PopupStyles.names],
        ['.delete-dialog-names .tag', m3PopupStyles.nameTag],
        ['.popup-button-danger', m3PopupStyles.dangerButton],
        ['.delete-dialog-option input[type="checkbox"], .world-cascade-label input[type="checkbox"]', m3PopupStyles.nativeCheckbox],
    ];
    for (const [selector, style] of selectors) {
        const className = stylex.props(style).className;
        if (!className) continue;
        for (const element of content.querySelectorAll<HTMLElement>(selector)) {
            for (const token of className.split(' ')) element.classList.add(token);
        }
    }
}
type Services = {
    translate: (text: string) => string;
    shouldSendOnEnter(): boolean;
    loadCropAssets(): Promise<unknown>;
    afterAnimation(element: HTMLElement, callback: () => void): void;
    fixToast(): void;
    recordResult(): void;
    dispose(): void;
    confirmForceClose(): Promise<boolean>;
    reportError: (error: unknown) => void;
};
type Request = { popup: Popup; content: string | Element; inputValue: string; options: PopupOptions; services: Services };
export type PopupRuntime = {
    refs: PopupRefs;
    show(): Promise<PopupValue>;
    complete: (result: number | null) => Promise<PopupValue>;
    setAutoFocus: (options?: { applyAutoFocus?: boolean }) => void;
};
export type PopupRuntimeFactory = (request: Request) => PopupRuntime;
type Phase = 'created' | 'open' | 'closing';

const TEXT = 1, CONFIRM = 2, INPUT = 3, DISPLAY = 4, CROP = 5;

function mountCropper(refs: PopupRefs, { popup, options, services }: Request, ready: (controls: CropControls) => void) {
    const Cropper = (globalThis as typeof globalThis & { Cropper?: { Cropper: CropperConstructor } }).Cropper?.Cropper;
    if (!Cropper) throw new Error('Image cropper is unavailable');
    const cropper = new Cropper(refs.cropImage);
    const canvas = cropper.getCropperCanvas();
    const image = cropper.getCropperImage();
    const selection = cropper.getCropperSelection();
    if (!canvas || !image || !selection) {
        cropper.destroy();
        throw new Error('Image cropper did not initialize');
    }
    const aspectRatio = options.cropAspect ?? 2 / 3;
    image.rotatable = image.scalable = image.skewable = image.translatable = false;
    selection.initialCoverage = NaN; // Initialize after the displayed image bounds are known.
    selection.aspectRatio = aspectRatio;
    selection.precise = true;
    let scale = 0, width = 0, height = 0;
    let observer: ResizeObserver | undefined;
    let disposed = false;

    const place = (x: number, y: number, w: number, h: number) => {
        // Buttons and layout already preserve the aspect ratio; gestures use the selection's ratio.
        selection.$change(Math.max(0, Math.min(x, width - w)), Math.max(0, Math.min(y, height - h)), w, h, NaN);
    };
    const reset = () => {
        const w = Math.min(width, height * aspectRatio);
        const h = w / aspectRatio;
        place((width - w) / 2, (height - h) / 2, w, h);
    };
    selection.addEventListener('change', event => {
        const rect = (event as CustomEvent<CropRect>).detail;
        // Cropper reports display pixels. Constrain gestures to the image, then
        // round source-pixel edges so the server's extract stays inside the image.
        const epsilon = 1e-6;
        if (!scale || rect.x < -epsilon || rect.y < -epsilon || rect.x + rect.width > width + epsilon || rect.y + rect.height > height + epsilon || Math.min(rect.width, rect.height) < scale - epsilon) {
            event.preventDefault();
            return;
        }
        const x = Math.round(rect.x / scale), y = Math.round(rect.y / scale);
        popup.cropData = { x, y, width: Math.round((rect.x + rect.width) / scale) - x, height: Math.round((rect.y + rect.height) / scale) - y, want_resize: true };
    });
    const controls: CropControls = {
        adjust(x, y, factor) {
            if (!factor) { reset(); return; }
            const { width: w, height: h } = selection;
            const step = Math.max(scale, Math.min(w, h) * .05);
            const zoom = Math.min(factor, width / w, height / h);
            place(selection.x + x * step + w * (1 - zoom) / 2, selection.y + y * step + h * (1 - zoom) / 2, w * zoom, h * zoom);
        },
        async preview() {
            const output = await selection.$toCanvas({ width: Math.round(selection.width / scale) });
            return output.toDataURL('image/jpeg');
        },
    };
    const layoutImage = (naturalWidth: number, naturalHeight: number) => {
        const nextScale = Math.min(refs.cropWrap.clientWidth / naturalWidth, refs.cropWrap.clientHeight / naturalHeight);
        if (!nextScale || nextScale === scale) return;
        const oldScale = scale;
        scale = nextScale;
        width = naturalWidth * scale;
        height = naturalHeight * scale;
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        // Cropper transforms about the image center. Allow scaling only for this fit.
        image.scalable = true;
        image.$setTransform(scale, 0, 0, scale, (width - naturalWidth) / 2, (height - naturalHeight) / 2);
        image.scalable = false;
        if (oldScale) {
            const ratio = scale / oldScale;
            place(selection.x * ratio, selection.y * ratio, selection.width * ratio, selection.height * ratio);
        } else {
            reset();
            ready(controls);
        }
    };
    void image.$ready().then(({ naturalWidth, naturalHeight }) => {
        if (disposed) return;
        const layout = () => layoutImage(naturalWidth, naturalHeight);
        layout();
        observer = new ResizeObserver(layout);
        observer.observe(refs.cropWrap);
    }).catch(error => { if (!disposed) services.reportError(error); });
    return () => { disposed = true; observer?.disconnect(); cropper.destroy(); };
}

function CustomInput({ input, translate }: { input: CustomPopupInput; translate: Services['translate'] }) {
    const checkbox = !input.type || input.type === 'checkbox';
    const [checked, setChecked] = useState(Boolean(input.defaultState));
    const [textValue, setTextValue] = useState(String(input.defaultState ?? ''));
    const [numValue, setNumValue] = useState<number | null>(() => {
        const parsed = Number(input.defaultState);
        return input.defaultState !== undefined && input.defaultState !== '' && Number.isFinite(parsed) ? parsed : null;
    });
    const labelText = translate(input.label);
    const field = { id: input.id, isDisabled: Boolean(input.disabled), title: input.tooltip ?? undefined };
    return <label htmlFor={input.id} className={`${checkbox ? 'checkbox_label' : 'text_label'} justifyCenter`}>
        {checkbox ? <CheckboxInput {...field} label={labelText} isLabelHidden value={checked} onChange={setChecked} /> : null}
        <Text as="span" data-i18n={input.label}>{labelText}</Text>
        {!checkbox && (input.type === 'textarea'
            ? <TextArea {...field} label={labelText} isLabelHidden value={textValue} onChange={setTextValue} controlClassName="text_pole result-control" rows={input.rows ?? 1} placeholder={input.tooltip ?? ''} />
            : input.type === 'number'
                ? <NumberInput {...field} label={labelText} isLabelHidden hasClear value={numValue} onChange={setNumValue} controlClassName="text_pole result-control" min={input.min != null ? Number(input.min) : undefined} max={input.max != null ? Number(input.max) : undefined} step={input.step != null ? Number(input.step) : undefined} placeholder={input.tooltip ?? ''} />
                : <TextInput {...field} label={labelText} isLabelHidden value={textValue} onChange={setTextValue} controlClassName="text_pole result-control" type={(input.type as 'text' | 'password' | 'email' | 'search' | 'tel' | 'url') ?? 'text'} placeholder={input.tooltip ?? ''} />)}
        {checkbox && input.tooltip ? <Text as="span" type="inherit" aria-label={input.tooltip} {...{ title: input.tooltip }}><AppIcon name="circle-info" /></Text> : null}
    </label>;
}

type DialogProps = {
    request: Request; refs: PopupRefs; phase: Phase;
    attach: { [K in keyof PopupRefs]: (element: PopupRefs[K] | null) => void };
    rememberFocus: (element: HTMLElement) => void;
    complete: (result: number | null) => Promise<PopupValue>;
    cancel: () => void; opened: () => void; close: () => void;
    setAutoFocus: (options?: { applyAutoFocus?: boolean }) => void;
    setCropper: (cropper: CropControls | undefined) => void;
};

function PopupDialog({ request, refs, attach, rememberFocus, phase, complete, cancel, opened, close, setAutoFocus, setCropper }: DialogProps) {
    const { popup, content, inputValue, options, services } = request;
    const cropperRef = useRef<CropControls | undefined>(undefined);
    const [cropReady, setCropReady] = useState(false);
    const [mainInputValue, setMainInputValue] = useState(inputValue ?? '');
    const customActionPending = useRef(false);
    const { translate } = services;
    const act = (result: number | null) => { void complete(result).catch(services.reportError); };
    useLayoutEffect(() => {
        if (typeof content === 'string') {
            const fragment = DOMPurify.sanitize(content, { ADD_ATTR: ['autofocus'], RETURN_DOM_FRAGMENT: true });
            refs.content.replaceChildren(fragment ?? '');
        } else {
            // Compatibility content is an opaque subtree: its caller may mount
            // another React root or attach existing DOM controls inside it.
            refs.content.append(content);
        }
        const contentHtml = typeof content === 'string' ? content : content instanceof HTMLElement ? content.outerHTML : '';
        if (contentHtml.includes('import-confirm-dialog')) styleImportConfirmContent(refs.content);
        if (DELETE_DIALOG_CLASS.test(contentHtml)) {
            const scope = stylex.props(m3PopupStyles.scope).className;
            if (scope) for (const token of scope.split(' ')) refs.content.classList.add(token);
            if (typeof content === 'string') styleDeleteDialogContent(refs.content);
            else if (content instanceof HTMLElement) styleDeleteDialogContent(content);
        }
        const heading = refs.content.querySelector<HTMLElement>('h1, h2, h3, h4');
        if (heading) {
            heading.id ||= `popup-title-${popup.id}`;
            refs.dlg.setAttribute('aria-labelledby', heading.id);
            refs.mainInput.setAttribute('aria-labelledby', heading.id);
        } else {
            const label = translate(popup.type === INPUT ? 'Input' : popup.type === CONFIRM ? 'Confirm action' : 'Message');
            refs.dlg.setAttribute('aria-label', label);
            refs.mainInput.setAttribute('aria-label', label);
        }
        setAutoFocus({ applyAutoFocus: true });
    }, [content, popup.id, popup.type, refs, setAutoFocus, translate]);
    useLayoutEffect(() => {
        if (phase === 'open') {
            refs.dlg.setAttribute('opening', '');
            refs.dlg.showModal();
            setAutoFocus();
            if (popup.type === INPUT) refs.mainInput.select();
            services.fixToast();
            const toast = refs.dlg.querySelector<HTMLElement>('#toast-container');
            const toastClass = stylex.props(popupAnimationStyles.toast, popupLayoutStyles.toast).className;
            if (toast && toastClass) toast.classList.add(...toastClass.split(' '));
            services.afterAnimation(refs.dlg, () => {
                refs.dlg.removeAttribute('opening');
                opened();
            });
        } else if (phase === 'closing') {
            refs.dlg.setAttribute('closing', '');
            services.fixToast();
            // Teardown must happen after this React commit, even with no CSS animation.
            services.afterAnimation(refs.dlg, () => queueMicrotask(close));
        }
    }, [phase, refs, popup.type, services, setAutoFocus, opened, close]);
    useLayoutEffect(() => {
        if (phase !== 'open' || popup.type !== CROP) return;
        const destroy = mountCropper(refs, request, controls => {
            cropperRef.current = controls;
            setCropper(controls);
            setCropReady(true);
        });
        return () => { destroy(); cropperRef.current = undefined; setCropper(undefined); };
    }, [phase, popup.type, refs, request, setCropper]);

    const keyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
        if (event.key !== 'Enter' || event.nativeEvent.isComposing || event.altKey || event.shiftKey) return;
        const target = event.target;
        if (!(target instanceof HTMLElement) || !target.closest('.result-control')) return;
        const input = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
        if (input && (!services.shouldSendOnEnter() || (!event.ctrlKey && (target instanceof HTMLTextAreaElement ? target.rows > 1 : refs.mainInput.rows > 1)))) return;
        event.preventDefault();
        event.stopPropagation();
        if (target instanceof HTMLButtonElement) target.click();
        else act(popup.defaultResult);
    };
    const clickResult = (event: MouseEvent<HTMLDialogElement>) => {
        if (!(event.target instanceof Element)) return;
        const control = event.target.closest<HTMLElement>('[data-result]');
        if (!control || control.dataset.resultEvent && control.dataset.resultEvent !== 'click') return;
        // Custom buttons complete their own result in onClick; the capture phase
        // reaches them first, so skip here to avoid activating them twice.
        if (control.classList.contains('popup-button-custom')) return;
        const result = control.dataset.result;
        if (result === undefined || result === 'undefined') return;
        if (result !== 'null' && !Number.isFinite(Number(result))) return;
        act(result === 'null' ? null : Number(result));
    };
    const customButtons = (popup.customButtons ?? []).map((item, index): CustomPopupButton => typeof item === 'string' ? { text: item, result: index + 2 } : item);
    const customButton = (button: CustomPopupButton) => {
        const extraClasses = Array.isArray(button.classes) ? button.classes : button.classes ? [button.classes] : [];
        const isDanger = extraClasses.some(cls => cls.split(/\s+/).includes('popup-button-danger'));
        return <Button key={`${String(button.result)}:${button.text}`} variant={isDanger ? 'ghost' : 'secondary'} size="sm"
            className={`menu_button popup-button-custom result-control ${button.result === popup.defaultResult ? 'menu_button_default' : ''} ${extraClasses.join(' ')} ${button.icon ? 'menu_button_icon' : ''} ${stylex.props(isDanger && m3PopupStyles.dangerButton, popupLayoutStyles.buttonDefault, popupLayoutStyles.buttons).className ?? ''}`}
            data-result={button.result === null ? 'null' : button.result} data-i18n={button.text} tooltip={button.tooltip ?? undefined}
            icon={button.icon ? <AppIcon name={button.icon} /> : undefined}
            label={translate(button.text)}
            onClick={event => {
                event.stopPropagation();
                if (customActionPending.current) return;
                customActionPending.current = true;
                void (async () => {
                    try {
                        await Promise.resolve(button.action?.());
                        if (button.result !== undefined) await complete(button.result);
                    } finally { customActionPending.current = false; }
                })().catch(services.reportError);
            }} />;
    };
    const popupShellSx = stylex.props(
        m3PopupStyles.shell,
        popupLayoutStyles.shell,
        popupAnimationStyles.shell,
        options.animation === 'slow' ? popupAnimationStyles.slow : options.animation === 'none' ? popupAnimationStyles.none : popupAnimationStyles.fast,
        options.large && m3PopupStyles.large,
        options.wide && m3PopupStyles.wide,
        options.wider && m3PopupStyles.wider,
        options.transparent && m3PopupStyles.transparent,
        options.allowHorizontalScrolling && popupLayoutStyles.horizontalScroll,
        options.allowVerticalScrolling && popupLayoutStyles.verticalScroll,
        options.leftAlign && popupLayoutStyles.leftAlign,
    );
    const classes = ['popup', `popup--animation-${options.animation ?? 'fast'}`];
    for (const [enabled, name] of [[options.wide, 'wide'], [options.wider, 'wider'], [options.large, 'large'], [options.transparent, 'transparent'], [options.allowHorizontalScrolling, 'horizontal_scrolling'], [options.allowVerticalScrolling, 'vertical_scrolling'], [options.leftAlign, 'left_aligned']] as const) {
        if (enabled) classes.push(`${name}_dialogue_popup`);
    }
    const ok = typeof options.okButton === 'string' ? options.okButton : popup.type === CONFIRM ? 'Yes' : popup.type === INPUT ? 'Save' : popup.type === CROP ? 'Crop' : 'OK';
    const negative = typeof options.cancelButton === 'string' ? options.cancelButton : popup.type === CONFIRM ? 'No' : 'Cancel';
    const hideControls = popup.type === DISPLAY;
    const hideOk = options.okButton === false;
    const hideCancel = options.cancelButton === false || (popup.type === TEXT && !options.cancelButton);
    const showCrop = popup.type === CROP;
    const showCustomInputs = Boolean(popup.customInputs?.length);
    const showClose = popup.type === DISPLAY;
    const cropActions = [
        ['Move crop left', 'fa-arrow-left', -1, 0, 1], ['Move crop right', 'fa-arrow-right', 1, 0, 1],
        ['Move crop up', 'fa-arrow-up', 0, -1, 1], ['Move crop down', 'fa-arrow-down', 0, 1, 1],
        ['Shrink crop', 'fa-minus', 0, 0, .9], ['Enlarge crop', 'fa-plus', 0, 0, 1.1], ['Reset crop', 'fa-rotate-left', 0, 0, 0],
    ] as const;
    return <dialog {...stylex.props(popupLayoutStyles.dialogColor, popupLayoutStyles.toastRoot)} ref={attach.dlg}
        className={`${classes.join(' ')}${popupShellSx.className ? ` ${popupShellSx.className}` : ''}`} data-id={popup.id} data-react-popup
        onCancel={event => { event.preventDefault(); event.stopPropagation(); cancel(); }}
        onClose={() => { if (phase === 'open') cancel(); }}
        onKeyDownCapture={keyDown} onClickCapture={clickResult}
        onFocusCapture={event => { if (event.target instanceof HTMLElement) rememberFocus(event.target); }}>
        <Stack ref={attach.body as Ref<HTMLElement>} className={`popup-body ${stylex.props(popupLayoutStyles.body, popupSafariStyles.body).className ?? ''}`}>
            <Text as="div" type="inherit" ref={attach.content as Ref<HTMLElement>} className={`popup-content ${stylex.props(m3PopupStyles.content, popupLayoutStyles.content).className ?? ''}`} id={`popup-content-${popup.id}`} {...{ title: popup.type === INPUT ? undefined : options.tooltip ?? undefined }}>{null}</Text>
            <Stack ref={attach.cropWrap as Ref<HTMLElement>} hidden={!showCrop} xstyle={showCrop ? popupLayoutStyles.shownBlock : popupLayoutStyles.hidden} className={`popup-crop-wrap ${stylex.props(popupLayoutStyles.cropWrap).className ?? ''}`}>
                <img ref={attach.cropImage} {...stylex.props(popupCropStyles.image)} src={options.cropImage ?? undefined} alt={translate('Crop avatar')} />
            </Stack>
            {popup.type === CROP ? <fieldset {...stylex.props(popupCropStyles.controls, popupCropStyles.group)} aria-label={translate('Adjust crop selection')}>
                {cropActions.map(([label, icon, x, y, scale]) => <IconButton key={label} variant="ghost" size="sm" className={`menu_button ${stylex.props(popupCropStyles.button).className ?? ''}`} tooltip={translate(label)} label={translate(label)} isDisabled={!cropReady} onClick={() => {
                    cropperRef.current?.adjust(x, y, scale);
                }} icon={<AppIcon name={icon} />} />)}
            </fieldset> : null}
            <TextArea ref={attach.mainInput} label={translate('Input')} isLabelHidden value={mainInputValue} onChange={setMainInputValue} controlClassName={`popup-input text_pole result-control auto-select ${stylex.props(m3PopupStyles.input, popupControlStyles.input, popupLayoutStyles.maximizedTextarea).className ?? ''}`} rows={options.rows ?? 1}
                data-result="1" data-result-event="submit" controlStyle={{ display: popup.type === INPUT ? 'block' : 'none' }}
                placeholder={options.placeholder ?? ''} {...{ title: popup.type === INPUT ? options.tooltip ?? undefined : undefined }} aria-describedby={`popup-content-${popup.id}`} />
            {popup.type === INPUT && (options.rows ?? 1) > 1 ? <small className="popup-input-hint opacity50p">{translate('Press Ctrl+Enter to submit.')}</small> : null}
            <Stack hidden={!showCustomInputs} xstyle={showCustomInputs ? popupLayoutStyles.shownBlock : popupLayoutStyles.hidden} className={`popup-inputs ${stylex.props(popupControlStyles.inputs, popupLayoutStyles.inputLabel).className ?? ''}`} ref={attach.inputControls as Ref<HTMLElement>}>
                {popup.customInputs?.filter(input => input.id).map(input => <CustomInput key={input.id} input={input} translate={translate} />)}
            </Stack>
            <Stack direction="horizontal" ref={attach.buttonControls as Ref<HTMLElement>} hidden={hideControls} xstyle={hideControls && popupLayoutStyles.hidden} className={`popup-controls ${stylex.props(!hideControls && m3PopupStyles.controls, !hideControls && popupLayoutStyles.controls).className ?? ''}`}>
                {customButtons.filter(button => !button.beforeCancel && !button.appendAtEnd).map(customButton)}
                <Button ref={attach.okButton} variant="secondary" size="sm" hidden={hideOk} xstyle={hideOk && popupLayoutStyles.hidden} className={`popup-button-ok menu_button result-control ${popup.defaultResult === 1 ? 'menu_button_default' : ''} ${stylex.props(popupLayoutStyles.okButton, popupLayoutStyles.buttonDefault, popupLayoutStyles.buttons).className ?? ''}`} data-result="1" data-i18n={ok}
                    isDisabled={popup.type === CROP && !cropReady} label={translate(ok)} />
                {customButtons.filter(button => button.beforeCancel).map(customButton)}
                <Button ref={attach.cancelButton} variant="secondary" size="sm" hidden={hideCancel} xstyle={hideCancel && popupLayoutStyles.hidden} className={`popup-button-cancel menu_button result-control ${popup.defaultResult === 0 ? 'menu_button_default' : ''} ${stylex.props(popupLayoutStyles.buttonDefault, popupLayoutStyles.buttons).className ?? ''}`} data-result="0" data-i18n={negative}
                    label={translate(negative)} />
                {customButtons.filter(button => !button.beforeCancel && button.appendAtEnd).map(customButton)}
            </Stack>
        </Stack>
        <IconButton ref={attach.closeButton} variant="ghost" size="sm" hidden={!showClose} xstyle={showClose ? popupLayoutStyles.shownBlock : popupLayoutStyles.hidden} className={`popup-button-close right_menu_button ${stylex.props(popupControlStyles.close).className ?? ''}`} data-result="0"
            tooltip={translate('Close popup')} label={translate('Close popup')} icon={<AppIcon name="circle-xmark" />} />
    </dialog>;
}

export const createPopupRuntime: PopupRuntimeFactory = request => {
    const { popup, options, services } = request;
    const host = document.createElement('div');
    host.dataset.reactPopupHost = '';
    const refs = {} as PopupRefs;
    const attach = {} as DialogProps['attach'];
    const attachRef = <K extends keyof PopupRefs>(key: K) => (element: PopupRefs[K] | null) => { if (element) refs[key] = element; };
    for (const key of ['dlg', 'body', 'content', 'mainInput', 'inputControls', 'buttonControls', 'okButton', 'cancelButton', 'closeButton', 'cropWrap', 'cropImage'] as const) {
        Object.assign(attach, { [key]: attachRef(key) });
    }
    const rememberFocus = (element: HTMLElement) => { popup.lastFocus = element; };
    let phase: Phase = 'created';
    let pending = false, disposed = false, forceConfirm = false, lastEscape = 0;
    let opening = false;
    let opener: HTMLElement | null = null;
    let cropper: CropControls | undefined;
    let resolve!: (value: PopupValue) => void;
    let reject!: (error: unknown) => void;
    const result = new Promise<PopupValue>((yes, no) => { resolve = yes; reject = no; });
    const portal = createWorkspacePortalMount(host, error => fail(error));
    const cleanup = () => {
        if (disposed) return;
        disposed = true;
        if (refs.dlg?.open) refs.dlg.close();
        portal.unmount();
        host.remove();
        services.dispose();
        services.fixToast();
        if (opener?.isConnected) opener.focus();
    };
    const fail = (error: unknown) => { cleanup(); reject(error); };
    const close = async () => {
        if (disposed) return;
        refs.dlg.close();
        try { await popup.onClose?.(popup); cleanup(); resolve(popup.value); }
        catch (error) { fail(error); }
    };
    const setAutoFocus = ({ applyAutoFocus = false } = {}) => {
        const control = refs.dlg.querySelector<HTMLElement>('[autofocus]') ?? (popup.type === INPUT ? refs.mainInput : refs.buttonControls.querySelector<HTMLElement>(`[data-result="${popup.defaultResult}"]`));
        if (!control) return;
        if (applyAutoFocus) { control.setAttribute('autofocus', ''); control.tabIndex = 0; }
        else control.focus();
    };
    const complete = async (selected: number | null): Promise<PopupValue> => {
        if (pending || disposed || phase === 'closing') return undefined;
        pending = true;
        try {
            let value: PopupValue = selected;
            if (popup.type === INPUT) value = selected !== null && selected >= 1 ? refs.mainInput.value : selected === null ? null : false;
            if (popup.type === CROP) {
                value = null;
                if (selected !== null && selected >= 1) {
                    if (!cropper) throw new Error('Crop image is not ready');
                    value = await cropper.preview();
                }
            }
            popup.result = selected;
            popup.value = value;
            popup.inputResults = popup.customInputs?.length ? new Map(popup.customInputs.filter(input => input.id).map(input => {
                const control = refs.dlg.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${CSS.escape(input.id)}`);
                return [input.id, control instanceof HTMLInputElement && control.type === 'checkbox' ? control.checked : control?.value ?? ''];
            })) : undefined;
            if (popup.onClosing && !await popup.onClosing(popup)) {
                popup.result = undefined; popup.value = undefined; popup.inputResults = undefined;
                if (!refs.dlg.open && phase === 'open') refs.dlg.showModal();
                return undefined;
            }
            services.recordResult();
            phase = 'closing'; render();
            return result;
        } catch (error) {
            popup.result = undefined; popup.value = undefined; popup.inputResults = undefined;
            throw error;
        } finally { pending = false; }
    };
    const cancel = () => {
        if (options.allowEscapeClose !== false) { void complete(null).catch(services.reportError); return; }
        if (!refs.dlg.open && phase === 'open') refs.dlg.showModal();
        const now = Date.now();
        if (now - lastEscape < 500 && !forceConfirm) {
            forceConfirm = true;
            requestAnimationFrame(() => { void services.confirmForceClose().then(async confirmed => { if (confirmed && !disposed) await complete(null); }).catch(services.reportError).finally(() => { forceConfirm = false; }); });
        }
        lastEscape = now;
    };
    const opened = () => {
        if (phase !== 'open' || disposed) return;
        void Promise.resolve().then(() => popup.onOpen?.(popup)).catch(fail);
    };
    const setCropper = (value: CropControls | undefined) => { cropper = value; };
    const finishClose = () => { void close(); };
    const render = () => portal.render(<Theme theme={emberDeskTheme} mode="dark"><PopupDialog request={request} refs={refs} attach={attach} rememberFocus={rememberFocus} phase={phase} complete={complete} cancel={cancel} opened={opened} close={finishClose} setAutoFocus={setAutoFocus} setCropper={setCropper} /></Theme>, true);
    try { render(); } catch (error) { cleanup(); throw error; }
    return {
        refs, complete, setAutoFocus,
        show: () => {
            if (phase === 'created' && !disposed && !opening) {
                opening = true;
                opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
                const open = () => {
                    if (disposed || phase !== 'created') return;
                    try {
                        document.body.append(host);
                        phase = 'open';
                        render();
                    } catch (error) { fail(error); }
                };
                if (popup.type === CROP) void services.loadCropAssets().then(open, error => {
                    fail(error);
                    services.reportError(error);
                });
                else open();
            }
            return result;
        },
    };
};
