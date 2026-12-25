/**
 * Compiled owner for the action-loader subsystem.
 */
import * as stylex from '@stylexjs/stylex';
import { actionLoaderStyles } from '@/styles/action-loader.styles';

import toastr from '../notifications.ts';
import { inlineSvgIcon } from '../icons/inline-svg';
import { t } from '../i18n/runtime.ts';
import { stopGeneration } from '../generation/facade.ts';
import { Popup, POPUP_RESULT, POPUP_TYPE } from '../dialogs/popup.ts';
import { shouldAnimateOverlayHide } from '../startup-helpers.ts';

const classes = {
    spinner: stylex.props(actionLoaderStyles.spinner).className,
    toast: stylex.props(actionLoaderStyles.toast).className,
    message: stylex.props(actionLoaderStyles.message).className,
    stop: stylex.props(actionLoaderStyles.stop).className,
    toastContainer: stylex.props(actionLoaderStyles.toastContainer).className,
    overlayMessage: stylex.props(actionLoaderStyles.overlayMessage).className,
};

export const ActionLoaderToastMode = {
    NONE: 'none',
    STATIC: 'static',
    STOPPABLE: 'stoppable',
} as const;

export type ActionLoaderToastModeValue = (typeof ActionLoaderToastMode)[keyof typeof ActionLoaderToastMode];

export interface ActionLoaderOptions {
    blocking?: boolean;
    toastMode?: ActionLoaderToastModeValue | (string & {});
    slug?: string | null;
    message?: string;
    title?: string;
    stopTooltip?: string;
    overlayContent?: string | HTMLElement | null;
    overlayHideMode?: 'auto' | 'immediate';
    onStop?: ((this: ActionLoaderHandle) => unknown) | null;
    onHide?: ((this: ActionLoaderHandle) => unknown) | null;
    predisposed?: boolean;
}

let loaderIdCounter = 0;
const activeHandles = new Set<ActionLoaderHandle>();

function generateLoaderId(): string {
    return `loader_${++loaderIdCounter}`;
}

function hasBlockingLoaders(): boolean {
    for (const handle of activeHandles) {
        if (handle.isBlocking && handle.isActive) return true;
    }
    return false;
}

function className(element: Element, value: string | undefined): void {
    if (value) element.className = `${element.className} ${value}`.trim();
}

export class ActionLoaderHandle {
    static get EMPTY(): ActionLoaderHandle {
        return new ActionLoaderHandle({ predisposed: true });
    }

    #id: string | undefined;
    #slug: string | null = null;
    #toast: any = null;
    #onStop: ((this: ActionLoaderHandle) => unknown) | null = null;
    #onHide: ((this: ActionLoaderHandle) => unknown) | null = null;
    #blocking = true;
    #overlayHideMode: 'auto' | 'immediate' = 'auto';
    #disposed = false;

    constructor({
        blocking = true,
        toastMode = ActionLoaderToastMode.STOPPABLE,
        slug = null,
        message: toastMessage = t`Generating...`,
        title = '',
        stopTooltip = t`Stop`,
        overlayContent = null,
        overlayHideMode = 'auto',
        onStop = null,
        onHide = null,
        predisposed = false,
    }: ActionLoaderOptions = {}) {
        if (predisposed) {
            this.#disposed = true;
            return;
        }

        this.#id = generateLoaderId();
        this.#slug = slug;
        this.#blocking = blocking;
        this.#overlayHideMode = overlayHideMode;
        this.#onStop = onStop;
        this.#onHide = onHide;

        if (!blocking && toastMode === ActionLoaderToastMode.NONE && !overlayContent) {
            console.warn('[ActionLoader] Non-blocking loader created without a toast. This loader will not be visible to the user.');
        }

        if (blocking && !hasBlockingLoaders() && !isOverlayDisplayed()) {
            showOverlay(overlayContent, toastMessage);
        }

        activeHandles.add(this);

        if (toastMode !== ActionLoaderToastMode.NONE) {
            this.#createToast(toastMessage, title, toastMode, stopTooltip);
        }
    }

