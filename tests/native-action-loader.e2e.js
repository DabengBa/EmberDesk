/* global window, document */
import { expect, test } from '@playwright/test';
import { openWorkspacePanelFixture } from './helpers/workspace-panel-fixture.js';

test.beforeEach(async ({ page }) => {
    await openWorkspacePanelFixture(page, '<div id="preloader"></div>');
    await page.evaluate(async () => {
        for (const name of ['$', 'jQuery']) {
            Object.defineProperty(window, name, {
                configurable: true,
                get() { throw new Error(`Unexpected ${name} access`); },
            });
        }
        const [{ installPopupRuntime }, { createPopupRuntime }] = await Promise.all([
            window.__emberDeskTest.load('popup'),
            window.__emberDeskTest.load('popup-runtime'),
        ]);
        installPopupRuntime(createPopupRuntime);
        window.actionLoader = await window.__emberDeskTest.load('action-loader');
    });
});

test.describe('action loader native filter', () => {
    test('last handle animates natively and waits for transition and Popup completion', async ({ page }) => {
        const state = await page.evaluate(async () => {
            const options = { toastMode: 'none', message: 'Loading' };
            const first = window.actionLoader.showActionLoader(options);
            const last = window.actionLoader.showActionLoader(options);
            const element = document.querySelector('#loader');
            document.querySelector('#load-spinner').style.transitionDuration = '0.2s';
            await first.hide();
            const afterFirst = { attached: element.isConnected, filter: element.style.filter, popupOpen: Boolean(document.querySelector('dialog.popup[open]')) };
            let resolved = false;
            const hiding = last.hide().then(() => { resolved = true; });
            const during = {
                attached: element.isConnected,
                filter: element.style.filter,
                opacity: element.style.opacity,
                resolved,
            };
            element.dispatchEvent(new Event('transitionend', { bubbles: true }));
            await hiding;
            const afterTransition = {
                attached: element.isConnected,
                preloader: Boolean(document.querySelector('#preloader')),
                resolved,
                popupOpen: Boolean(document.querySelector('dialog.popup[open]')),
            };
            return { afterFirst, during, afterTransition };
        });
        expect(state.afterFirst).toEqual({ attached: true, filter: '', popupOpen: true });
        expect(state.during).toEqual({ attached: true, filter: 'blur(15px)', opacity: '0', resolved: false });
        expect(state.afterTransition).toEqual({ attached: false, preloader: false, resolved: true, popupOpen: false });
    });

    test('falls back after 500ms when no transition event arrives', async ({ page }) => {
        const state = await page.evaluate(async () => {
            const handle = window.actionLoader.showActionLoader({ toastMode: 'none' });
            const element = document.querySelector('#loader');
            document.querySelector('#load-spinner').style.transitionDuration = '0.2s';
            const hiding = handle.hide();
            await new Promise(resolve => setTimeout(resolve, 350));
            const before = element.isConnected;
            await new Promise(resolve => setTimeout(resolve, 250));
            await hiding;
            const after = element.isConnected;
            return { before, after, popupOpen: Boolean(document.querySelector('dialog.popup[open]')) };
        });
        expect(state).toEqual({ before: true, after: false, popupOpen: false });
    });

    for (const [label, duration, mode] of [
        ['immediate', '0.2s', 'immediate'],
        ['zero duration (including reduced motion)', '0s', 'auto'],
    ]) {
        test(`${label} removes the loader immediately and stop calls only onStop`, async ({ page }) => {
            const state = await page.evaluate(async ({ duration, mode }) => {
                const calls = [];
                const handle = window.actionLoader.showActionLoader({
                    toastMode: 'none',
                    overlayHideMode: mode,
                    onStop: () => calls.push('stop'),
                    onHide: () => calls.push('hide'),
                });
                const element = document.querySelector('#loader');
                document.querySelector('#load-spinner').style.transitionDuration = duration;
                await handle.stop();
                return {
                    afterStop: {
                        attached: element.isConnected,
                        filter: element.style.filter,
                        opacity: element.style.opacity,
                        preloader: Boolean(document.querySelector('#preloader')),
                        popupOpen: Boolean(document.querySelector('dialog.popup[open]')),
                    },
                    calls,
                };
            }, { duration, mode });
            expect(state.afterStop).toEqual({ attached: false, filter: 'blur(15px)', opacity: '0', preloader: false, popupOpen: false });
            expect(state.calls).toEqual(['stop']);
        });
    }

    test('regular function onStop and onHide callbacks preserve this as the loader handle', async ({ page }) => {
        const state = await page.evaluate(async () => {
            const stopResult = {};
            const stopHandle = window.actionLoader.showActionLoader({
                toastMode: 'none',
                overlayHideMode: 'immediate',
                onStop() {
                    stopResult.sameHandle = this === stopHandle;
                    stopResult.id = this?.id;
                },
            });
            await stopHandle.stop();

            const hideResult = {};
            const hideHandle = window.actionLoader.showActionLoader({
                toastMode: 'none',
                overlayHideMode: 'immediate',
                onHide() {
                    hideResult.sameHandle = this === hideHandle;
                    hideResult.id = this?.id;
                },
            });
            await hideHandle.hide();

            return {
                stop: { ...stopResult, expectedId: stopHandle.id },
                hide: { ...hideResult, expectedId: hideHandle.id },
            };
        });
        expect(state.stop).toEqual({ sameHandle: true, id: state.stop.expectedId, expectedId: state.stop.expectedId });
        expect(state.hide).toEqual({ sameHandle: true, id: state.hide.expectedId, expectedId: state.hide.expectedId });
        expect(state.stop.id).toBeTruthy();
        expect(state.hide.id).toBeTruthy();
    });
});
