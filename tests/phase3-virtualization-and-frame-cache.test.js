import { beforeEach, describe, expect, test } from '@jest/globals';
import {
    clearFrontendFrameHeightCache,
    getCachedFrontendFrameHeight,
    mountFrontendFrames,
    setCachedFrontendFrameHeight,
} from '../public/scripts/frontend-frame.js';
import {
    MAIN_CHAT_VIRTUALIZE_THRESHOLD,
    computeMainChatVirtualWindow,
} from '../app/components/main-chat/useMainChatVirtualWindow.ts';

function fakeDomForMount(sourceHtml) {
    const iframe = {
        tagName: 'IFRAME',
        className: '',
        title: '',
        srcdoc: '',
        attrs: {},
        dataset: {},
        style: {},
        setAttribute(k, v) { this.attrs[k] = v; },
        addEventListener() {},
        contentWindow: null,
    };
    const template = {
        tagName: 'TEMPLATE',
        content: { children: [], appendChild(el) { this.children.push(el); } },
    };
    const slot = {
        tagName: 'DIV',
        className: '',
        attrs: {},
        children: [],
        setAttribute(k, v) { this.attrs[k] = v; },
        appendChild(el) { this.children.push(el); },
        prepend(el) { this.children.unshift(el); },
        closest() { return null; },
    };
    const pre = {
        textContent: sourceHtml,
        closest() { return null; },
        hasAttribute() { return false; },
        replaceWith() {},
    };
    const mesText = {
        querySelectorAll(selector) {
            if (selector === 'pre') return [pre];
            return [];
        },
        closest() { return null; },
    };

    globalThis.HTMLElement ??= class {};
    globalThis.Element ??= class {};
    globalThis.window ??= { addEventListener() {} };
    globalThis.document = {
        createElement(tag) {
            if (tag === 'div') return slot;
            if (tag === 'iframe') return iframe;
            if (tag === 'template') return template;
            return { style: {}, attrs: {}, setAttribute() {}, addEventListener() {} };
        },
    };
    return { mesText, iframe };
}

describe('phase 3 FrameHeightCache in frontend-frame.js', () => {
    beforeEach(() => {
        clearFrontendFrameHeightCache();
    });

    test('stores, retrieves, refreshes recency, and bounds LRU cache at 500 entries', () => {
        expect(getCachedFrontendFrameHeight('')).toBeNull();
        expect(getCachedFrontendFrameHeight('missing')).toBeNull();

        setCachedFrontendFrameHeight('frame-a', 0);
        setCachedFrontendFrameHeight('frame-a', -10);
        expect(getCachedFrontendFrameHeight('frame-a')).toBeNull();

        setCachedFrontendFrameHeight('frame-a', 420);
        expect(getCachedFrontendFrameHeight('frame-a')).toBe(420);

        for (let i = 0; i < 500; i += 1) {
            setCachedFrontendFrameHeight(`frame-${i}`, 100 + i);
            if (i === 100) {
                // Access frame-a to keep it warmer than frame-0
                expect(getCachedFrontendFrameHeight('frame-a')).toBe(420);
            }
        }
        // frame-0 should have been evicted while frame-a & frame-499 survive.
        expect(getCachedFrontendFrameHeight('frame-0')).toBeNull();
        expect(getCachedFrontendFrameHeight('frame-a')).toBe(420);
        expect(getCachedFrontendFrameHeight('frame-499')).toBe(599);
    });

    test('mountFrontendFrames applies cached height to newly mounted iframe before load', () => {
        setCachedFrontendFrameHeight('ed-frame--uid123--0', 840);
        const { mesText, iframe } = fakeDomForMount('<!DOCTYPE html><html><body><div>Hi</div></body></html>');
        const count = mountFrontendFrames(mesText, {
            messageId: '4',
            frameIdSeed: 'uid123',
            settings: { enabled: true, depth: 0, collapse_code_block: 'none' },
            eligible: true,
            isStreamingRow: false,
        });
        expect(count).toBe(1);
        expect(iframe.title).toBe('ed-frame--uid123--0');
        expect(iframe.style.height).toBe('840px');
        expect(typeof iframe.dataset.edSourceSig).toBe('string');

        // Record a height bound to the mounted card's source signature (as applyCardHeight does).
        setCachedFrontendFrameHeight('ed-frame--uid123--0', 910, iframe.dataset.edSourceSig);
        const { mesText: sameMesText, iframe: sameIframe } = fakeDomForMount('<!DOCTYPE html><html><body><div>Hi</div></body></html>');
        mountFrontendFrames(sameMesText, {
            messageId: '4',
            frameIdSeed: 'uid123',
            settings: { enabled: true, depth: 0, collapse_code_block: 'none' },
            eligible: true,
            isStreamingRow: false,
        });
        expect(sameIframe.style.height).toBe('910px');

        const { mesText: updatedMesText, iframe: updatedIframe } = fakeDomForMount('<!DOCTYPE html><html><body><div>Changed Content</div></body></html>');
        mountFrontendFrames(updatedMesText, {
            messageId: '4',
            frameIdSeed: 'uid123',
            settings: { enabled: true, depth: 0, collapse_code_block: 'none' },
            eligible: true,
            isStreamingRow: false,
        });
        expect(updatedIframe.style.height).toBeUndefined();
    });

    test('invalidate stale cached height when same frameId has different source signature', () => {
        setCachedFrontendFrameHeight('frame-sig', 500, 'sig-a');
        expect(getCachedFrontendFrameHeight('frame-sig', 'sig-a')).toBe(500);
        expect(getCachedFrontendFrameHeight('frame-sig', 'sig-b')).toBeNull();
    });
});

