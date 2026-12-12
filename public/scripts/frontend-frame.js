/** Renders message HTML in opaque-origin iframes inside the owning row. */

export const FRONTEND_FRAME_MARKERS = Object.freeze(['html>', '<head>', '<body']);

export const FRONTEND_FRAME_SLOT_CLASS = 'ed-frontend-frame';
export const FRONTEND_FRAME_SLOT_ATTR = 'data-frontend-slot';
export const FRONTEND_FRAME_IFRAME_CLASS = 'ed-frontend-frame__iframe';
export const FRONTEND_CODE_TOGGLE_CLASS = 'ed-code-collapse-toggle';
export const FRONTEND_CODE_COLLAPSED_ATTR = 'data-ed-code-collapsed';

export const FRONTEND_FRAME_EVENTS = Object.freeze({
    started: 'frontend_frame_render_started',
    ended: 'frontend_frame_render_ended',
});

/** Document-level signal asking mounted rows to re-run their frame scan. */
export const FRONTEND_FRAMES_CHANGED_EVENT = 'ed:frontend-frames-changed';

export const FRONTEND_FRAME_COLLAPSE_MODES = Object.freeze(['all', 'none']);

export const DEFAULT_FRONTEND_FRAME_SETTINGS = Object.freeze({
    enabled: true,
    depth: 0,
    auto_turns: 5,
    depth_ignore_hidden: true,
    collapse_code_block: 'none',

    skip_highlight: true,
});

/**
 * Normalizes a persisted `power_user.frontend_frames` value. The settings load
 * path shallow-assigns `power_user`, so stored partial/garbage values must be
 * rebuilt against defaults here.
 * @param {unknown} value Stored value
 * @returns {{enabled:boolean,depth:number,auto_turns:number,depth_ignore_hidden:boolean,collapse_code_block:string,skip_highlight:boolean}}
 */
export function normalizeFrontendFramesSettings(value) {
    const defaults = DEFAULT_FRONTEND_FRAME_SETTINGS;
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return { ...defaults };
    }
    const input = /** @type {Record<string, unknown>} */ (value);
    const boolOr = (key) => typeof input[key] === 'boolean' ? input[key] : defaults[key];
    return {
        enabled: boolOr('enabled'),
        auto_turns: typeof input.auto_turns === 'number' && Number.isInteger(input.auto_turns) && input.auto_turns > 0
            ? input.auto_turns : defaults.auto_turns,
        depth: Number.isInteger(input.depth) && /** @type {number} */ (input.depth) >= 0 ? /** @type {number} */ (input.depth) : defaults.depth,
        depth_ignore_hidden: boolOr('depth_ignore_hidden'),
        collapse_code_block: FRONTEND_FRAME_COLLAPSE_MODES.includes(/** @type {string} */ (input.collapse_code_block))
            ? /** @type {string} */ (input.collapse_code_block)
            : defaults.collapse_code_block,

        skip_highlight: boolOr('skip_highlight'),
    };
}

/**
 * Upstream-compatible detection: a `<pre>` is a frontend document when its text
 * content contains `html>`, `<head>`, or `<body`.
 * @param {unknown} text Code block text content
 * @returns {boolean}
 */
export function isFrontendContent(text) {
    const value = String(text ?? '');
    return FRONTEND_FRAME_MARKERS.some(marker => value.includes(marker));
}

/**
 * Lists `<pre>` blocks under `rootEl` that qualify as frontend documents and are
 * not already wrapped in a frame slot. Visibility is intentionally NOT a filter:
 * blocks inside closed `<details>` still render, matching upstream.
 * @param {ParentNode|null|undefined} rootEl
 * @returns {HTMLPreElement[]}
 */
export function findFrontendBlocks(rootEl) {
    if (!rootEl || typeof rootEl.querySelectorAll !== 'function') {
        return [];
    }
    return Array.from(rootEl.querySelectorAll('pre'))
        .filter(pre => !pre.closest(`.${FRONTEND_FRAME_SLOT_CLASS}`) && isFrontendContent(pre.textContent));
}

