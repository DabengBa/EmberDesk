import { createIsolatedServerTest, expect } from './helpers/isolated-e2e-server.js';
import { testSetup } from './frontend/frontent-test-utils.js';
const test = createIsolatedServerTest();

test.setTimeout(90_000);

async function selectCharacter(page, name) {
    return page.evaluate(async name => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const context = getContext();
        context.chatCompletionSettings.chat_memory_enabled = false;
        const index = context.characters.findIndex(character => character.name === name);
        if (index < 0) throw new Error(`Missing seeded character ${name}`);
        await context.selectCharacterById(index);
        return { id: String(index), avatar: context.characters[index].avatar, chat: context.characters[index].chat };
    }, name);
}

async function renameCurrentChat(page, name) {
    expect(await page.evaluate(async newFileName => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const context = getContext();
        const { renameCharacterChat } = await window.__emberDeskTest.load('chat-ops');
        return renameCharacterChat({ characterId: String(context.characterId), oldFileName: context.characters[context.characterId].chat, newFileName, loader: false });
    }, name)).toBe(true);
}

test('same-name drafts stay scoped to avatar through rename', async ({ page }) => {
    await testSetup.awaitST({ page });
    await page.evaluate(async () => {
        const { setOnlineStatus } = await window.__emberDeskTest.load('settings-runtime');
        setOnlineStatus('Valid');
    });
    const shared = 'Shared migration drafts';
    await selectCharacter(page, 'Dev Character 041');
    await renameCurrentChat(page, shared);
    await page.locator('#send_textarea').fill('Alice draft');
    await selectCharacter(page, 'Dev Character 042');
    await renameCurrentChat(page, shared);
    await expect(page.locator('#send_textarea')).toHaveValue('');
    await page.locator('#send_textarea').fill('Bob draft');
    await renameCurrentChat(page, 'Renamed migration draft');
    await expect(page.locator('#send_textarea')).toHaveValue('Bob draft');
    await selectCharacter(page, 'Dev Character 041');
    await expect(page.locator('#send_textarea')).toHaveValue('Alice draft');
    await selectCharacter(page, 'Dev Character 042');
    await expect(page.locator('#send_textarea')).toHaveValue('Bob draft');
    await page.evaluate(async () => (await window.__emberDeskTest.load('chat-ops')).closeCurrentChatForDelete());
    await expect(page.locator('#send_textarea')).toHaveValue('');
    await selectCharacter(page, 'Dev Character 041');
    await expect(page.locator('#send_textarea')).toHaveValue('Alice draft');
});

test('chat shortcuts use message commands and preserve input priority', async ({ page }) => {
    await testSetup.awaitST({ page });
    await page.evaluate(async () => {
        const { setOnlineStatus } = await window.__emberDeskTest.load('settings-runtime');
        setOnlineStatus('Valid');
    });
    await selectCharacter(page, 'Dev Character 043');
    await page.evaluate(async () => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const context = getContext();
        context.chat.splice(0, context.chat.length,
            { name: 'You', is_user: true, is_system: false, mes: 'Earlier user message', send_date: Date.now() },
            ...Array.from({ length: 80 }, (_, index) => ({ name: 'Assistant', is_user: false, is_system: false, mes: `Assistant message ${index}`, send_date: Date.now() })));
        await (await window.__emberDeskTest.load('chat-ops')).printMessages();
    });
    const composer = page.locator('#send_textarea');
    const editor = page.locator('#curEditTextarea');
    await composer.fill('keep selection');
    await composer.evaluate(element => element.setSelectionRange(0, 4));
    await composer.press('ArrowUp');
    await expect(editor).toHaveCount(0);
    await composer.fill('');
    await composer.press('ArrowUp');
    await expect(editor).toHaveValue('Assistant message 79');
    await editor.fill('Committed through command');
    await editor.press('Enter');
    await editor.press('Shift+Enter');
    await expect(editor).toHaveValue('Committed through command\n\n');
    await editor.dispatchEvent('keydown', { key: 'Enter', ctrlKey: true, isComposing: true, bubbles: true });
    await expect(editor).toHaveCount(1);
    await editor.press('Control+Enter');
    await expect(editor).toHaveCount(0);
    await expect(page.locator('#chat .mes').last()).toContainText('Committed through command');
    expect(await page.evaluate(async () => (await window.__emberDeskTest.load('st-context')).getContext().chat.length)).toBe(81);
    await composer.press('Control+ArrowUp');
    await expect(editor).toHaveValue('Earlier user message');
    await editor.fill('Cancel this edit');
    await page.evaluate(async () => {
        const { Popup, POPUP_TYPE } = await window.__emberDeskTest.load('popup');
        window.shortcutPopup = new Popup('<h3>Shortcut modal</h3>', POPUP_TYPE.INPUT, 'modal value');
        window.shortcutPopupResult = window.shortcutPopup.show();
    });
    await page.locator('dialog[data-react-popup] .popup-input').press('Control+Enter');
    expect(await page.evaluate(() => window.shortcutPopupResult)).toBe('modal value');
    await expect(editor).toHaveCount(1);
    await editor.press('Escape');
    await expect(editor).toHaveCount(0);
    expect(await page.evaluate(async () => (await window.__emberDeskTest.load('st-context')).getContext().chat[0].mes)).toBe('Earlier user message');
});

