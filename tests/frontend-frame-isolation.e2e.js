import { readFile } from 'node:fs/promises';

import { expect, test } from '@playwright/test';

const source = `<!doctype html><html><head><style></style></head><body>
<div id="frame-content" style="height: 1800px">Frame ready</div>
<p id="frame-tail">Card end</p>
<div id="viewport-content" style="min-height: 100vh" hidden></div>
<script>
try { parent.document.body.dataset.frameWrite = 'changed'; } catch {}
try { parent.SillyTavern.marker = 'changed'; } catch {}
document.querySelector('#frame-content').dataset.script = 'ran';
document.querySelector('#frame-content').dataset.bridge = typeof window.EmberDeskFrame;
document.querySelector('#frame-content').dataset.jquery = typeof window.jQuery;
</script></body></html>`;

const raceSource = `<!doctype html><html><head><style></style></head><body>
<div id="frame-content" style="height: 100px">Frame ready</div>
<div id="viewport-content" style="min-height: 100vh"></div>
</body></html>`;

async function installFrameSchedulingProbe(page) {
    await page.addInitScript(() => {
        window.__hostFrameMessages = [];
        window.addEventListener('message', event => { window.__hostFrameMessages.push(event.data); });

        const headMarker = /<head[^>]*>/i;
        const injected = [
            '<script>',
            'window.__hostFrameRafQueue = [];',
            'window.__hostFrameHeldRafQueue = [];',
            'window.__hostFrameResizeCallbacks = [];',
            'window.__hostFrameResizeEvents = 0;',
            'window.requestAnimationFrame = callback => { window.__hostFrameRafQueue.push(callback); return window.__hostFrameRafQueue.length; };',
            'window.__flushFrameRaf = rounds => { for (let i = 0; i < (rounds || 8) && window.__hostFrameRafQueue.length; i += 1) { const batch = window.__hostFrameRafQueue.splice(0); batch.forEach(callback => callback(performance.now())); } };',
            'window.__holdFrameRaf = () => { window.__hostFrameHeldRafQueue.push(...window.__hostFrameRafQueue.splice(0)); };',
            'window.__runHeldFrameRaf = () => { const batch = window.__hostFrameHeldRafQueue.splice(0); batch.forEach(callback => callback(performance.now())); };',
            "window.addEventListener('resize', () => { window.__hostFrameResizeEvents += 1; });",
            'window.ResizeObserver = class { constructor(callback) { window.__hostFrameResizeCallbacks.push(callback); } observe() {} unobserve() {} disconnect() {} };',
            '</scr' + 'ipt>',
        ].join('\n');
        const descriptor = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'srcdoc');
        Object.defineProperty(HTMLIFrameElement.prototype, 'srcdoc', {
            configurable: true,
            get: descriptor.get,
            set(value) {
                return descriptor.set.call(this, String(value).replace(headMarker, match => match + injected));
            },
        });
    });
}

