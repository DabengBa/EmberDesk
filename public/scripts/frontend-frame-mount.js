import {
    FRONTEND_FRAME_EVENTS, FRONTEND_FRAME_IFRAME_CLASS, FRONTEND_FRAME_SLOT_ATTR,
    FRONTEND_FRAME_SLOT_CLASS, FRONTEND_CODE_TOGGLE_CLASS, FRONTEND_CODE_COLLAPSED_ATTR,
    appendPresentationClass, findFrontendBlocks, isFrontendContent,
    normalizeFrontendFramesSettings, unmountFrontendFrames, unmountFrontendSlot,
} from './frontend-frame-base.js';
import { expandedBlockKeys } from './frontend-frame-expanded.js';
import { applyCardHeight, frameSourceSignature, getCachedFrontendFrameHeight, mountedCardWindows, listeningForCardHeight, setListeningForCardHeight } from './frontend-frame-cache.js';
import { withCardHelpers } from './frontend-frame-scripts.js';

/**
 * @typedef {object} FrontendFrameContext
 * @property {object} [settings] Raw or normalized `power_user.frontend_frames`
 * @property {boolean} [deferred] Show a toggle rather than executing historical HTML
 * @property {boolean} [eligible] Pre-mount depth eligibility (default true)
 * @property {string|number} [messageId] Owning message id
 * @property {string} [frameIdSeed] Stable identity across message index changes
 * @property {(eventName:string, frameId:string)=>void} [emit] Host-only lifecycle emitter
 * @property {(text:string)=>string} [translate] Optional label translator
 * @property {{slot?:string, iframe?:string, codeToggle?:string}} [presentationClasses]
 *   Compiled StyleX class names supplied by the presentation owner; appended
 *   to the real DOM nodes without changing DOM markers or lifecycle.
 */

export function expandedKey(kind, messageId, index) {
    return `${kind}::${String(messageId)}::${index}`;
}

/**
 * Adds a collapse/expand toggle to a non-frontend `<pre>` (`collapse_code_block: 'all'`).
 * @param {HTMLPreElement} pre
 * @param {string} expandKey
 * @param {(text:string)=>string} translate
 */
export function decoratePlainCodeBlock(pre, expandKey, translate, presentationClasses) {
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
 * @param {HTMLPreElement} pre
 * @param {string} frameId
 * @param {FrontendFrameContext['emit']} emit
 */
export function mountFrontendSlot(pre, frameId, emit, presentationClasses, deferred, translate) {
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
    const label = expanded => {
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

export function renderFrontendFrame(slot, pre, frameId, emit, presentationClasses) {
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
 * @param {Element|null|undefined} mesTextEl The `.mes_text` host element
 * @param {FrontendFrameContext} [ctx]
 * @returns {number} Number of blocks mounted this call
 */
export function mountFrontendFrames(mesTextEl, ctx = {}) {
    if (!mesTextEl || typeof mesTextEl.querySelectorAll !== 'function') {
        return 0;
    }
    const settings = normalizeFrontendFramesSettings(ctx.settings);
    const translate = typeof ctx.translate === 'function' ? ctx.translate : (text) => text;
    const presentationClasses = ctx.presentationClasses ?? {};

    if (!settings.enabled || ctx.eligible === false) {
        unmountFrontendFrames(mesTextEl);
        return 0;
    }

    const messageId = String(ctx.messageId ?? mesTextEl.closest('.mes')?.getAttribute('mesid') ?? '');
    const frameIdSeed = String(ctx.frameIdSeed ?? messageId);

    if (settings.collapse_code_block === 'all') {
        let codeIndex = 0;
        mesTextEl.querySelectorAll('pre').forEach(pre => {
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
