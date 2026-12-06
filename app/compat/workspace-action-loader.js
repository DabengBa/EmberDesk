/**
 * Compiled owner for the action-loader subsystem.
 *
 * The original browser URL (`/scripts/action-loader.js`) re-exports this entry,
 * so every existing JS caller keeps the same module identity and synchronous
 * named exports. Native services are deliberately imported from `/scripts/...`
 * so this entry shares their live state instead of bundling duplicate copies.
 */
import * as stylex from '@stylexjs/stylex';
import { actionLoaderStyles } from '@/styles/action-loader.styles';

import toastr from '/scripts/notifications.js';
import { t } from '/scripts/i18n.js';
import { requestWorkspaceStopGeneration } from './workspace-runtime.js';
import { Popup, POPUP_RESULT, POPUP_TYPE } from '/scripts/popup.js';
import { shouldAnimateOverlayHide } from '/scripts/startup-helpers.js';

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
};

let loaderIdCounter = 0;
const activeHandles = new Set();

function generateLoaderId() {
    return `loader_${++loaderIdCounter}`;
}

function hasBlockingLoaders() {
    for (const handle of activeHandles) {
        if (handle.isBlocking && handle.isActive) return true;
    }
    return false;
}

function className(element, value) {
    if (value) element.className = `${element.className} ${value}`.trim();
}

export class ActionLoaderHandle {
    static get EMPTY() {
        return new ActionLoaderHandle({ predisposed: true });
    }

    #id;
    #slug = null;
    #toast = null;
    #onStop = null;
    #onHide = null;
    #blocking = true;
    #overlayHideMode = 'auto';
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
    } = {}) {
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

    #createToast(toastMessage, title, toastMode, stopTooltip) {
        const toastContent = document.createElement('div');
        toastContent.className = 'action-loader-toast';
        className(toastContent, classes.toast);

        if (this.#slug) toastContent.dataset.slug = this.#slug;
        toastContent.dataset.loaderId = this.#id;
        toastContent.dataset.blocking = this.#blocking.toString();

        const messageSpan = document.createElement('span');
        messageSpan.className = 'action-loader-message';
        className(messageSpan, classes.message);
        messageSpan.textContent = toastMessage;
        toastContent.appendChild(messageSpan);

        if (toastMode === ActionLoaderToastMode.STOPPABLE) {
            const stopButton = document.createElement('button');
            stopButton.type = 'button';
            stopButton.className = 'fa-solid fa-stop-circle action-loader-stop interactable';
            className(stopButton, classes.stop);
            stopButton.title = stopTooltip;
            stopButton.setAttribute('aria-label', stopTooltip);
            stopButton.addEventListener('click', event => {
                event.preventDefault();
                event.stopPropagation();
                this.stop();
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

    #clearToast() {
        if (this.#toast) {
            toastr.clear(this.#toast, { force: true });
            this.#toast = null;
        }
    }

    async #dispose() {
        if (this.#disposed) return;
        this.#disposed = true;
        this.#clearToast();
        activeHandles.delete(this);
        if (this.#blocking && !hasBlockingLoaders()) {
            await hideOverlay({ immediate: this.#overlayHideMode === 'immediate' });
        }
    }

    get id() { return this.#id; }
    get slug() { return this.#slug; }
    get isActive() { return !this.#disposed; }
    get isBlocking() { return this.#blocking; }

    async stop() {
        if (this.#disposed) return;
        if (this.#onStop) {
            try {
                await this.#onStop();
            } catch (error) {
                console.error('Error executing onStop handler', error);
            }
        } else {
            requestWorkspaceStopGeneration();
        }
        await this.#dispose();
    }

    async hide() {
        if (this.#disposed) return;
        if (this.#onHide) {
            try {
                await this.#onHide();
            } catch (error) {
                console.error('Error executing onHide handler', error);
            }
        }
        await this.#dispose();
    }
}

export function showActionLoader(options = {}) {
    return new ActionLoaderHandle(options);
}

export async function hideActionLoader(handle = null) {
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

export function getActiveLoaderHandles() {
    return Array.from(activeHandles);
}

export function getLoaderHandleById(id) {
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

let loaderPopup = null;
let preloaderYoinked = false;

export function createDefaultLoaderOverlay() {
    const loaderElement = document.createElement('div');
    loaderElement.id = 'loader';
    const spinnerElement = document.createElement('div');
    spinnerElement.id = 'load-spinner';
    spinnerElement.className = 'fa-solid fa-gear fa-spin fa-3x';
    className(spinnerElement, classes.spinner);
    loaderElement.appendChild(spinnerElement);
    return loaderElement;
}

function getOverlayContent(customContent) {
    if (typeof customContent === 'string') return customContent;
    if (customContent instanceof HTMLElement) return customContent;
    return createDefaultLoaderOverlay();
}

function isOverlayDisplayed() {
    return !!loaderPopup;
}

function showOverlay(customContent = null, message = t`Generating...`) {
    if (loaderPopup) loaderPopup.complete(POPUP_RESULT.CANCELLED);
    const content = getOverlayContent(customContent);
    if (!customContent) {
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
    loaderPopup.closeButton.style.display = 'none';
    loaderPopup.show();
}

async function hideOverlay({ immediate = false } = {}) {
    if (!loaderPopup) return;
    return new Promise(resolve => {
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
            new Promise(done => {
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
            loaderElement.remove();
            yoinkPreloader();
            loaderPopup.complete(POPUP_RESULT.AFFIRMATIVE)
                .catch(error => console.error('Error completing loaderPopup:', error))
                .finally(() => {
                    loaderPopup = null;
                    resolve();
                });
        }
    });
}

function yoinkPreloader() {
    if (preloaderYoinked) return;
    document.getElementById('preloader')?.remove();
    preloaderYoinked = true;
}
