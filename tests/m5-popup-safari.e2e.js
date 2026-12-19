import { expect, test } from '@playwright/test';
import { testSetup } from './frontend/frontent-test-utils.js';

test('Safari popup styles follow live body, large-dialog and textarea state', async ({ page }) => {
    await testSetup.awaitST({ page });
    await page.evaluate(async () => {
        const { Popup, POPUP_TYPE } = await window.__emberDeskTest.load('popup');
        document.body.classList.add('safari');
        window.safariPopup = new Popup('<h3>Safari test</h3>', POPUP_TYPE.TEXT);
        void window.safariPopup.show();
    });
    const body = page.locator('dialog[open][data-react-popup] .popup-body');
    await expect(body).toBeVisible();
    await body.evaluate(el => { const dialog = el.closest('dialog'); dialog.style.height = '400px'; dialog.style.padding = '0'; });
    const inspect = () => body.evaluate(el => ({ height: getComputedStyle(el).height, maxHeight: getComputedStyle(el).maxHeight, parentHeight: `${el.parentElement.clientHeight}px` }));
    const normal = await inspect();
    expect(normal.maxHeight).toBe(`${await page.evaluate(() => innerHeight * 0.9)}px`);
    await body.evaluate(el => el.closest('dialog').classList.add('large_dialogue_popup'));
    expect((await inspect()).height).toBe((await inspect()).parentHeight);
    await body.evaluate(el => { el.closest('dialog').classList.remove('large_dialogue_popup'); el.insertAdjacentHTML('beforeend', '<textarea class="maximized_textarea"></textarea>'); });
    expect((await inspect()).height).toBe((await inspect()).parentHeight);
    await body.evaluate(el => el.querySelector('.maximized_textarea').remove());
    expect((await inspect()).height).toBe(normal.height);
    await page.evaluate(() => document.body.classList.remove('safari'));
    expect((await inspect()).maxHeight).not.toBe(normal.maxHeight);
});
