/**
 * Compiled owner for the notification subsystem.
 *
 * DOM rendering stays in this one module; StyleX classes are attached
 * to the real nodes it creates.
 */
import * as stylex from '@stylexjs/stylex';
import { notificationStyles } from '@/styles/notifications.styles';

import DOMPurify from 'dompurify';

export type NotificationType = 'error' | 'info' | 'success' | 'warning';

export interface NotificationOptions {
    tapToDismiss?: boolean;
    toastClass?: string;
    containerId?: string;
    closeButton?: boolean;
    closeOnHover?: boolean;
    showDuration?: number;
    showEasing?: string;
    hideDuration?: number;
    hideEasing?: string;
    closeDuration?: number | false;
    closeEasing?: string | false;
    extendedTimeOut?: number;
    iconClasses?: Record<NotificationType, string>;
    iconClass?: string;
    positionClass?: string;
    timeOut?: number;
    titleClass?: string;
    messageClass?: string;
    escapeHtml?: boolean;
    target?: string | Element;
    closeClass?: string;
    newestOnTop?: boolean;
    preventDuplicates?: boolean;
    progressBar?: boolean;
    progressClass?: string;
    rtl?: boolean;
    onShown?: () => void;
    onHidden?: () => void;
    onCloseClick?: (event: MouseEvent) => void;
    onclick?: (event: MouseEvent) => void;
    [key: string]: unknown;
}

export interface NotificationEvent {
    toastId: number;
    state: 'visible' | 'hidden';
    startTime: Date;
    endTime?: Date;
    options: ResolvedNotificationOptions;
    map: {
        type: NotificationType;
        iconClass: string;
        message: unknown;
        optionsOverride?: NotificationOptions;
        title: unknown;
    };
}

interface ResolvedNotificationOptions {
    tapToDismiss: boolean;
    toastClass: string;
    containerId: string;
    closeButton: boolean;
    closeOnHover: boolean;
    showDuration: number;
    showEasing: string;
    hideDuration: number;
    hideEasing: string;
    closeDuration: number | false;
    closeEasing: string | false;
    extendedTimeOut: number;
    iconClasses: Record<NotificationType, string>;
    iconClass?: string;
    positionClass: string;
    timeOut: number;
    titleClass: string;
    messageClass: string;
    escapeHtml: boolean;
    target: string | Element;
    closeClass: string;
    newestOnTop: boolean;
    preventDuplicates: boolean;
    progressBar: boolean;
    progressClass: string;
    rtl: boolean;
    onShown?: () => void;
    onHidden?: () => void;
    onCloseClick?: (event: MouseEvent) => void;
    onclick?: (event: MouseEvent) => void;
    [key: string]: unknown;
}

interface ActiveToastRecord {
    options: ResolvedNotificationOptions;
    event: NotificationEvent;
    timer: ReturnType<typeof setTimeout> | undefined;
    progressTimer: ReturnType<typeof setInterval> | undefined;
    animationTimer?: ReturnType<typeof setTimeout>;
    showing: boolean;
    dismissing?: boolean;
    afterShow?: () => void;
}

export interface NotificationFacade {
    getContainer: (options?: NotificationOptions, create?: boolean) => HTMLElement | null;
    clear: (toast?: unknown, options?: { force?: boolean }) => void;
    remove: (toast?: unknown) => void;
    error: (message?: unknown, title?: unknown, options?: NotificationOptions) => HTMLDivElement | undefined;
    info: (message?: unknown, title?: unknown, options?: NotificationOptions) => HTMLDivElement | undefined;
    success: (message?: unknown, title?: unknown, options?: NotificationOptions) => HTMLDivElement | undefined;
    warning: (message?: unknown, title?: unknown, options?: NotificationOptions) => HTMLDivElement | undefined;
}

export interface NotificationsSingleton extends NotificationFacade {
    options: NotificationOptions;
    subscribe: (callback: ((event: NotificationEvent) => void) | undefined) => void;
    native: NotificationFacade;
}

