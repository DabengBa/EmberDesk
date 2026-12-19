import { expect, test } from '@playwright/test';

import { testSetup } from './frontend/frontent-test-utils.js';

test.setTimeout(120_000);

test('workspace route exit closes owned popups and leaves unrelated dialogs alone', async ({ page }) => {
    await testSetup.awaitST({ page });
    const bootAt = await page.evaluate(() => window.__emberDeskStartup?.appReadyAtMs);
    expect(typeof bootAt).toBe('number');

    await page.evaluate(async () => {
        const { POPUP_TYPE, Popup } = await import('/scripts/popup.js');
        const { getWorkspacePopupPanels, openWorkspacePopupPanel } = await import('/react/login/workspace/popup-panels.js');
        const state = {
            closeCalls: [],
            releases: [],
            results: [],
            getPanels: getWorkspacePopupPanels,
        };
        window.__popupTeardown = state;

        for (let i = 0; i < 2; i++) {
            const host = document.createElement('div');
            const popup = new Popup(host, POPUP_TYPE.TEXT, '', {});
            const release = openWorkspacePopupPanel(
                'toolBindingEditor',
                { existing: null, bindings: [], controller: { submit: () => null } },
                host,
                () => { state.closeCalls.push(i); void popup.completeCancelled(); },
            );
            state.releases.push(release);
            state.results.push(popup.show());
        }

        const unownedHost = document.createElement('div');
        unownedHost.textContent = 'Unowned dialog';
        const unowned = new Popup(unownedHost, POPUP_TYPE.TEXT, '', {});
        state.closeUnowned = () => void unowned.completeCancelled();
        state.unownedResult = unowned.show();
    });

    await expect(page.locator('dialog[data-react-popup]')).toHaveCount(3);
    await expect(page.locator('[data-react-workspace-popup-panel="toolBindingEditor"][data-host]')).toHaveCount(2);
    expect(await page.evaluate(() => window.__popupTeardown.getPanels().toolBindingEditor.length)).toBe(2);

    await page.evaluate(() => {
        history.pushState({}, '', '/settings');
        window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await expect.poll(() => new URL(page.url()).pathname).toBe('/settings');
    await expect(page.locator('[data-settings-surface="page"]')).toBeVisible();
    expect(await page.evaluate(() => window.__emberDeskStartup?.appReadyAtMs)).toBe(bootAt);

    await expect(page.locator('[data-react-workspace-popup-panel="toolBindingEditor"][data-host]')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.__popupTeardown.closeCalls.slice().sort())).toEqual([0, 1]);
    await expect.poll(() => page.evaluate(() => window.__popupTeardown.getPanels().toolBindingEditor.length)).toBe(0);

    // The unrelated dialog is not registered with either workspace owner, so
    // workspace teardown must not cancel it.
    await expect(page.locator('dialog[data-react-popup]')).toHaveCount(1);
    await expect(page.getByText('Unowned dialog')).toBeVisible();
    await page.evaluate(() => window.__popupTeardown.closeUnowned());
    await expect(page.locator('dialog[data-react-popup]')).toHaveCount(0);
});

test('late tag-manager open after leaving and re-entering the workspace does not show an empty dialog', async ({ page }) => {
    let releaseRequest;
    let requestStarted;
    const started = new Promise(resolve => { requestStarted = resolve; });
    const gate = new Promise(resolve => { releaseRequest = resolve; });
    await page.route('**/*tag-color-picker*.js', async route => {
        requestStarted();
        await gate;
        await route.continue();
    });
    await testSetup.awaitST({ page });
    await page.evaluate(() => { history.pushState({}, '', '/'); window.dispatchEvent(new PopStateEvent('popstate')); });
    await expect.poll(() => page.evaluate(async () => {
        const runtime = await import('/react/login/workspace/popup-panels.js');
        return runtime.isDeclarativePopupPanelsActivationCurrent(runtime.getDeclarativePopupPanelsActivation());
    })).toBe(true);
    await page.evaluate(async () => {
        const { openCharacterTagManager } = await import('/react/login/workspace/characters.js');
        window.__lateTagOpen = openCharacterTagManager();
    });
    await started;
    await page.evaluate(() => {
        history.pushState({}, '', '/settings');
        window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await expect(page.locator('[data-settings-surface="page"]')).toBeVisible();
    await page.evaluate(path => {
        history.pushState({}, '', path);
        window.dispatchEvent(new PopStateEvent('popstate'));
    }, '/');
    await expect.poll(() => page.evaluate(async () => {
        const runtime = await import('/react/login/workspace/popup-panels.js');
        return runtime.isDeclarativePopupPanelsActivationCurrent(runtime.getDeclarativePopupPanelsActivation());
    })).toBe(true);
    releaseRequest();
    await page.evaluate(() => window.__lateTagOpen);
    await expect(page.locator('#tag_view_list')).toHaveCount(0);
    await page.evaluate(async () => {
        const { openCharacterTagManager } = await import('/react/login/workspace/characters.js');
        window.__freshTagOpen = openCharacterTagManager();
    });
    await expect(page.locator('#tag_view_list')).toBeVisible();
});