describe('phase 3 computeMainChatVirtualWindow', () => {
    const makeKeys = n => Array.from({ length: n }, (_, i) => `uid-${i}`);

    test('disables virtualization at or below threshold or zero viewport', () => {
        const keys = makeKeys(MAIN_CHAT_VIRTUALIZE_THRESHOLD);
        const win = computeMainChatVirtualWindow({
            keys,
            heights: new Map(),
            scrollTop: 500,
            viewportHeight: 800,
        });
        expect(win.virtualized).toBe(false);
        expect(win.topSpacerHeight).toBe(0);
        expect(win.middleSpacerHeight).toBe(0);
        expect(win.segments).toEqual([{ start: 0, end: MAIN_CHAT_VIRTUALIZE_THRESHOLD - 1 }]);

        const zeroViewport = computeMainChatVirtualWindow({
            keys: makeKeys(80),
            heights: new Map(),
            scrollTop: 0,
            viewportHeight: 0,
        });
        expect(zeroViewport.virtualized).toBe(false);
    });

    test('mounts viewport + overscan + tail safety zone cleanly when scrolled near top or bottom', () => {
        const keys = makeKeys(100);
        const heights = new Map(keys.map(k => [k, 200]));

        // Scrolled to bottom (total 20,000px, viewport 800px) -> merges into 1 trailing segment
        const atBottom = computeMainChatVirtualWindow({
            keys,
            heights,
            scrollTop: 19_200,
            viewportHeight: 800,
            tailCount: 12,
            overscanPx: 1200,
            minOverscanRows: 4,
        });
        expect(atBottom.virtualized).toBe(true);
        expect(atBottom.segments).toHaveLength(1);
        expect(atBottom.segments[0].end).toBe(99);
        expect(atBottom.segments[0].start).toBeGreaterThan(70);
        expect(atBottom.middleSpacerHeight).toBe(0);
        expect(atBottom.topSpacerHeight).toBe(atBottom.segments[0].start * 200);

        // Scrolled near top (at row 10) -> mounts viewport window + tail safety zone (88..99)
        const nearTop = computeMainChatVirtualWindow({
            keys,
            heights,
            scrollTop: 2000,
            viewportHeight: 800,
            tailCount: 12,
            overscanPx: 600,
            minOverscanRows: 2,
        });
        expect(nearTop.virtualized).toBe(true);
        expect(nearTop.segments).toHaveLength(2);
        expect(nearTop.segments[0]).toEqual({ start: 7, end: 16 });
        expect(nearTop.segments[1]).toEqual({ start: 88, end: 99 });
        expect(nearTop.topSpacerHeight).toBe(7 * 200);
        expect(nearTop.middleSpacerHeight).toBe((88 - 17) * 200);
    });

    test('always includes pinnedIndices and excludes collapsedNoopIndices from spacer heights', () => {
        const keys = makeKeys(80);
        const heights = new Map(keys.map(k => [k, 100]));
        const collapsed = new Set([2, 3, 4]);
        const pinned = new Set([5]);

        const win = computeMainChatVirtualWindow({
            keys,
            heights,
            scrollTop: 7000,
            viewportHeight: 800,
            collapsedNoopIndices: collapsed,
            pinnedIndices: pinned,
            tailCount: 10,
            overscanPx: 400,
            minOverscanRows: 2,
        });
        expect(win.virtualized).toBe(true);
        expect(win.segments[0].start).toBeLessThanOrEqual(5);
        // Collapsed rows 2, 3, 4 count as 0px -> indices 0, 1 contribute 200px before index 5
        expect(win.topSpacerHeight).toBe(200);
    });
});