const classes = {
    title: stylex.props(notificationStyles.title).className,
    message: stylex.props(notificationStyles.message).className,
    closeButton: stylex.props(notificationStyles.closeButton).className,
    rtlCloseButton: stylex.props(notificationStyles.rtlCloseButton).className,
    container: stylex.props(notificationStyles.container).className,
    toastBase: stylex.props(notificationStyles.toastBase).className,
    toastSuccess: stylex.props(notificationStyles.toastSuccess).className,
    toastError: stylex.props(notificationStyles.toastError).className,
    toastInfo: stylex.props(notificationStyles.toastInfo).className,
    toastWarning: stylex.props(notificationStyles.toastWarning).className,
    progress: stylex.props(notificationStyles.progress).className,
    topCenter: stylex.props(notificationStyles.topCenter).className,
    bottomCenter: stylex.props(notificationStyles.bottomCenter).className,
    topFullWidth: stylex.props(notificationStyles.topFullWidth).className,
    bottomFullWidth: stylex.props(notificationStyles.bottomFullWidth).className,
    topLeft: stylex.props(notificationStyles.topLeft).className,
    topRight: stylex.props(notificationStyles.topRight).className,
    bottomRight: stylex.props(notificationStyles.bottomRight).className,
    bottomLeft: stylex.props(notificationStyles.bottomLeft).className,
    infoIcon: stylex.props(notificationStyles.infoIcon).className,
    errorIcon: stylex.props(notificationStyles.errorIcon).className,
    successIcon: stylex.props(notificationStyles.successIcon).className,
    warningIcon: stylex.props(notificationStyles.warningIcon).className,
};

const positionClasses: Record<string, string | undefined> = {
    'toast-top-center': classes.topCenter,
    'toast-bottom-center': classes.bottomCenter,
    'toast-top-full-width': classes.topFullWidth,
    'toast-bottom-full-width': classes.bottomFullWidth,
    'toast-top-left': classes.topLeft,
    'toast-top-right': classes.topRight,
    'toast-bottom-right': classes.bottomRight,
    'toast-bottom-left': classes.bottomLeft,
};

const typeStyles: Record<NotificationType, (string | undefined)[]> = {
    error: [classes.toastError, classes.errorIcon],
    info: [classes.toastInfo, classes.infoIcon],
    success: [classes.toastSuccess, classes.successIcon],
    warning: [classes.toastWarning, classes.warningIcon],
};

// DOM rendering and toast handles are native.
const defaults: ResolvedNotificationOptions = {
    tapToDismiss: true,
    toastClass: 'toast',
    containerId: 'toast-container',
    closeButton: false,
    closeOnHover: true,
    showDuration: 300,
    showEasing: 'swing',
    hideDuration: 1000,
    hideEasing: 'swing',
    closeDuration: false,
    closeEasing: false,
    extendedTimeOut: 1000,
    iconClasses: { error: 'toast-error', info: 'toast-info', success: 'toast-success', warning: 'toast-warning' },
    positionClass: 'toast-top-right',
    timeOut: 5000,
    titleClass: 'toast-title',
    messageClass: 'toast-message',
    escapeHtml: true,
    target: 'body',
    closeClass: 'toast-close-button',
    newestOnTop: true,
    preventDuplicates: false,
    progressBar: false,
    progressClass: 'toast-progress',
    rtl: false,
};

const active = new Map<HTMLElement, ActiveToastRecord>();
let subscriber: ((event: NotificationEvent) => void) | undefined;
let previousMessage: unknown;
let nextId = 0;

function className(element: Element, value: string | undefined): void {
    if (!value) return;
    for (const name of String(value).split(/\s+/).filter(Boolean)) {
        if (!element.classList.contains(name)) element.classList.add(name);
    }
}

function styleContainer(container: Element, positionClass: string): void {
    className(container, classes.container);
    for (const [name, value] of Object.entries(positionClasses)) className(container, name === positionClass ? value : undefined);
}

function getNativeContainer(options?: NotificationOptions, create = false): HTMLElement | null {
    const settings: ResolvedNotificationOptions = { ...defaults, ...notifications.options, ...options };
    let container = document.getElementById(settings.containerId);
    if (!container && create) {
        container = document.createElement('div');
        container.setAttribute('id', settings.containerId);
        if (settings.positionClass) container.className = settings.positionClass;
        let target: Element | null = typeof settings.target === 'string' ? document.querySelector(settings.target) : settings.target;
        // A cleared last toast removes its container. Recreate it in the open
        // dialog rather than behind the browser's modal top layer.
        if (target === document.body) {
            target = Array.from(document.querySelectorAll?.('dialog[open]:not([closing])') ?? []).pop() || target;
        }
        target?.append(container);
    }
    if (container) styleContainer(container, settings.positionClass);
    return container;
}