/**
 * Computes whether a message may mount frames under the render-depth window.
 * `depth` counts floors from the newest rendered message backwards; `0` means
 * all rendered floors. With `depthIgnoreHidden`, `is_system` floors neither
 * render frames nor consume depth budget.
 * @param {object} options
 * @param {string|number} options.messageId Target message id
 * @param {ReadonlyArray<string|number>} options.renderedIds Currently rendered floor ids in order
 * @param {Record<string, boolean>} [options.isSystemById]
 * @param {number} [options.depth]
 * @param {boolean} [options.depthIgnoreHidden]
 * @returns {boolean}
 */
export function computeDepthEligible({ messageId, renderedIds, isSystemById = {}, depth = 0, depthIgnoreHidden = true } = {}) {
    const id = String(messageId);
    const ids = Array.isArray(renderedIds) ? renderedIds.map(String) : [];
    if (!ids.includes(id)) {
        return false;
    }
    if (depthIgnoreHidden && isSystemById[id] === true) {
        return false;
    }
    if (!Number.isFinite(depth) || depth <= 0) {
        return true;
    }
    let counted = 0;
    for (let index = ids.length - 1; index >= 0; index--) {
        const rowId = ids[index];
        if (depthIgnoreHidden && isSystemById[rowId] === true) {
            continue;
        }
        counted += 1;
        if (rowId === id) {
            return counted <= depth;
        }
        if (counted > depth) {
            return false;
        }
    }
    return false;
}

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

/**
 * @param {Element} element
 * @param {string|undefined} className
 */
function appendPresentationClass(element, className) {
    if (className) {
        const current = typeof element.className === 'string' ? element.className : '';
        element.className = `${current} ${className}`.trim();
    }
}

/**
 * Removes one mounted frame slot: the inert source `<pre>` is restored to the
 * slot's position and the iframe subtree is destroyed.
 * @param {Element} slot `.ed-frontend-frame` element
 */
export function unmountFrontendSlot(slot) {
    const pre = slot.querySelector(':scope > template')?.content.firstElementChild;
    if (pre instanceof HTMLElement) {
        slot.replaceWith(pre);
    } else {
        slot.remove();
    }
}

/**
 * Undoes all frame slots and generic code-collapse decorations under `rootEl`.
 * @param {ParentNode|null|undefined} rootEl
 */
export function unmountFrontendFrames(rootEl) {
    if (!rootEl || typeof rootEl.querySelectorAll !== 'function') {
        return;
    }
    rootEl.querySelectorAll(`.${FRONTEND_FRAME_SLOT_CLASS}`).forEach(slot => unmountFrontendSlot(slot));
    rootEl.querySelectorAll(`.${FRONTEND_CODE_TOGGLE_CLASS}`).forEach(toggle => toggle.remove());
    rootEl.querySelectorAll(`pre[${FRONTEND_CODE_COLLAPSED_ATTR}]`).forEach(pre => {
        if (pre instanceof HTMLElement) {
            pre.style.display = '';
        }
        pre.removeAttribute(FRONTEND_CODE_COLLAPSED_ATTR);
    });
}

/**
 * Expanded/collapsed user intent survives React `innerHTML` rewrites: remounted
 * slots restore the last toggle state from this per-page-process set.
 * @type {Set<string>}
 */
const expandedBlockKeys = new Set();

// Keep this script self-contained: it runs in the card, not in the workspace.
const clipboardScript = `<script>(function () {
    const clipboard = navigator.clipboard;
    if (!clipboard) return;
    const nativeWrite = clipboard.writeText.bind(clipboard);
    clipboard.writeText = async function (value) {
        const text = String(value);
        // Chromium denies async clipboard writes from opaque origins. A click
        // can still copy within the frame, without a host message or permission.
        if (navigator.userActivation?.isActive) {
            const copy = event => {
                event.clipboardData.setData('text/plain', text);
                event.preventDefault();
            };
            document.addEventListener('copy', copy, { capture: true });
            try {
                if (document.execCommand('copy')) return;
            } finally {
                document.removeEventListener('copy', copy, { capture: true });
            }
        }
        return nativeWrite(text);
    };
})();</script>`;

const CARD_HEIGHT_MESSAGE = 'ed:frontend-frame-height';