test('Popup bridge keeps async confirm, nested cancel and focus', async ({ page }) => {
    await testSetup.awaitST({ page });
    await page.evaluate(async () => {
        const { setOnlineStatus } = await window.__emberDeskTest.load('settings-runtime');
        setOnlineStatus('Valid');
    });
    const opener = page.locator('#send_textarea');
    await expect(opener).toBeVisible();
    await opener.focus();
    await page.evaluate(async () => {
        const { Popup, POPUP_TYPE } = await window.__emberDeskTest.load('popup');
        window.popupEvents = [];
        window.outerPopup = new Popup('<h3>Outer confirmation</h3>', POPUP_TYPE.CONFIRM, '', {
            customInputs: [{ id: 'popup-check', label: 'Remember selection', defaultState: true }],
            onClosing: async popup => {
                window.popupEvents.push(['closing', popup.result, popup.inputResults.get('popup-check')]);
                return new Promise(resolve => { window.resolvePopupClose = resolve; });
            },
            onClose: () => { window.popupEvents.push(['closed']); },
        });
        // Existing consumers access these references before showing the dialog.
        window.outerPopup.dlg.dataset.consumerReference = 'ready';
        window.outerPopupResult = window.outerPopup.show();
    });
    const outer = page.locator('dialog[data-consumer-reference="ready"]');
    await expect(outer).toBeVisible();
    await expect(outer.locator('.popup-button-ok')).toBeFocused();
    await outer.locator('.popup-button-ok').click();
    await outer.locator('.popup-button-ok').click();
    expect(await page.evaluate(() => window.popupEvents)).toEqual([['closing', 1, true]]);
    await page.evaluate(() => window.resolvePopupClose(false));
    await expect(outer).toBeVisible();
    await page.evaluate(async () => {
        const { Popup, POPUP_TYPE } = await window.__emberDeskTest.load('popup');
        window.innerPopup = new Popup('<h3>Inner input</h3>', POPUP_TYPE.INPUT, 'inner');
        window.innerPopupResult = window.innerPopup.show();
    });
    const inner = page.locator('dialog[data-react-popup]').last();
    await expect(inner.locator('.popup-input')).toBeFocused();
    await page.keyboard.press('Escape');
    expect(await page.evaluate(() => window.innerPopupResult)).toBeNull();
    await expect(outer.locator('.popup-button-ok')).toBeFocused();
    await outer.locator('.popup-button-ok').click();
    await page.evaluate(() => window.resolvePopupClose(true));
    expect(await page.evaluate(() => window.outerPopupResult)).toBe(1);
    expect(await page.evaluate(() => window.popupEvents)).toEqual([['closing', 1, true], ['closing', 1, true], ['closed']]);
    await expect(page.locator('[data-react-popup-host]')).toHaveCount(0);
    await expect(opener).toBeFocused();
});