async function mountRaceFrame(page) {
    await installFrameSchedulingProbe(page);
    const moduleSource = await readFile(new URL('../public/scripts/frontend-frame.js', import.meta.url), 'utf8');
    const framePresentationCss = `
        .ed-frontend-frame { display: block; max-width: 100%; margin: 0.5em 0; border: 0; }
        .ed-frontend-frame__iframe { display: block; width: 100%; height: clamp(12rem, 50vh, 32rem); border: 0; background: transparent; }
    `;
    await page.route('**/__frame_host__', route => route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><html><head><style>${framePresentationCss}</style></head><body><div class="mes" mesid="7"><div class="mes_text"><pre></pre></div></div></body></html>`,
    }));
    await page.route('**/__frame_module__.js', route => route.fulfill({
        contentType: 'text/javascript', body: moduleSource,
    }));
    await page.goto('/__frame_host__');
    await page.evaluate(async frameSource => {
        const frameModule = await import('/__frame_module__.js');
        const root = document.querySelector('.mes_text');
        root.querySelector('pre').textContent = frameSource;
        frameModule.mountFrontendFrames(root, { messageId: '7', frameIdSeed: 'race-7' });
    }, raceSource);
    const iframe = page.locator('.ed-frontend-frame iframe');
    const frame = await iframe.contentFrame();
    await expect.poll(async () => {
        const state = await frame.locator('html').evaluate(() => ({
            ready: Boolean(window.__hostFrameRafQueue),
            height: document.documentElement.getBoundingClientRect().height,
        }));
        return state.ready && state.height > 0;
    }).toBe(true);
    await expect(frame.locator('#frame-content')).toBeAttached();
    return { iframe, frame };
}

async function settleRaceBaseline(iframe, frame) {
    await expect.poll(() => frame.locator('html').evaluate(() => window.__hostFrameRafQueue.length)).toBeGreaterThan(0);
    await frame.locator('html').evaluate(() => window.__flushFrameRaf(1));
    await expect.poll(() => iframe.evaluate(element => Number.parseInt(element.style.height, 10))).toBeGreaterThan(0);
    const baseline = await iframe.evaluate(element => Number.parseInt(element.style.height, 10));
    return baseline;
}

async function resizeFrameTo(iframe, frame, height) {
    const resizeCount = await frame.locator('html').evaluate(() => window.__hostFrameResizeEvents);
    await iframe.evaluate((element, value) => { element.style.height = `${value}px`; }, height);
    await expect.poll(() => frame.locator('html').evaluate(() => window.__hostFrameResizeEvents)).toBeGreaterThan(resizeCount);
    await frame.locator('html').evaluate(() => new Promise(resolve => setTimeout(resolve, 0)));
}

test.describe('frontend frame height feedback', () => {
    test('does not publish observer measurements queued before a host-driven resize', async ({ page }) => {
        const { iframe, frame } = await mountRaceFrame(page);
        const baseline = await settleRaceBaseline(iframe, frame);

        await frame.locator('html').evaluate(() => { window.__runHeldFrameRaf(); });
        await frame.locator('html').evaluate(() => { window.__hostFrameResizeCallbacks.forEach(callback => callback()); });
        await expect.poll(() => frame.locator('html').evaluate(() => window.__hostFrameRafQueue.length)).toBeGreaterThan(0);
        await frame.locator('html').evaluate(() => { window.__holdFrameRaf(); });

        await resizeFrameTo(iframe, frame, baseline + 200);
        await frame.locator('html').evaluate(() => { window.__runHeldFrameRaf(); });
        await frame.locator('html').evaluate(() => { window.__flushFrameRaf(); });
        await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 60)));

        const heights = await page.evaluate(() => window.__hostFrameMessages
            .filter(message => message?.type === 'ed:frontend-frame-height')
            .map(message => message.height));
        expect(heights).toEqual([baseline]);
        expect(await iframe.evaluate(element => Number.parseInt(element.style.height, 10))).toBe(baseline + 200);
    });

    test('still publishes genuine mutation and load measurements after a host-driven resize', async ({ page }) => {
        const { iframe, frame } = await mountRaceFrame(page);
        const baseline = await settleRaceBaseline(iframe, frame);
        const hostHeight = baseline + 200;
        await resizeFrameTo(iframe, frame, hostHeight);

        await frame.locator('#frame-content').evaluate(element => {
            element.ownerDocument.getElementById('viewport-content').remove();
            element.style.height = '900px';
        });
        await expect.poll(() => frame.locator('html').evaluate(() => window.__hostFrameRafQueue.length)).toBeGreaterThan(0);
        await frame.locator('html').evaluate(() => { window.__hostFrameResizeCallbacks.forEach(callback => callback()); });
        await frame.locator('html').evaluate(() => { window.__flushFrameRaf(); });
        await expect.poll(() => page.evaluate(() => window.__hostFrameMessages
            .filter(message => message?.type === 'ed:frontend-frame-height')
            .at(-1)?.height)).toBeGreaterThan(hostHeight);
        const mutatedHeight = await iframe.evaluate(element => Number.parseInt(element.style.height, 10));
        expect(mutatedHeight).toBeGreaterThan(hostHeight);

        const beforeLoad = await frame.locator('html').evaluate(() => window.__hostFrameRafQueue.length);
        await frame.locator('#frame-content').evaluate(element => {
            element.ownerDocument.dispatchEvent(new Event('load'));
        });
        await expect.poll(() => frame.locator('html').evaluate(() => window.__hostFrameRafQueue.length)).toBeGreaterThan(beforeLoad);
        await frame.locator('html').evaluate(() => { window.__flushFrameRaf(); });
        const heights = await page.evaluate(() => window.__hostFrameMessages
            .filter(message => message?.type === 'ed:frontend-frame-height')
            .map(message => message.height));
        expect(heights.at(-1)).toBe(mutatedHeight);
    });
});

for (const useBlobUrl of [false, true]) {
    test(`fits an isolated card to its changing content (legacy blob preference: ${useBlobUrl})`, async ({ page }) => {
        const moduleSource = await readFile(new URL('../public/scripts/frontend-frame.js', import.meta.url), 'utf8');
        // The framed-card DOM contract stays native here; the compiled StyleX
        // presentation owner supplies these equivalents in the real app.
        const framePresentationCss = `
            .ed-frontend-frame { display: block; max-width: 100%; margin: 0.5em 0; border: 0; }
            .ed-frontend-frame__iframe { display: block; width: 100%; height: clamp(12rem, 50vh, 32rem); border: 0; background: transparent; color-scheme: normal; }
        `;
        await page.route('**/__frame_host__', route => route.fulfill({
            contentType: 'text/html',
            body: `<!doctype html><html><head><style>${framePresentationCss}</style></head><body data-frame-write="untouched"><div class="mes" mesid="7"><div class="mes_text"><pre></pre></div></div></body></html>`,
        }));
        await page.route('**/__frame_module__.js', route => route.fulfill({
            contentType: 'text/javascript', body: moduleSource,
        }));
        await page.goto('/__frame_host__');
        const mounted = await page.evaluate(async ({ source, useBlobUrl }) => {
            const frameModule = await import('/__frame_module__.js');
            window.SillyTavern = { marker: 'untouched' };
            window.jQuery = function parentJQuery() {};
            const root = document.querySelector('.mes_text');
            root.querySelector('pre').textContent = source;
            const lifecycle = [];
            const ctx = {
                messageId: '7',
                frameIdSeed: 'stable-7',
                settings: { use_blob_url: useBlobUrl },
                emit: (name, frameId) => lifecycle.push([name, frameId]),
            };
            window.frameTest = { frameModule, root, ctx, lifecycle };
            return frameModule.mountFrontendFrames(root, ctx);
        }, { source, useBlobUrl });
        expect(mounted).toBe(1);

        const iframe = page.locator('.ed-frontend-frame iframe');
        const frame = iframe.contentFrame();
        await expect(frame.locator('#frame-content')).toHaveAttribute('data-script', 'ran');
        await expect(page.locator('body')).toHaveAttribute('data-frame-write', 'untouched');
        expect(await page.evaluate(() => window.SillyTavern.marker)).toBe('untouched');
        await expect(iframe).toHaveAttribute('sandbox', 'allow-scripts');
        expect(await iframe.getAttribute('src')).toBeNull();
        expect(await iframe.evaluate(element => element.contentDocument)).toBeNull();
        await expect(frame.locator('#frame-content')).toHaveAttribute('data-bridge', 'undefined');
        await expect(frame.locator('#frame-content')).toHaveAttribute('data-jquery', 'undefined');
        expect(await page.evaluate(() => typeof window.__ED_FRAME_API__)).toBe('undefined');

        await expect.poll(() => page.evaluate(() => window.frameTest.lifecycle)).toEqual([
            ['frontend_frame_render_started', 'ed-frame--stable-7--0'],
            ['frontend_frame_render_ended', 'ed-frame--stable-7--0'],
        ]);
        expect(await page.evaluate(() => {
            const { frameModule, root, ctx } = window.frameTest;
            return frameModule.mountFrontendFrames(root, ctx);
        })).toBe(0);

        const tail = frame.locator('#frame-tail');
        const height = () => iframe.evaluate(element => element.offsetHeight);
        const contentHeight = () => tail.evaluate(element => Math.ceil(element.ownerDocument.documentElement.getBoundingClientRect().height));
        await expect.poll(async () => await height() - await contentHeight()).toBe(0);
        await expect(tail).not.toBeInViewport();
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await expect(tail).toBeInViewport();
        expect(await tail.evaluate(element => element.ownerDocument.defaultView.scrollY)).toBe(0);

        const content = frame.locator('#frame-content');
        // CSSOM changes don't generate DOM mutation records.
        await content.evaluate(element => element.ownerDocument.styleSheets[0].insertRule('#frame-content { height: 90px !important; }'));
        await expect.poll(async () => await height() - await contentHeight()).toBe(0);
        await content.evaluate(element => element.ownerDocument.styleSheets[0].deleteRule(0));
        await expect.poll(async () => await height() - await contentHeight()).toBe(0);

        const resizeContent = px => content.evaluate((element, value) => { element.style.height = `${value}px`; }, px);
        for (const px of [40, 450, 30]) {
            await resizeContent(px);
            await expect.poll(async () => await height() - await contentHeight()).toBe(0);
        }
        const shortHeight = await height();
        await frame.locator('#viewport-content').evaluate(element => { element.hidden = false; });
        await expect.poll(height).toBeGreaterThan(shortHeight);
        const viewportHeight = await height();
        // A 100vh element plus margins must not repeatedly grow with its iframe.
        await iframe.evaluate(() => new Promise(resolve => {
            let frames = 10;
            function tick() { if (--frames) requestAnimationFrame(tick); else resolve(); }
            requestAnimationFrame(tick);
        }));
        expect(await height()).toBe(viewportHeight);

        await frame.locator('#viewport-content').evaluate(element => { element.hidden = true; });
        await content.evaluate(element => {
            element.style.overflowY = 'auto';
            const inner = element.ownerDocument.createElement('div');
            inner.style.height = '500px';
            element.append(inner);
        });
        await expect.poll(height).toBe(shortHeight);
        expect(await content.evaluate(element => {
            element.scrollTop = 100;
            return element.scrollTop;
        })).toBe(100);

        await expect(page.locator('.mes_text').locator('details, summary, pre')).toHaveCount(0);

        await page.evaluate(() => {
            const { frameModule, root } = window.frameTest;
            frameModule.unmountFrontendFrames(root);
        });
        await expect(iframe).toHaveCount(0);
        const restored = page.locator('.mes_text > pre');
        await expect(restored).toBeVisible();
        expect(await restored.textContent()).toBe(source);
    });
}