    #createToast(toastMessage: string, title: string, toastMode: string, stopTooltip: string): void {
        const toastContent = document.createElement('div');
        toastContent.className = 'action-loader-toast';
        className(toastContent, classes.toast);

        if (this.#slug) toastContent.dataset.slug = this.#slug;
        if (this.#id) toastContent.dataset.loaderId = this.#id;
        toastContent.dataset.blocking = this.#blocking.toString();

        const messageSpan = document.createElement('span');
        messageSpan.className = 'action-loader-message';
        className(messageSpan, classes.message);
        messageSpan.textContent = toastMessage;
        toastContent.appendChild(messageSpan);

        if (toastMode === ActionLoaderToastMode.STOPPABLE) {
            const stopButton = document.createElement('button');
            stopButton.type = 'button';
            stopButton.className = 'action-loader-stop interactable';
            stopButton.innerHTML = inlineSvgIcon('stop-circle');
            className(stopButton, classes.stop);
            stopButton.title = stopTooltip;
            stopButton.setAttribute('aria-label', stopTooltip);
            stopButton.addEventListener('click', event => {
                event.preventDefault();
                event.stopPropagation();
                void this.stop();
            });
            toastContent.appendChild(stopButton);
        }

        this.#toast = toastr.info(toastContent, title, {
            timeOut: 0,
            extendedTimeOut: 0,
            tapToDismiss: false,
            escapeHtml: false,
        });