test('Popup crop keeps image selection and confirmed result', async ({ page }) => {
    const cropAssets = [];
    page.on('response', response => {
        const path = new URL(response.url()).pathname;
        if (path === '/lib/cropper.min.js' || path === '/css/cropper.min.css') cropAssets.push(path);
    });

    await testSetup.awaitST({ page });
    expect(cropAssets).toEqual([]);
    await page.evaluate(async () => {
        const canvas = document.createElement('canvas');
        canvas.width = 1200; canvas.height = 600;
        const context = canvas.getContext('2d');
        context.fillStyle = '#ef782f'; context.fillRect(0, 0, 600, 600);
        context.fillStyle = '#1261e8'; context.fillRect(600, 0, 600, 600);
        const { Popup, POPUP_TYPE } = await window.__emberDeskTest.load('popup');
        window.cropPopup = new Popup('<h3>Crop image</h3>', POPUP_TYPE.CROP, '', { cropImage: canvas.toDataURL(), cropAspect: 1 });
        window.cropPopupResult = window.cropPopup.show();
    });
    const dialog = page.locator('dialog[data-react-popup]');
    await expect(dialog.locator('.popup-button-ok')).toBeEnabled();
    expect(cropAssets).toEqual(['/lib/cropper.min.js']);
    const before = await page.evaluate(() => ({ ...window.cropPopup.cropData }));
    expect(before).toMatchObject({ x: 300, y: 0, width: 600, height: 600, want_resize: true });
    await dialog.getByRole('button', { name: /^(Shrink crop|缩小裁剪框)$/ }).click();
    await expect.poll(() => page.evaluate(() => window.cropPopup.cropData.width)).toBeLessThan(before.width);
    await dialog.getByRole('button', { name: /^(Reset crop|重置裁剪框)$/ }).click();
    await expect.poll(() => page.evaluate(() => window.cropPopup.cropData)).toEqual(before);
    const selection = dialog.locator('cropper-selection');
    const box = await selection.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * .65, box.y + box.height / 2, { steps: 4 });
    await page.mouse.up();
    await expect.poll(() => page.evaluate(() => window.cropPopup.cropData.x)).toBeGreaterThan(before.x);
    const moved = await page.evaluate(() => window.cropPopup.cropData);
    await page.setViewportSize({ width: 480, height: 820 });
    await expect.poll(async () => (await selection.boundingBox()).width).toBeLessThan(box.width);
    expect(await page.evaluate(() => window.cropPopup.cropData)).toEqual(moved);
    await dialog.locator('.popup-button-ok').click();
    const preview = await page.evaluate(async () => {
        const url = await window.cropPopupResult;
        const image = new Image();
        image.src = url;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image, 0, 0);
        return { jpeg: url.startsWith('data:image/jpeg;base64,'), width: canvas.width, height: canvas.height,
            left: ctx.getImageData(25, 300, 1, 1).data[0], right: ctx.getImageData(575, 300, 1, 1).data[2] };
    });
    expect(preview).toMatchObject({ jpeg: true, width: 600, height: 600 });
    expect(preview.left).toBeGreaterThan(200);
    expect(preview.right).toBeGreaterThan(200);
    await expect(page.locator('[data-react-popup-host]')).toHaveCount(0);
    // Character lore bindings now use React controls in the same popup runtime.
    await selectCharacter(page, 'Dev Character 044');
    await page.evaluate(async () => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const context = getContext();
        document.getElementById('set_character_world').dataset.chid = String(context.characterId);
        window.lorebookPopup = (await window.__emberDeskTest.load('character-lifecycle')).openCharacterWorldPopup();
    });
    const worldBindingPopup = page.locator('dialog[data-react-popup]');
    await expect(worldBindingPopup.getByRole('searchbox')).toBeVisible();
    const search = worldBindingPopup.getByRole('searchbox', { name: /^(搜索世界书|Search World Info)$/ });
    const additional = worldBindingPopup.getByRole('group', { name: /^(附属书|Auxiliary books)$/ });
    const primary = worldBindingPopup.getByRole('combobox', { name: /^(主世界书|Primary world book)$/ });
    await expect(primary).toBeVisible();
    await expect(additional).toBeVisible();

    await search.fill('Dev World 02');
    await expect(additional.getByRole('checkbox')).toHaveCount(1);
    const originalPrimary = await primary.inputValue();
    const nextPrimary = originalPrimary === 'Dev World 02' ? '' : 'Dev World 02';
    await primary.selectOption(nextPrimary);
    await expect(primary).toHaveValue(nextPrimary);
    await expect(primary).toBeEnabled();
    await search.clear();
    await primary.selectOption(originalPrimary);
    await expect(primary).toHaveValue(originalPrimary);
    await search.fill('Dev World 02');
    const book = additional.getByRole('checkbox', { name: 'Dev World 02' });
    await book.check();
    await expect(book).toBeChecked();
    await book.uncheck();
    await expect(book).not.toBeChecked();
    await expect(page.locator('dialog[data-react-popup] .select2-container')).toHaveCount(0);
    await page.setViewportSize({ width: 320, height: 600 });
    await expect(search).toBeInViewport();
    await expect(book).toBeInViewport();
    await expect(worldBindingPopup.locator('.popup-button-ok')).toBeInViewport();
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.lorebookPopup);
    await expect(page.locator('[data-react-popup-host]')).toHaveCount(0);
});

test('Popup crop reports an asset load failure and can be reopened', async ({ page }) => {
    await page.route('**/lib/cropper.min.js', route => route.abort(), { times: 1 });
    await testSetup.awaitST({ page });
    const openCrop = () => page.evaluate(async () => {
        const { Popup, POPUP_TYPE } = await window.__emberDeskTest.load('popup');
        const cropImage = document.createElement('canvas').toDataURL();
        void new Popup('Crop retry', POPUP_TYPE.CROP, '', { cropImage }).show().catch(() => {});
    });
    await openCrop();
    await expect(page.getByText('Unable to load /lib/cropper.min.js')).toBeVisible();
    await openCrop();
    await expect(page.locator('dialog[data-react-popup] .popup-button-ok')).toBeEnabled();
});
