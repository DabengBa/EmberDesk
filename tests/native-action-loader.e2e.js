/* global window, document */
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const publicRoot = fileURLToPath(new URL('../public/', import.meta.url));
const distRoot = fileURLToPath(new URL('../app/dist/', import.meta.url));
test.beforeEach(async ({ page }) => {
    await page.route('http://loader.test/**', async route => {
        const path = new URL(route.request().url()).pathname;
        const mocks = {
            '/': '<!doctype html><div id="preloader"></div>',

            '/lib.js': 'export const DOMPurify = { sanitize() { throw new Error("Unexpected toast sanitization"); } };',
            '/scripts/i18n.js': 'export const t = parts => parts[0];',
            '/scripts/popup.js': `
                export const POPUP_RESULT = { AFFIRMATIVE: 1, CANCELLED: 0 };
                export const POPUP_TYPE = { DISPLAY: 1 };
                export class Popup {
                    constructor(content) {
                        this.dlg = document.createElement('div');
                        this.closeButton = document.createElement('button');
                        this.dlg.append(content, this.closeButton);
                        window.popup = this;
                    }
                    show() { document.body.append(this.dlg); }
                    complete(result) {
                        window.completedWith = result;
                        return new Promise(resolve => { window.finishPopup = () => { this.dlg.remove(); resolve(); }; });
                    }
                }
            `,
        };
        const file = path.startsWith('/react/login/') ? `${distRoot}${path.slice('/react/login/'.length)}` : `${publicRoot}${path.slice(1)}`;
        const body = mocks[path] ?? await fs.readFile(file, 'utf8');
        await route.fulfill({ status: 200, contentType: path === '/' ? 'text/html' : 'application/javascript', body });
    });
    await page.goto('http://loader.test/');
    await page.evaluate(async () => {
        for (const name of ['$', 'jQuery']) Object.defineProperty(window, name, { configurable: true, get() { throw new Error(`Unexpected ${name} access`); } });
        window.actionLoader = await import('/scripts/action-loader.js');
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
            const afterFirst = { attached: element.isConnected, filter: element.style.filter, completed: window.completedWith };
            let resolved = false;
            const hiding = last.hide().then(() => { resolved = true; });
            const during = { attached: element.isConnected, filter: element.style.filter, opacity: element.style.opacity,
                completed: window.completedWith, resolved };
            element.dispatchEvent(new Event('transitionend', { bubbles: true }));
            await new Promise(resolve => setTimeout(resolve, 0));
            const afterTransition = { attached: element.isConnected, preloader: !!document.querySelector('#preloader'),
                completed: window.completedWith, resolved };
            window.finishPopup();
            await hiding;
            return { afterFirst, during, afterTransition, resolved, popupAttached: window.popup.dlg.isConnected };
        });
        expect(state.afterFirst).toEqual({ attached: true, filter: '', completed: undefined });
        expect(state.during).toEqual({ attached: true, filter: 'blur(15px)', opacity: '0', completed: undefined, resolved: false });
        expect(state.afterTransition).toEqual({ attached: false, preloader: false, completed: 1, resolved: false });
        expect(state.resolved).toBe(true);
        expect(state.popupAttached).toBe(false);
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
            const after = element.isConnected;
            const completed = window.completedWith;
            window.finishPopup();
            await hiding;
            return { before, after, completed };
        });
        expect(state).toEqual({ before: true, after: false, completed: 1 });
    });

    for (const [label, duration, mode] of [
        ['immediate', '0.2s', 'immediate'],
        ['zero duration (including reduced motion)', '0s', 'auto'],
    ]) {
        test(`${label} removes the loader immediately and stop calls only onStop`, async ({ page }) => {
            const state = await page.evaluate(async ({ duration, mode }) => {
                const calls = [];
                const handle = window.actionLoader.showActionLoader({ toastMode: 'none', overlayHideMode: mode,
                    onStop: () => calls.push('stop'), onHide: () => calls.push('hide') });
                const element = document.querySelector('#loader');
                document.querySelector('#load-spinner').style.transitionDuration = duration;
                const stopping = handle.stop();
                await new Promise(resolve => setTimeout(resolve, 0));
                const beforeCompletion = { attached: element.isConnected, filter: element.style.filter, opacity: element.style.opacity,
                    preloader: !!document.querySelector('#preloader'), completed: window.completedWith };
                window.finishPopup();
                await stopping;
                return { beforeCompletion, calls };
            }, { duration, mode });
            expect(state.beforeCompletion).toEqual({ attached: false, filter: 'blur(15px)', opacity: '0', preloader: false, completed: 1 });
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
            const stopping = stopHandle.stop();
            await new Promise(resolve => setTimeout(resolve, 0));
            window.finishPopup();
            await stopping;

            const hideResult = {};
            const hideHandle = window.actionLoader.showActionLoader({
                toastMode: 'none',
                overlayHideMode: 'immediate',
                onHide() {
                    hideResult.sameHandle = this === hideHandle;
                    hideResult.id = this?.id;
                },
            });
            const hiding = hideHandle.hide();
            await new Promise(resolve => setTimeout(resolve, 0));
            window.finishPopup();
            await hiding;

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
