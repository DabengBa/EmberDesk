import { expect, test } from '@playwright/test';

import { testSetup } from './frontend/frontent-test-utils.js';

test('notifications use the compiled owner and keep real DOM behavior without the legacy stylesheet', async ({ page }) => {
    await testSetup.awaitST({ page });

    const result = await page.evaluate(async () => {
        const requestNames = performance.getEntriesByType('resource').map(entry => entry.name);
        const retiredShimStatus = (await fetch('/scripts/notifications.js')).status;
        const compiled = (await import('/react/login/workspace/notifications.js')).default;
        compiled.clear();
        const toast = compiled.info('compiled owner', '', {
            timeOut: 0,
            closeButton: true,
            rtl: true,
            showDuration: 0,
            hideDuration: 0,
        });
        const close = toast.querySelector('.toast-close-button');
        const style = getComputedStyle(toast);
        const closeStyle = getComputedStyle(close);
        const containerStyle = getComputedStyle(toast.parentNode);
        const result = {
            retiredShimStatus,
            sameBridge: compiled === globalThis.emberDeskNotifications,
            legacySheet: requestNames.some(name => name.includes('/css/notifications.css')),
            realHandle: toast instanceof HTMLElement,
            linkedDom: toast.parentNode?.id === 'toast-container' && toast.parentNode.contains(toast),
            ariaLive: toast.getAttribute('aria-live'),
            rtl: toast.classList.contains('rtl'),
            position: containerStyle.position,
            pointerEvents: containerStyle.pointerEvents,
            childPointerEvents: style.pointerEvents,
            background: style.backgroundColor,
            width: style.width,
            closeColor: closeStyle.color,
            closeCursor: closeStyle.cursor,
        };
        compiled.clear(toast, { force: true });
        result.removed = !toast.isConnected;
        return result;
    });

    expect(result).toEqual({
        retiredShimStatus: 404,
        sameBridge: true,
        legacySheet: false,
        realHandle: true,
        linkedDom: true,
        ariaLive: 'polite',
        rtl: true,
        position: 'fixed',
        pointerEvents: 'none',
        childPointerEvents: 'auto',
        background: 'rgb(47, 150, 180)',
        width: '300px',
        closeColor: 'rgb(255, 255, 255)',
        closeCursor: 'pointer',
        removed: true,
    });
});

test('compiled notification styles use one stylesheet in narrow and modal viewports', async ({ page }) => {
    await testSetup.awaitST({ page });
    await page.setViewportSize({ width: 400, height: 800 });
    const result = await page.evaluate(async () => {
        const notifications = (await import('/react/login/workspace/notifications.js')).default;
        notifications.clear();
        const dialog = document.createElement('dialog');
        dialog.id = 'notification-modal-probe';
        document.body.append(dialog);
        dialog.showModal();
        const toast = notifications.info('modal probe', '', { timeOut: 0, showDuration: 0, hideDuration: 0 });
        const container = document.querySelector('#notification-modal-probe #toast-container');
        const style = getComputedStyle(toast);
        const result = {
            containers: document.querySelectorAll('#toast-container').length,
            inModalTopLayer: Boolean(container) && container.contains(toast),
            width: style.width,
            padding: style.padding,
            background: style.backgroundColor,
        };
        notifications.clear();
        dialog.close();
        dialog.remove();
        return result;
    });

    expect(result).toEqual({
        containers: 1,
        inModalTopLayer: true,
        width: '270px',
        padding: '8px 8px 8px 50px',
        background: 'rgb(47, 150, 180)',
    });
});
