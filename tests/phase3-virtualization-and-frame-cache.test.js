import { beforeEach, describe, expect, test } from 'vitest';
import {
    clearFrontendFrameHeightCache,
    getCachedFrontendFrameHeight,
    mountFrontendFrames,
    setCachedFrontendFrameHeight,
} from '../app/lib/frontend-frames/frontend-frame.js';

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
