import { CARD_HEIGHT_MESSAGE } from './frontend-frame-scripts.js';

/** @type {WeakMap<Window, HTMLIFrameElement>} */
export const mountedCardWindows = new WeakMap();
export let listeningForCardHeight = false;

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
export function frameSourceSignature(source) {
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
export function clearPendingShrink(iframe) {
    const pending = pendingCardShrinks.get(iframe);
    if (pending) {
        clearTimeout(pending.timerId);
        pendingCardShrinks.delete(iframe);
    }
}

/** @param {MessageEvent} event */
export function applyCardHeight(event) {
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

export function setListeningForCardHeight(value) { listeningForCardHeight = value; }