        // toastr adopts the DOM node into the real toast parent. StyleX classes
        // are attached to that container instead of relying on a CSS :has()
        // selector from a stylesheet that may not be loaded yet.
        const actualContainer = toastContent.closest('.toast');
        if (actualContainer) className(actualContainer, classes.toastContainer);
    }

    #clearToast(): void {
        if (this.#toast) {
            toastr.clear(this.#toast, { force: true });
            this.#toast = null;
        }
    }

    async #dispose(): Promise<void> {
        if (this.#disposed) return;
        this.#disposed = true;
        this.#clearToast();
        activeHandles.delete(this);
        if (this.#blocking && !hasBlockingLoaders()) {
            await hideOverlay({ immediate: this.#overlayHideMode === 'immediate' });
        }
    }

    get id(): string | undefined { return this.#id; }
    get slug(): string | null { return this.#slug; }
    get isActive(): boolean { return !this.#disposed; }
    get isBlocking(): boolean { return this.#blocking; }

    async #runLifecycleCallback(callback: (this: ActionLoaderHandle) => unknown, label: string): Promise<void> {
        try {
            await callback.call(this);
        } catch (error) {
            console.error(`Error executing ${label} handler`, error);
        }
    }

    async stop(): Promise<void> {
        if (this.#disposed) return;
        if (this.#onStop) {
            await this.#runLifecycleCallback(this.#onStop, 'onStop');
        } else {
            stopGeneration();
        }
        await this.#dispose();
    }

    async hide(): Promise<void> {
        if (this.#disposed) return;
        if (this.#onHide) {
            await this.#runLifecycleCallback(this.#onHide, 'onHide');
        }
        await this.#dispose();
    }
}

export function showActionLoader(options: ActionLoaderOptions = {}): ActionLoaderHandle {
    return new ActionLoaderHandle(options);
}

export async function hideActionLoader(handle: ActionLoaderHandle | null = null): Promise<boolean> {
    if (handle instanceof ActionLoaderHandle) {
        if (handle.isActive) {
            await handle.hide();
            return true;
        }
        return false;
    }
    const handles = getActiveLoaderHandles();
    for (const active of handles) await active.hide();
    return handles.length > 0;
}

export function getActiveLoaderHandles(): ActionLoaderHandle[] {
    return Array.from(activeHandles);
}

export function getLoaderHandleById(id: string): ActionLoaderHandle | undefined {
    for (const handle of activeHandles) {
        if (handle.id === id) return handle;
    }
    return undefined;
}

export const loader = {
    show: showActionLoader,
    hide: hideActionLoader,
    active: getActiveLoaderHandles,
    get: getLoaderHandleById,
    isBlocking: isOverlayDisplayed,
    ToastMode: ActionLoaderToastMode,
    Handle: ActionLoaderHandle,
    createOverlay: createDefaultLoaderOverlay,
};

let loaderPopup: Popup | null = null;
let preloaderYoinked = false;

export function createDefaultLoaderOverlay(): HTMLDivElement {
    const loaderElement = document.createElement('div');
    loaderElement.id = 'loader';
    const spinnerElement = document.createElement('div');
    spinnerElement.id = 'load-spinner';
    spinnerElement.className = 'action-loader-spinner';
    spinnerElement.innerHTML = inlineSvgIcon('gear', { size: '2.5em' });
    className(spinnerElement, classes.spinner);
    loaderElement.appendChild(spinnerElement);
    return loaderElement;
}

function getOverlayContent(customContent: string | HTMLElement | null): string | HTMLElement {
    if (typeof customContent === 'string') return customContent;
    if (customContent instanceof HTMLElement) return customContent;
    return createDefaultLoaderOverlay();
}

function isOverlayDisplayed(): boolean {
    return !!loaderPopup;
}

function showOverlay(customContent: string | HTMLElement | null = null, message = t`Generating...`): void {
    if (loaderPopup) void loaderPopup.complete(POPUP_RESULT.CANCELLED);
    const content = getOverlayContent(customContent);
    if (!customContent && content instanceof HTMLElement) {
        const status = document.createElement('p');
        status.className = 'action-loader-overlay-message';
        className(status, classes.overlayMessage);
        status.textContent = message;
        status.setAttribute('role', 'status');
        content.appendChild(status);
    }
    loaderPopup = new Popup(content, POPUP_TYPE.DISPLAY, null, {
        allowEscapeClose: false,
        transparent: true,
        animation: 'none',
        wide: true,
        large: true,
    });
    loaderPopup.dlg.setAttribute('aria-busy', 'true');
    loaderPopup.dlg.setAttribute('aria-label', message);
    loaderPopup.dlg.removeAttribute('aria-labelledby');
    if (loaderPopup.closeButton) {
        loaderPopup.closeButton.style.display = 'none';
    }
    void loaderPopup.show();
}

async function hideOverlay({ immediate = false } = {}): Promise<void> {
    if (!loaderPopup) return;
    return new Promise<void>(resolve => {
        const loaderElement = document.getElementById('loader');
        const spinnerElement = document.getElementById('load-spinner');
        if (!loaderElement) {
            console.warn('Loader element not found, skipping animation');
            cleanup();
            return;
        }
        const transitionDuration = spinnerElement ? getComputedStyle(spinnerElement).transitionDuration : '0s';
        const hasTransitions = shouldAnimateOverlayHide({ transitionDuration, immediate });
        if (hasTransitions) {
            const events = ['transitionend', 'webkitTransitionEnd', 'oTransitionEnd', 'MSTransitionEnd'];
            void new Promise<void>(done => {
                const finish = () => {
                    clearTimeout(timeout);
                    for (const event of events) loaderElement.removeEventListener(event, finish);
                    done();
                };
                const timeout = setTimeout(finish, 500);
                for (const event of events) loaderElement.addEventListener(event, finish);
            }).finally(cleanup);
        } else {
            cleanup();
        }

        loaderElement.style.filter = 'blur(15px)';
        loaderElement.style.opacity = '0';

        function cleanup() {
            loaderElement?.remove();
            yoinkPreloader();
            const activePopup = loaderPopup;
            if (!activePopup) {
                resolve();
                return;
            }
            activePopup.complete(POPUP_RESULT.AFFIRMATIVE)
                .catch(error => console.error('Error completing loaderPopup:', error))
                .finally(() => {
                    if (loaderPopup === activePopup) {
                        loaderPopup = null;
                    }
                    resolve();
                });
        }
    });
}

function yoinkPreloader(): void {
    if (preloaderYoinked) return;
    document.getElementById('preloader')?.remove();
    preloaderYoinked = true;
}