export function setNotificationHtml(parent: Element, value: unknown): void {
    const fragment = DOMPurify.sanitize(String(value), { RETURN_DOM_FRAGMENT: true });
    parent.replaceChildren(...(fragment ? [fragment] : []));
}

function appendContent(parent: Element, value: unknown, escapeHtml: boolean): void {
    // Move explicit DOM nodes so their event listeners and mutable state survive.
    if (value && typeof value === 'object' && 'nodeType' in value && (value as Node).nodeType) {
        parent.append(value as Node);
    } else if (escapeHtml) {
        parent.textContent = String(value);
    } else {
        setNotificationHtml(parent, value);
    }
}

function finishRemoval(element: HTMLElement, notify: boolean): void {
    const record = active.get(element);
    if (!record) return;
    clearTimeout(record.timer);
    clearInterval(record.progressTimer);
    clearTimeout(record.animationTimer);
    active.delete(element);
    const container = element.parentNode as Element | null;
    element.remove();
    if (container && !container.children.length) {
        container.remove();
        previousMessage = undefined;
    }
    if (notify) {
        record.options.onHidden?.();
        record.event.state = 'hidden';
        record.event.endTime = new Date();
        subscriber?.(record.event);
    }
}

// CSS transitions leave the final opacity to the compiled notification styles,
// including its hover rule. The queued operations mirror jQuery's fade queue.
function animate(
    element: HTMLElement,
    record: ActiveToastRecord,
    fadeIn: boolean,
    duration: number | false,
    easing: string | false,
    complete: () => void,
): void {
    const milliseconds = Math.max(0, Number(duration) || 0);
    if (fadeIn) element.style.opacity = '0';
    if (!milliseconds) {
        element.style.opacity = fadeIn ? '' : '0';
        complete();
        return;
    }
    element.style.transition = 'none';
    // Commit the initial style before starting the transition.
    element.getBoundingClientRect();
    const timing = easing === 'linear' ? 'linear' : 'cubic-bezier(0.445, 0.05, 0.55, 0.95)';
    element.style.transition = `opacity ${milliseconds}ms ${timing}`;
    element.style.opacity = fadeIn ? '' : '0';
    record.animationTimer = setTimeout(() => {
        element.style.transition = '';
        complete();
    }, milliseconds);
}

function removeToast(element: HTMLElement, force = false, notify = false, close = false): boolean {
    const record = active.get(element);
    if (!record || record.dismissing || (!force && document.activeElement !== element && element.contains(document.activeElement))) return false;
    record.dismissing = true;
    clearTimeout(record.timer);
    clearInterval(record.progressTimer);
    const duration = close && record.options.closeDuration !== false ? record.options.closeDuration : record.options.hideDuration;
    const easing = close && record.options.closeEasing !== false ? record.options.closeEasing : record.options.hideEasing;
    const hide = () => animate(element, record, false, duration, easing, () => finishRemoval(element, notify));
    if (record.showing) record.afterShow = hide; else hide();
    return true;
}

function unwrapToast(toast: unknown): HTMLElement | undefined {
    if (!toast || typeof toast !== 'object') return undefined;
    if ('nodeType' in toast && (toast as Node).nodeType) return toast as HTMLElement;
    const indexed = (toast as Record<number, unknown>)[0];
    return indexed && typeof indexed === 'object' && 'nodeType' in indexed ? (indexed as HTMLElement) : undefined;
}

function clear(toast?: unknown, options?: { force?: boolean }): void {
    const element = unwrapToast(toast);
    if (toast != null) {
        if (element) removeToast(element, !!options?.force);
        return;
    }
    for (const item of [...active.keys()].reverse()) removeToast(item);
}