const sizingScript = `<script>(function () {
    document.addEventListener('DOMContentLoaded', () => {
        const root = document.documentElement;
        let pendingResize = false;
        let resizeEpoch = 0;
        let lastHeight;
        let viewportWidth = window.innerWidth;
        let viewportHeight = window.innerHeight;
        let heightOnlyResize = false;
        let heightOnlyResetToken = 0;

        function scheduleHeightOnlyReset() {
            const token = ++heightOnlyResetToken;
            requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                    if (token === heightOnlyResetToken) heightOnlyResize = false;
                });
            });
        }

        function postMeasurement() {
            // scrollHeight cannot shrink below the existing iframe viewport.
            const height = Math.ceil(root.getBoundingClientRect().height);
            // Lazy frames can report zero before their first layout. Collapsing
            // the host then can starve the frame of its next animation callback.
            if (lastHeight === undefined && height === 0) return;
            if (height === lastHeight) return;
            lastHeight = height;
            window.parent.postMessage({ type: '${CARD_HEIGHT_MESSAGE}', height }, '*');
        }

        function scheduleMeasurement(source) {
            if (source === 'observer') {
                // A host-driven height change is not new card content. Ignore
                // observer requests while it is in effect, and invalidate
                // requests queued before it started.
                if (heightOnlyResize || pendingResize) return;
                pendingResize = true;
                const epoch = resizeEpoch;
                requestAnimationFrame(() => {
                    pendingResize = false;
                    if (epoch !== resizeEpoch) return;
                    postMeasurement();
                });
                return;
            }
            // Mutation/load/initial requests are genuine content changes even
            // when they coincide with a host-driven height-only resize.
            requestAnimationFrame(() => {
                postMeasurement();
            });
        }

        window.addEventListener('resize', () => {
            // Don't feed a height-only viewport change back to the host: a
            // 100vh block plus margins could otherwise grow forever.
            heightOnlyResize = window.innerHeight !== viewportHeight && window.innerWidth === viewportWidth;
            viewportWidth = window.innerWidth;
            viewportHeight = window.innerHeight;
            // Wait two frames so layout and ResizeObserver finish before re-enabling measurements.
            if (heightOnlyResize) {
                resizeEpoch += 2;
                scheduleHeightOnlyReset();
            }
        });
        new ResizeObserver(() => {
            scheduleMeasurement('observer');
        }).observe(root, { box: 'border-box' });
        new MutationObserver(scheduleMeasurement).observe(document, {
            subtree: true, childList: true, attributes: true, characterData: true,
        });
        document.addEventListener('load', scheduleMeasurement, true);
        scheduleMeasurement();
    }, { once: true });
})();</script>`;

/** @type {WeakMap<Window, HTMLIFrameElement>} */
const mountedCardWindows = new WeakMap();
let listeningForCardHeight = false;

const MAX_FRAME_HEIGHT_CACHE = 500;
/** @type {Map<string, { height: number, sourceSignature: string | null }>} */
const frameHeightCache = new Map();
/** @type {WeakMap<HTMLIFrameElement, { timerId: number, height: number }>} */
const pendingCardShrinks = new WeakMap();

/**
 * Computes a compact FNV-1a signature for frame HTML source so same-UID edits invalidate stale heights.
 * @param {string} source
 * @returns {string}
 */
function frameSourceSignature(source) {
    const text = typeof source === 'string' ? source : '';
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i += 1) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    return `${text.length}:${(hash >>> 0).toString(36)}`;
}

/**
 * Returns the cached measured height (in px) for a UID-scoped frontend frame, refreshing LRU recency.
 * @param {string} frameId
 * @param {string} [sourceSignature]
 * @returns {number|null}
 */
export function getCachedFrontendFrameHeight(frameId, sourceSignature) {
    if (typeof frameId !== 'string' || !frameId) {
        return null;
    }
    const entry = frameHeightCache.get(frameId);
    if (entry === undefined) {
        return null;
    }
    if (
        typeof sourceSignature === 'string'
        && entry.sourceSignature !== null
        && entry.sourceSignature !== sourceSignature
    ) {
        return null;
    }
    frameHeightCache.delete(frameId);
    frameHeightCache.set(frameId, entry);
    return entry.height;
}

/**
 * Records a measured positive iframe height (in px) in the bounded LRU cache.
 * @param {string} frameId
 * @param {number} height
 * @param {string|null} [sourceSignature]
 */
