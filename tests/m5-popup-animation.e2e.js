/* global window */
import { expect, test } from '@playwright/test';
import { testSetup } from './frontend/frontent-test-utils.js';

test('native popup phases retain animation, backdrop, toast and completion timing', async ({ page }) => {
    await testSetup.awaitST({ page });
    const results = await page.evaluate(async () => {
        const { Popup, POPUP_TYPE } = await import('/scripts/popup.js');
        document.body.classList.remove('no-blur');
        document.documentElement.style.setProperty('--animation-duration', '100ms');
        document.documentElement.style.setProperty('--SmartThemeBlurStrength', '3px');

        const inspect = (dialog) => {
            const style = getComputedStyle(dialog);
            const backdrop = getComputedStyle(dialog, '::backdrop');
            const toast = dialog.querySelector('#toast-container');
            return {
                modal: dialog.matches(':modal'), opening: dialog.hasAttribute('opening'), closing: dialog.hasAttribute('closing'),
                name: style.animationName, duration: style.animationDuration, timing: style.animationTimingFunction,
                backdropName: backdrop.animationName, backdropDuration: backdrop.animationDuration,
                backdropFilter: backdrop.backdropFilter, backdropColor: backdrop.backgroundColor,
                toastVisibility: toast ? getComputedStyle(toast).visibility : null,
            };
        };
        const cases = [];
        for (const animation of ['fast', 'slow', 'none']) {
            const events = [];
            const popup = new Popup('<h3>Animation proof</h3>', POPUP_TYPE.CONFIRM, '', {
                animation,
                onOpen: () => events.push('open'),
                onClose: () => events.push('close'),
            });
            popup.dlg.addEventListener('animationend', event => {
                if (event.target === popup.dlg && !event.pseudoElement) events.push(popup.dlg.hasAttribute('closing') ? 'end-close' : 'end-open');
            });
            const result = popup.show();
            const opening = inspect(popup.dlg);
            await new Promise(resolve => {
                const poll = () => events.includes('open') ? resolve() : setTimeout(poll, 5);
                poll();
            });
            const open = inspect(popup.dlg);
            document.body.classList.add('no-blur');
            const noBlur = inspect(popup.dlg);
            document.body.classList.remove('no-blur');
            void popup.completeAffirmative();
            await new Promise(resolve => {
                const poll = () => popup.dlg.hasAttribute('closing') ? resolve() : setTimeout(poll, 0);
                poll();
            });
            const closing = inspect(popup.dlg);
            const beforeClose = [...events];
            await result;
            cases.push({ animation, opening, open, noBlur, closing, beforeClose, events, connected: popup.dlg.isConnected });
        }
        return cases;
    });
    for (const [index, result] of results.entries()) {
        const duration = ['0.1s', '0.3s', '0s'][index];
        expect(result.opening).toMatchObject({ modal: true, opening: true, closing: false, duration, timing: 'ease-in-out', backdropDuration: duration, backdropFilter: 'blur(6px)', toastVisibility: 'hidden' });
        expect(result.opening.name).not.toBe('none');
        expect(result.opening.backdropName).not.toBe('none');
        expect(result.open.backdropFilter).toBe('blur(6px)');
        expect(result.open.backdropColor).not.toBe('rgba(0, 0, 0, 0)');
        expect(result.open.toastVisibility).toBe('visible');
        expect(result.noBlur.backdropFilter).toBe('none');
        expect(result.closing).toMatchObject({ modal: true, closing: true, duration, backdropDuration: duration });
        expect(result.closing.name).not.toBe(result.opening.name);
        expect(result.closing.backdropName).not.toBe(result.opening.backdropName);
        expect(result.beforeClose).not.toContain('close');
        expect(result.events).toEqual(['end-open', 'open', 'end-close', 'close']);
        expect(result.connected).toBe(false);
    }
});
