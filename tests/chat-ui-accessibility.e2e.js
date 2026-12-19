import { test as base, expect } from '@playwright/test';
import { testSetup } from './frontend/frontent-test-utils.js';
import { openWorkspacePanelFixture } from './helpers/workspace-panel-fixture.js';

const backup = { file_name: 'Chat backup 2026-10-12.jsonl', last_mes: '2026-10-12', file_size: '80 KB', chat_items: 84 };

async function mountSurfaces(page) {
    await page.addInitScript(() => localStorage.setItem('language', 'en'));
    await page.route('**/csrf-token', route => route.fulfill({ json: { token: 'test-token' } }));
    await page.route('**/api/**', route => route.fulfill({ status: 418, json: { error: 'Unmocked API operation' } }));
    await page.route('**/api/backups/chat/get', route => route.fulfill({ json: [backup] }));
    await page.route('**/api/backups/chat/download', route => route.fulfill({ body: JSON.stringify({ name: 'Assistant', send_date: '2026-10-12', mes: 'Backup preview.' }) }));
    await openWorkspacePanelFixture(page, `<button id="background-action">Background action</button>
        <div id="send_form"></div><div id="options" style="display:none"></div>
        <div id="chat"><div class="mes" mesid="0"><div class="mes_text">First message</div></div></div>
    `);

    await page.evaluate(async () => {
        document.body.classList.add('noShadows');
        const original = document.getElementById('shadow_select_chat_popup');
        const fixtureShell = original.cloneNode(true);
        fixtureShell.id = 'fixture_select_chat_popup';
        const fixtureHost = fixtureShell.querySelector('#emberdesk-react-select-chat-host') ?? fixtureShell;
        fixtureHost.replaceChildren();
        document.body.append(fixtureShell);
        original.remove();
        window.toastr = { options: {}, info() {}, warning() {}, error() {}, success() {} };
        const module = await (await window.__emberDeskTest.load('workspace-panels-react-bridge')).loadWorkspacePanelsModule();
        const controller = module.createHistoryPanelController({ load: async () => [], restoreFocus() {} });
        const items = ['Current chat', 'VeryLongChatFilename'.repeat(10)].map(fileName => ({ fileName, fileSize: '80 KB', messageCount: 84, preview: 'Chat preview.', dateLabel: 'Oct 12, 2026, 1:00 AM' }));
        controller.project(items, '', []);
        const fixtureProps = {
            controller,
            listState: { currentChat: 'Current chat', avatarImg: '/img/ai4.png' },
            listBridge: { openChat(name) { window.openedChats.push(name); } },
            onSearch() {},
            onClose() {},
            onNewChat() {},
            onImportFile() {},
            registerPresentation(presentation) { window.fixtureSelectChatPresentation = presentation; },
            onClosed() {},
            backupCommands: {
                restoreChatBackup: async () => {
                    window.restoreCalls = (window.restoreCalls ?? 0) + 1;
                    return new Promise(resolve => { window.completeRestore = () => resolve(['Restored chat']); });
                },
            },
        };
        const mount = document.createElement('div');
        fixtureHost.append(mount);
        const portal = module.mountFixtureSelectChatPopup(mount, fixtureProps);
        await new Promise((resolve, reject) => {
            const deadline = Date.now() + 5000;
            const check = () => {
                if (window.fixtureSelectChatPresentation) resolve();
                else if (Date.now() > deadline) reject(new Error('SelectChatPopup presentation was not registered'));
                else setTimeout(check, 10);
            };
            check();
        });
        window.fixtureSelectChatPopupPortal = portal;

        const optionsHost = document.createElement('div');
        document.getElementById('options').append(optionsHost);
        module.mountOptionsMenu(optionsHost, { canRegenerate: true, canContinue: true }, () => {});
        module.mountChatComposer(document.getElementById('send_form'));
        (await window.__emberDeskTest.load('foundation')).initKeyboard();
        window.fixtureSelectChatPresentation?.open();
    });
}

const test = base.extend({
    page: async ({ page }, use) => {
        await mountSurfaces(page);
        await use(page);
    },
});

test('backup preview is named, modal, keyboard-contained and restores focus', async ({ page }) => {
    await page.locator('#fixture_select_chat_popup [data-chat-backups-toggle]').click();
    const trigger = page.getByRole('button', { name: 'View backup' });
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: backup.file_name });
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate(element => element.matches(':modal'))).toBe(true);
    expect(await dialog.evaluate(element => element.contains(document.activeElement))).toBe(true);
    await page.locator('#background-action').evaluate(element => element.focus());
    expect(await dialog.evaluate(element => element.contains(document.activeElement))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
});

