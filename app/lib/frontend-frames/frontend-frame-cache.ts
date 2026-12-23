import { CARD_HEIGHT_MESSAGE } from './frontend-frame-scripts.ts';

export const mountedCardWindows = new WeakMap<Window, HTMLIFrameElement>();
export let listeningForCardHeight = false;

const MAX_FRAME_HEIGHT_CACHE = 500;
const frameHeightCache = new Map<string, { height: number; sourceSignature: string | null }>();
const pendingCardShrinks = new WeakMap<HTMLIFrameElement, { timerId: number; height: number }>();

/**
 * Computes a compact FNV-1a signature for frame HTML source so same-UID edits invalidate stale heights.
 */
export function frameSourceSignature(source: unknown): string {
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
 */
export function getCachedFrontendFrameHeight(frameId: string, sourceSignature?: string): number | null {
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
 */
export function setCachedFrontendFrameHeight(frameId: string, height: number, sourceSignature: string | null = null): void {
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
export function clearFrontendFrameHeightCache(): void {
    frameHeightCache.clear();
}

function clearPendingShrink(iframe: HTMLIFrameElement): void {
    const pending = pendingCardShrinks.get(iframe);
    if (pending) {
        clearTimeout(pending.timerId);
        pendingCardShrinks.delete(iframe);
    }
}

export function applyCardHeight(event: MessageEvent): void {
    const data = event.data as { type?: unknown; height?: unknown } | null | undefined;
    if (event.origin !== 'null' || data?.type !== CARD_HEIGHT_MESSAGE || typeof data.height !== 'number' || !Number.isSafeInteger(data.height) || data.height < 0) {
        return;
    }
    if (!event.source) {
        return;
    }
    const iframe = mountedCardWindows.get(event.source as Window);
    if (!iframe?.isConnected || iframe.contentWindow !== event.source) return;
    const cachedUntil = Number(iframe.dataset?.edCachedUntil || 0);
    const currentHeight = Number.parseInt(iframe.style.height, 10) || 0;
    const now = Date.now();
    const sourceSig = iframe.dataset?.edSourceSig ?? null;
    const measuredHeight = data.height;
    if (cachedUntil > now && measuredHeight < currentHeight) {
        clearPendingShrink(iframe);
        const delay = Math.max(16, cachedUntil - now);
        const targetHeight = measuredHeight;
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
    if (iframe.title && measuredHeight > 0) {
        setCachedFrontendFrameHeight(iframe.title, measuredHeight, sourceSig);
    }
    const height = `${measuredHeight}px`;
    if (iframe.style.height !== height) iframe.style.height = height;
}

export function setListeningForCardHeight(value: boolean): void {
    listeningForCardHeight = value;
}