export function setCachedFrontendFrameHeight(frameId, height, sourceSignature = null) {
    if (typeof frameId !== 'string' || !frameId || !Number.isSafeInteger(height) || height <= 0) {
        return;
    }
    if (frameHeightCache.has(frameId)) {
        frameHeightCache.delete(frameId);
    }
    const normalizedSig = typeof sourceSignature === 'string' && sourceSignature ? sourceSignature : null;
    frameHeightCache.set(frameId, { height, sourceSignature: normalizedSig });
    if (frameHeightCache.size > MAX_FRAME_HEIGHT_CACHE) {
        const oldestKey = frameHeightCache.keys().next().value;
        if (oldestKey !== undefined) {
            frameHeightCache.delete(oldestKey);
        }
    }
}

/** Clears cached frontend frame heights (primarily for tests). */
export function clearFrontendFrameHeightCache() {
    frameHeightCache.clear();
}

/** @param {HTMLIFrameElement} iframe */
function clearPendingShrink(iframe) {
    const pending = pendingCardShrinks.get(iframe);
    if (pending) {
        clearTimeout(pending.timerId);
        pendingCardShrinks.delete(iframe);
    }
}

/** @param {MessageEvent} event */
function applyCardHeight(event) {
    const data = event.data;
    if (event.origin !== 'null' || data?.type !== CARD_HEIGHT_MESSAGE || !Number.isSafeInteger(data.height) || data.height < 0) return;
    const iframe = mountedCardWindows.get(/** @type {Window} */ (event.source));
    if (!iframe?.isConnected || iframe.contentWindow !== event.source) return;
    const cachedUntil = Number(iframe.dataset?.edCachedUntil || 0);
    const currentHeight = Number.parseInt(iframe.style.height, 10) || 0;
    const now = Date.now();
    const sourceSig = iframe.dataset?.edSourceSig ?? null;
    if (cachedUntil > now && data.height < currentHeight) {
        clearPendingShrink(iframe);
        const delay = Math.max(16, cachedUntil - now);
        const targetHeight = data.height;
        const timerId = window.setTimeout(() => {
            const latest = pendingCardShrinks.get(iframe);
            if (!latest || latest.timerId !== timerId) return;
            pendingCardShrinks.delete(iframe);
            if (!iframe.isConnected) return;
            if (iframe.dataset) {
                delete iframe.dataset.edCachedUntil;
            }
            if (iframe.title && targetHeight > 0) {
                setCachedFrontendFrameHeight(iframe.title, targetHeight, iframe.dataset?.edSourceSig ?? null);
            }
            const nextHeight = `${targetHeight}px`;
            if (iframe.style.height !== nextHeight) iframe.style.height = nextHeight;
        }, delay);
        pendingCardShrinks.set(iframe, { timerId, height: targetHeight });
        return;
    }
    clearPendingShrink(iframe);
    if (iframe.dataset?.edCachedUntil) {
        delete iframe.dataset.edCachedUntil;
    }
    if (iframe.title && data.height > 0) {
        setCachedFrontendFrameHeight(iframe.title, data.height, sourceSig);
    }
    const height = `${data.height}px`;
    if (iframe.style.height !== height) iframe.style.height = height;
}

/**
 * Installs frame-local helpers before card scripts without displacing the doctype or head.
 * @param {string} source
 */
function withCardHelpers(source) {
    const preamble = /^(?:(?:\s+|<!--[\s\S]*?-->|<!doctype\s[^>]*>)|<(?:html|head)(?=[\s>])(?:"[^"]*"|'[^']*'|[^'">])*>)*/i;
    const offset = source.match(preamble)?.[0].length ?? 0;
    return source.slice(0, offset) + clipboardScript + sizingScript + source.slice(offset);
}

function expandedKey(kind, messageId, index) {
    return `${kind}::${String(messageId)}::${index}`;
}

/**
 * Adds a collapse/expand toggle to a non-frontend `<pre>` (`collapse_code_block: 'all'`).
 * @param {HTMLPreElement} pre
 * @param {string} expandKey
 * @param {(text:string)=>string} translate
 */
function decoratePlainCodeBlock(pre, expandKey, translate, presentationClasses) {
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
function mountFrontendSlot(pre, frameId, emit, presentationClasses, deferred, translate) {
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

function renderFrontendFrame(slot, pre, frameId, emit, presentationClasses) {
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
            listeningForCardHeight = true;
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