test('backup deletion returns focus to the browser when its trigger is removed', async ({ page }) => {
    await page.route('**/api/backups/chat/delete', route => route.fulfill({ json: {} }));
    const toggle = page.locator('#fixture_select_chat_popup [data-chat-backups-toggle]');
    await toggle.click();
    await page.getByRole('button', { name: 'Delete backup' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Delete backup?' });
    await dialog.getByRole('button', { name: 'Delete backup' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(toggle).toBeFocused();
});

test('backup loading failure has retry and an explicit empty state', async ({ page }) => {
    await page.route('**/api/backups/chat/get', route => route.fulfill({ status: 500, json: { error: 'failure' } }));
    await page.locator('#fixture_select_chat_popup [data-chat-backups-toggle]').click();
    await expect(page.getByRole('alert')).toContainText('Could not load chat backups');
    await page.route('**/api/backups/chat/get', route => route.fulfill({ json: [] }));
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.locator('[data-chat-backups-list]').getByRole('status')).toContainText('No chat backups yet');
});

test('restore is busy and cannot be submitted twice', async ({ page }) => {
    await page.locator('#fixture_select_chat_popup [data-chat-backups-toggle]').click();
    const restore = page.getByRole('button', { name: 'Restore backup' });
    await restore.click();
    await expect(restore).toBeDisabled();
    await expect(page.locator('[data-chat-backups-list]').getByRole('status')).toContainText('Restoring backup');
    await restore.evaluate(element => element.click());
    expect(await page.evaluate(() => window.restoreCalls)).toBe(1);
    await page.evaluate(() => window.completeRestore());
    await expect(restore).toBeEnabled();
});

test('backup deletion identifies the file and preserves failed confirmation', async ({ page }) => {
    await page.route('**/api/backups/chat/delete', route => route.fulfill({ status: 500, json: { error: 'failure' } }));
    await page.locator('#fixture_select_chat_popup [data-chat-backups-toggle]').click();
    await page.getByRole('button', { name: 'Delete backup' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Delete backup?' });
    await expect(dialog).toContainText(backup.file_name);
    await dialog.getByRole('button', { name: 'Delete backup' }).click();
    await expect(dialog.getByRole('alert')).toContainText('Could not delete');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Delete backup' })).toBeEnabled();
});

test('chat preview and native keyboard action each open a chat once', async ({ page }) => {
    await page.evaluate(() => { window.openedChats = []; });
    const row = page.locator('#fixture_select_chat_popup .select_chat_block').first();
    const preview = await row.locator('.select_chat_block_mes').boundingBox();
    await page.mouse.click(preview.x + preview.width / 2, preview.y + preview.height / 2);
    await row.locator('.select_chat_open').press('Enter');
    await row.locator('.select_chat_open').press('Space');
    const name = await row.getAttribute('file_name');
    expect(await page.evaluate(() => window.openedChats)).toEqual([name, name, name]);
});

for (const width of [1440, 390]) {
    test(`history and options remain legible and reachable at ${width}px`, async ({ page }, testInfo) => {
        await page.setViewportSize({ width, height: 900 });
        await expect(page.getByRole('dialog', { name: /Chat History/ })).toBeVisible();
        await expect(page.locator('#fixture_select_chat_popup').getByRole('searchbox', { name: 'Search chats' })).toBeVisible();
        expect(await page.locator('#fixture_select_chat_popup #select_chat_popup').evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
        await expect(page.locator('[id="select_chat_name_wrapper"]')).toHaveCount(0);
        for (const button of await page.locator('#fixture_select_chat_popup').getByRole('button', { name: 'Delete chat file' }).all()) {
            const box = await button.boundingBox();
            expect(box.x + box.width).toBeLessThanOrEqual(width);
            expect(box.width).toBeGreaterThanOrEqual(width === 390 ? 44 : 32);
        }
        await page.screenshot({ path: testInfo.outputPath(`chat-history-${width}.png`) });
        await page.evaluate(() => {
            const shell = document.getElementById('fixture_select_chat_popup');
            if (shell instanceof HTMLDialogElement) shell.close();
            else shell.style.display = 'none';
            document.getElementById('options').style.display = 'block';
        });
        const items = page.locator('#options button:visible');
        const positions = await items.evaluateAll(elements => elements.map(element => {
            const rect = element.getBoundingClientRect();
            return { x: rect.x, y: rect.y, opacity: getComputedStyle(element).opacity, alignment: getComputedStyle(element).justifyContent };
        }));
        expect(positions.every(item => item.opacity === '1')).toBe(true);
        expect(positions.every(item => item.alignment === 'flex-start')).toBe(true);
        expect(positions.every(item => item.x === positions[0].x)).toBe(true);
        expect(positions.every((item, index) => index === 0 || item.y > positions[index - 1].y)).toBe(true);
        await page.screenshot({ path: testInfo.outputPath(`chat-options-${width}.png`) });
    });
}


base('generic rename input and actions expose native accessible controls', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('language', 'en'));
    await testSetup.awaitST({ page });
    await page.evaluate(async () => {
        const { Popup, POPUP_TYPE } = await window.__emberDeskTest.load('popup');
        const { renderTemplateAsync } = await window.__emberDeskTest.load('foundation');
        const content = await renderTemplateAsync('chatRename');
        void new Popup(content, POPUP_TYPE.INPUT, 'Current chat').show();
    });
    const dialog = page.getByRole('dialog', { name: 'Enter the new name for the chat:' });
    await expect(dialog.getByRole('textbox', { name: 'Enter the new name for the chat:' })).toHaveValue('Current chat');
    expect(await dialog.getByRole('button', { name: 'Save', exact: true }).evaluate(element => element.tagName)).toBe('BUTTON');
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
});
