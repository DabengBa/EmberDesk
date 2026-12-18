import { createIsolatedServerTest, expect } from './helpers/isolated-e2e-server.js';
import { testSetup } from './frontend/frontent-test-utils.js';
import { openWorkspacePanelFixture } from './helpers/workspace-panel-fixture.js';

const test = createIsolatedServerTest({ seedProfile: 'small' });

test('bulk message checkbox selects a deletion range with Space', async ({ page }) => {
    await testSetup.awaitST({ page });
    await page.evaluate(async () => {
        const { getContext } = await import('/scripts/st-context.js');
        const context = getContext();
        context.chatCompletionSettings.chat_memory_enabled = false;
        await context.selectCharacterById(context.characters.findIndex(character => character.name === 'Dev Character 001'));
        await context.openCharacterChat('Dev Character 001 Session 01');
        const { closeWorkspaceChildSlotHost } = await import('/react/login/workspace/main-chat-runtime.js');
        for (const id of ['left-nav-panel', 'right-nav-panel']) closeWorkspaceChildSlotHost(id, { force: true });
    });
    await page.getByRole('button', { name: /Chat options|聊天选项/ }).click();
    await page.getByRole('button', { name: '删除消息' }).click();
    const checkbox = page.locator('#chat .mes .del_checkbox').first();
    await expect(checkbox).toBeVisible();
    await expect(checkbox).toHaveAttribute('aria-label', /Select message|选择消息/);
    await checkbox.focus();
    await checkbox.press('Space');
    await expect(checkbox).toBeChecked();
    // Selecting the same boundary again retains the range, just as a mouse
    // click does. Select a later boundary to shrink it instead.
    await checkbox.press('Space');
    await expect(checkbox).toBeChecked();
    const last = page.locator('#chat .mes .del_checkbox').last();
    await expect(page.locator('#chat .mes .del_checkbox').count()).resolves.toBeGreaterThan(1);
    await last.focus();
    await last.press('Space');
    await expect(last).toBeChecked();
    await expect(checkbox).not.toBeChecked();
});

test('tool editor controller uses latest draft and is cleared on unmount', async ({ page }) => {
    await openWorkspacePanelFixture(page);
    await page.evaluate(async () => {
        window.editorController = {
            submit: () => null,
            registerSubmit(handler) {
                this.submit = handler;
                return () => { this.submit = () => null; };
            },
        };
        const { openWorkspacePopupPanel } = await import('/react/login/workspace/popup-panels.js');
        window.editorHost = document.createElement('div');
        document.body.append(window.editorHost);
        window.releaseToolBindingPanel = openWorkspacePopupPanel('toolBindingEditor', {
            existing: null, bindings: [], controller: window.editorController,
        }, window.editorHost);
    });
    await expect(page.locator('[data-react-workspace-popup-panel="toolBindingEditor"] #tb_name')).toBeVisible();
    await page.locator('#tb_name').fill('first_name');
    await expect.poll(() => page.evaluate(() => window.editorController.submit()?.name)).toBe('first_name');
    await page.locator('#tb_name').fill('latest_name');
    await expect.poll(() => page.evaluate(() => window.editorController.submit()?.name)).toBe('latest_name');
    await page.evaluate(async () => {
        window.releaseToolBindingPanel();
    });
    expect(await page.evaluate(() => window.editorController.submit())).toBeNull();
});

test('tool editor releases its controller when the connected host is removed', async ({ page }) => {
    await openWorkspacePanelFixture(page);
    await page.evaluate(async () => {
        window.editorController = {
            submit: () => null,
            registerSubmit(handler) {
                this.submit = handler;
                return () => { this.submit = () => null; };
            },
        };
        const { openWorkspacePopupPanel } = await import('/react/login/workspace/popup-panels.js');
        window.editorHost = document.createElement('div');
        document.body.append(window.editorHost);
        window.releaseToolBindingPanel = openWorkspacePopupPanel('toolBindingEditor', {
            existing: null, bindings: [], controller: window.editorController,
        }, window.editorHost);
    });
    const host = page.locator('[data-react-workspace-popup-panel="toolBindingEditor"]');
    await expect(host.locator('#tb_name')).toBeVisible();
    await page.locator('#tb_name').fill('owned_draft');
    await expect.poll(() => page.evaluate(() => window.editorController.submit()?.name)).toBe('owned_draft');
    await page.evaluate(() => window.editorHost.remove());
    await expect.poll(() => page.evaluate(() => ({
        draft: window.editorController.submit(),
        reactChild: Boolean(document.querySelector('[data-react-workspace-popup-panel="toolBindingEditor"] #tb_name')),
    }))).toEqual({ draft: null, reactChild: false });
});