function show(type: NotificationType, message?: unknown, title?: unknown, override?: NotificationOptions): HTMLDivElement | undefined {
    const options: ResolvedNotificationOptions = { ...defaults, ...notifications.options, ...override };
    if (options.preventDuplicates) {
        if (message === previousMessage) return undefined;
        previousMessage = message;
    }
    const container = getNativeContainer(options, true);
    if (!container) return undefined;
    const element = document.createElement('div');
    element.className = `${options.toastClass} ${override?.iconClass || options.iconClasses[type]}`;
    className(element, classes.toastBase);
    className(element, classes.container);
    for (const value of typeStyles[type] ?? []) className(element, value);
    if (options.rtl) element.classList.add('rtl');
    element.setAttribute('aria-live', type === 'success' || type === 'info' ? 'polite' : 'assertive');

    let progress: HTMLDivElement | undefined;
    if (options.progressBar) {
        progress = document.createElement('div');
        progress.className = options.progressClass;
        className(progress, classes.progress);
        element.append(progress);
    }
    if (options.closeButton) {
        const close = document.createElement('button');
        close.setAttribute('type', 'button');
        close.setAttribute('role', 'button');
        close.className = options.closeClass;
        className(close, classes.closeButton);
        if (options.rtl) className(close, classes.rtlCloseButton);
        close.textContent = '×';
        close.addEventListener('click', event => {
            event.stopPropagation();
            options.onCloseClick?.(event);
            removeToast(element, true, true, true);
        });
        element.prepend(close);
    }
    if (title) {
        const heading = document.createElement('div');
        heading.className = options.titleClass;
        className(heading, classes.title);
        appendContent(heading, title, options.escapeHtml);
        element.append(heading);
    }
    if (message) {
        const content = document.createElement('div');
        content.className = options.messageClass;
        className(content, classes.message);
        appendContent(content, message, options.escapeHtml);
        element.append(content);
    }
    if (options.newestOnTop) container.prepend(element); else container.append(element);

    const event: NotificationEvent = { toastId: ++nextId, state: 'visible', startTime: new Date(), options, map: { type, iconClass: override?.iconClass || options.iconClasses[type], message, optionsOverride: override, title } };
    const record: ActiveToastRecord = { options, event, timer: undefined, progressTimer: undefined, showing: true };
    active.set(element, record);

    animate(element, record, true, options.showDuration, options.showEasing, () => {
        record.showing = false;
        options.onShown?.();
        record.afterShow?.();
    });

    function schedule(delay: number): void {
        clearTimeout(record.timer);
        clearInterval(record.progressTimer);
        record.timer = setTimeout(() => removeToast(element, false, true), delay);
        if (progress && delay > 0) {
            const end = Date.now() + Number(delay);
            record.progressTimer = setInterval(() => { progress.style.width = `${(end - Date.now()) / delay * 100}%`; }, 10);
        }
    }

    if (options.timeOut > 0) schedule(options.timeOut);
    if (options.closeOnHover) {
        element.addEventListener('mouseenter', () => { clearTimeout(record.timer); clearInterval(record.progressTimer); });
        element.addEventListener('mouseleave', () => { if (options.timeOut > 0 || options.extendedTimeOut > 0) schedule(options.extendedTimeOut); });
    }
    if (options.onclick || options.tapToDismiss) {
        element.addEventListener('click', clickEvent => {
            options.onclick?.(clickEvent);
            removeToast(element, false, true);
        });
    }
    subscriber?.(event);
    return element;
}

const levelMethods = {
    error(message?: unknown, title?: unknown, options?: NotificationOptions): HTMLDivElement | undefined { return show('error', message, title, options); },
    info(message?: unknown, title?: unknown, options?: NotificationOptions): HTMLDivElement | undefined { return show('info', message, title, options); },
    success(message?: unknown, title?: unknown, options?: NotificationOptions): HTMLDivElement | undefined { return show('success', message, title, options); },
    warning(message?: unknown, title?: unknown, options?: NotificationOptions): HTMLDivElement | undefined { return show('warning', message, title, options); },
};

function remove(toast?: unknown): void {
    const element = unwrapToast(toast);
    if (element) {
        if (document.activeElement === element || !element.contains(document.activeElement)) finishRemoval(element, false);
    } else {
        for (const item of active.keys()) finishRemoval(item, false);
    }
}

const nativeFacade: NotificationFacade = {
    getContainer: getNativeContainer,
    clear,
    remove,
    ...levelMethods,
};

const notifications: NotificationsSingleton = {
    options: {},
    clear,
    remove,
    getContainer: getNativeContainer,
    subscribe(callback) { subscriber = callback; },
    ...levelMethods,
    native: nativeFacade,
};

declare global {
    var emberDeskNotifications: NotificationsSingleton | undefined;
}

// React panels use the named bridge to avoid bundling a second singleton.
globalThis.emberDeskNotifications = notifications;

export { notifications };
export default notifications;
