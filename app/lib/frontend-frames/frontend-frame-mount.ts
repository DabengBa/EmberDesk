import {
    FRONTEND_FRAME_EVENTS, FRONTEND_FRAME_IFRAME_CLASS, FRONTEND_FRAME_SLOT_ATTR,
    FRONTEND_FRAME_SLOT_CLASS, FRONTEND_CODE_TOGGLE_CLASS, FRONTEND_CODE_COLLAPSED_ATTR,
    appendPresentationClass, findFrontendBlocks, isFrontendContent,
    normalizeFrontendFramesSettings, unmountFrontendFrames, unmountFrontendSlot,
} from './frontend-frame-base.ts';
import { expandedBlockKeys } from './frontend-frame-expanded.ts';
import { applyCardHeight, frameSourceSignature, getCachedFrontendFrameHeight, mountedCardWindows, listeningForCardHeight, setListeningForCardHeight } from './frontend-frame-cache.ts';
import { withCardHelpers } from './frontend-frame-scripts.ts';

export interface FrontendFramePresentationClasses {
    slot?: string;
    iframe?: string;
    codeToggle?: string;
}

export interface FrontendFrameContext {
    /** Raw or normalized `power_user.frontend_frames` */
    settings?: unknown;
    /** Show a toggle rather than executing historical HTML */
    deferred?: boolean;
    /** Pre-mount depth eligibility (default true) */
    eligible?: boolean;
    /** Owning message id */
    messageId?: string | number;
    /** Stable identity across message index changes */
    frameIdSeed?: string;
    /** Host-only lifecycle emitter */
    emit?: (eventName: string, frameId: string) => void;
    /** Optional label translator */
    translate?: (text: string) => string;
    /**
     * Compiled StyleX class names supplied by the presentation owner; appended
     * to the real DOM nodes without changing DOM markers or lifecycle.
     */
    presentationClasses?: FrontendFramePresentationClasses;
}

function expandedKey(kind: string, messageId: string, index: number): string {
    return `${kind}::${String(messageId)}::${index}`;
}

/**
 * Adds a collapse/expand toggle to a non-frontend `<pre>` (`collapse_code_block: 'all'`).
 */
function decoratePlainCodeBlock(
    pre: HTMLPreElement,
    expandKey: string,
    translate: (text: string) => string,
    presentationClasses: FrontendFramePresentationClasses,
): void {
    if (!(pre instanceof HTMLElement) || pre.hasAttribute(FRONTEND_CODE_COLLAPSED_ATTR)) {
        return;
    }
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = FRONTEND_CODE_TOGGLE_CLASS;
    appendPresentationClass(toggle, presentationClasses?.codeToggle);
    toggle.addEventListener('click', () => {
        const hidden = pre.style.display === 'none';
        pre.style.display = hidden ? '' : 'none';
        toggle.textContent = hidden ? translate('Hide code block') : translate('Show code block');
        toggle.setAttribute('aria-expanded', String(hidden));
        if (hidden) {
            expandedBlockKeys.add(expandKey);
        } else {
            expandedBlockKeys.delete(expandKey);
        }
    });
    const expanded = expandedBlockKeys.has(expandKey);
    toggle.textContent = expanded ? translate('Hide code block') : translate('Show code block');
    toggle.setAttribute('aria-expanded', String(expanded));
    pre.setAttribute(FRONTEND_CODE_COLLAPSED_ATTR, '1');
    pre.style.display = expanded ? '' : 'none';
    pre.parentNode?.insertBefore(toggle, pre);
}

/**
 * Mounts one isolated iframe, retaining its source in an inert template for teardown.
 */
function mountFrontendSlot(
    pre: HTMLPreElement,
    frameId: string,
    emit: FrontendFrameContext['emit'],
    presentationClasses: FrontendFramePresentationClasses,
    deferred: boolean,
    translate: (text: string) => string,
): void {
    const slot = document.createElement('div');
    slot.className = FRONTEND_FRAME_SLOT_CLASS;
    appendPresentationClass(slot, presentationClasses?.slot);
    slot.setAttribute(FRONTEND_FRAME_SLOT_ATTR, frameId);

    const source = document.createElement('template');
    pre.replaceWith(slot);
    source.content.appendChild(pre);
    slot.appendChild(source);
    const open = () => renderFrontendFrame(slot, pre, frameId, emit, presentationClasses);
    if (!deferred) {
        open();
        return;
    }

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.dataset.htmlToggle = '';
    appendPresentationClass(toggle, presentationClasses?.codeToggle);
    const label = (expanded: boolean) => {
        toggle.textContent = expanded ? translate('Collapse HTML') : translate('Expand HTML');
        toggle.setAttribute('aria-expanded', String(expanded));
    };
    label(false);
    toggle.addEventListener('click', () => {
        const frame = slot.querySelector('iframe');
        if (frame) frame.remove();
        else open();
        label(!frame);
    });
    slot.prepend(toggle);
}

function renderFrontendFrame(
    slot: HTMLDivElement,
    pre: HTMLPreElement,
    frameId: string,
    emit: FrontendFrameContext['emit'],
    presentationClasses: FrontendFramePresentationClasses,
): void {
    const iframe = document.createElement('iframe');
    iframe.className = FRONTEND_FRAME_IFRAME_CLASS;
    appendPresentationClass(iframe, presentationClasses?.iframe);
    iframe.title = frameId;
    // Do not mint an app-origin blob URL for untrusted executable documents.
    iframe.setAttribute('sandbox', 'allow-scripts');
    const rawSource = pre.textContent ?? '';
    const sourceSig = frameSourceSignature(rawSource);
    if (iframe.dataset) {
        iframe.dataset.edSourceSig = sourceSig;
    }
    const cachedHeight = getCachedFrontendFrameHeight(frameId, sourceSig);
    if (cachedHeight != null) {
        iframe.style.height = `${cachedHeight}px`;
        if (iframe.dataset) {
            iframe.dataset.edCachedUntil = String(Date.now() + 300);
        }
    }
    iframe.srcdoc = withCardHelpers(rawSource);
    iframe.addEventListener('load', () => emit?.(FRONTEND_FRAME_EVENTS.ended, frameId));

    emit?.(FRONTEND_FRAME_EVENTS.started, frameId);
    slot.appendChild(iframe);
    if (iframe.contentWindow) {
        mountedCardWindows.set(iframe.contentWindow, iframe);
        if (!listeningForCardHeight) {
            window.addEventListener('message', applyCardHeight);
            setListeningForCardHeight(true);
        }
    }
}

/**
 * Scans `mesTextEl` for frontend `<pre>` blocks and mounts isolated frames.
 * Idempotent: already-slotted blocks are skipped, and ineligible/disabled calls
 * remove any previously mounted frames under the root.
 */
export function mountFrontendFrames(mesTextEl: Element | null | undefined, ctx: FrontendFrameContext = {}): number {
    if (!mesTextEl || typeof mesTextEl.querySelectorAll !== 'function') {
        return 0;
    }
    const settings = normalizeFrontendFramesSettings(ctx.settings);
    const translate = typeof ctx.translate === 'function' ? ctx.translate : (text: string) => text;
    const presentationClasses = ctx.presentationClasses ?? {};

    if (!settings.enabled || ctx.eligible === false) {
        unmountFrontendFrames(mesTextEl);
        return 0;
    }

    const messageId = String(ctx.messageId ?? mesTextEl.closest('.mes')?.getAttribute('mesid') ?? '');
    const frameIdSeed = String(ctx.frameIdSeed ?? messageId);

    if (settings.collapse_code_block === 'all') {
        let codeIndex = 0;
        mesTextEl.querySelectorAll<HTMLPreElement>('pre').forEach(pre => {
            if (!pre.closest(`.${FRONTEND_FRAME_SLOT_CLASS}`)) {
                if (!isFrontendContent(pre.textContent)) {
                    decoratePlainCodeBlock(pre, expandedKey('code', frameIdSeed, codeIndex), translate, presentationClasses);
                }
                codeIndex += 1;
            }
        });
    }

    // A row changes policy when a new turn arrives or the saved limit changes.
    // Rescans within the same policy leave live documents and user toggles alone.
    const deferred = ctx.deferred === true;
    for (const slot of mesTextEl.querySelectorAll(`.${FRONTEND_FRAME_SLOT_CLASS}`)) {
        if (Boolean(slot.querySelector('[data-html-toggle]')) !== deferred) unmountFrontendSlot(slot);
    }
    const blocks = findFrontendBlocks(mesTextEl);
    blocks.forEach((pre, index) => {
        const frameId = `ed-frame--${frameIdSeed}--${index}`;
        mountFrontendSlot(pre, frameId, ctx.emit, presentationClasses, deferred, translate);
    });
    return blocks.length;
}
