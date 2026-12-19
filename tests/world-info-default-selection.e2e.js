import { createIsolatedServerTest, expect } from './helpers/isolated-e2e-server.js';
const test = createIsolatedServerTest({ seedProfile: 'small' });
import { testSetup } from './frontend/frontent-test-utils.js';

async function openWorldInfo(page) {
    const wiRestoring = await page.evaluate(async () => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        return window.innerWidth > 1000
            && getContext()?.accountStorage?.getItem('WINavOpened') === 'true';
    });
    if (wiRestoring) {
        const restored = await page.locator('#WorldInfo.openDrawer')
            .waitFor({ state: 'visible', timeout: 10_000 }).then(() => true).catch(() => false);
        if (!restored) {
            await page.locator('[data-react-workspace-shell-chrome] nav button')
                .filter({ hasText: '世界书' }).click({ timeout: 10_000 });
        }
    } else {
        const panelButton = page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '世界书' });
        await expect(panelButton).toHaveCount(1, { timeout: 15_000 });
        await panelButton.click({ timeout: 10_000 });
    }
    await expect(page.locator('#WorldInfo.openDrawer')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-world-info-react-workflow="workbench"]')).toBeVisible({ timeout: 15_000 });
}

async function importBooks(page, prefix, entries) {
    await testSetup.awaitST({ page });
    await openWorldInfo(page);
    const names = [`${prefix}-A`, `${prefix}-B`];
    const chooser = page.waitForEvent('filechooser');
    await page.locator('[data-world-info-react-action="import"]').click();
    const imported = page.waitForResponse(response => response.url().endsWith('/api/worldinfo/import')
        && response.request().method() === 'POST');
    await (await chooser).setFiles(names.map(name => ({
        name: `${name}.json`,
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify({
            entries: Object.fromEntries(entries.map((entry, index) => [index, {
                uid: index,
                comment: `${name} entry ${index}`,
                content: `${name} content ${index}`,
                key: ['lore'], constant: false, disable: false, position: 0,
                order: 100 - index * 10,
                probability: 100, useProbability: true,
            }])),
        })),
    })));

    await expect(page.locator('.toast-success').filter({ hasText: /2.*(?:imported|个)/ }).last()).toBeVisible({ timeout: 15_000 });
    expect((await imported).ok()).toBe(true);
    await expect(page.locator('[data-world-info-react-control="world-select"]')).toHaveValue(names[1]);
    const notices = page.locator('#toast-container .toast-success');
    while (await notices.count()) {
        const notice = await notices.first().elementHandle();
        await notice.click();
        await notice.waitForElementState('hidden');
    }
    return names;
}

async function selectImportedWorld(page, name) {
    const worldSelect = page.locator('[data-world-info-react-control="world-select"]');
    await worldSelect.selectOption(name);
    await expect(worldSelect).toHaveValue(name);
}

test.describe('world info default entry selection regression', () => {
    test.beforeEach(async ({ page }) => {
        await page.route('**/api/settings/save', route => route.fulfill({ json: {} }));
    });

    test('desktop opens the first sorted entry without forcing mobile editor', async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 900 });
        const [book] = await importBooks(page, 'default-first-selection', [0, 1]);

        await selectImportedWorld(page, book);
        await expect(page.locator('[data-world-info-react-field="comment"]')).toHaveValue(`${book} entry 0`);
        await expect(page.locator('[data-world-info-react-entry="0"] button').first()).toHaveAttribute('aria-current', 'true');
        await expect(page.locator('[data-world-info-react-pane="list"]')).toBeVisible();
        await expect(page.locator('[data-world-info-react-pane="editor"]')).toBeVisible();
        await expect(page.locator('#WorldInfo .wpc-header, #wiEditorPanel:visible, [data-world-info-react-meta="entry-count"]')).toHaveCount(0);
        const add = page.locator('[data-world-info-react-action="new-entry"]');
        await expect(add.locator('..')).toContainText(/条目|Entries/);
        await expect(page.locator('[data-world-info-react-entry="0"]')).toContainText('#100');
        await expect(page.locator('[data-world-info-react-action="delete"]')).toHaveCount(0);
        await page.locator('[data-world-info-react-menu-trigger="book-actions"]').click();
        await expect(page.locator('[role="menu"] [data-world-info-react-action="delete"]')).toBeVisible();
    });

    test('mobile stays on list after automatic selection and back still works', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        const [book] = await importBooks(page, 'default-selection-mobile', [0, 1]);
        const root = page.locator('[data-world-info-react-workflow="workbench"]');

        await selectImportedWorld(page, book);
        await expect(root).toHaveAttribute('data-world-info-react-mobile-view', 'list');
        await expect(page.locator('[data-world-info-react-pane="list"]')).toBeVisible();

        await page.locator('[data-world-info-react-entry="1"]').click({ timeout: 6_000 });
        await expect(root).toHaveAttribute('data-world-info-react-mobile-view', 'editor');
        await page.locator('[data-world-info-react-action="back-to-list"]').click({ timeout: 6_000 });
        await expect(root).toHaveAttribute('data-world-info-react-mobile-view', 'list');
        await expect(page.locator('[data-world-info-react-entry="1"] button').first()).toBeFocused();
    });

    test('empty book creates its first entry from the editor pane', async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 900 });
        await testSetup.awaitST({ page });
        await openWorldInfo(page);
        const book = 'default-selection-empty-book';
        await page.locator('[data-world-info-react-action="new-world"]').click();
        await page.locator('dialog[data-local-dialog] [data-local-focus="name"]').fill(book);
        await page.locator('dialog[data-local-dialog] [data-local-focus="create"]').click();
        await expect(page.locator('[data-world-info-react-control="world-select"]')).toHaveValue(book);
        const save = page.waitForResponse(response => response.url().endsWith('/api/worldinfo/edit')
            && response.request().postDataJSON()?.name === book);
        const cta = page.locator('[data-world-info-react-pane="editor"] [data-world-info-react-action="new-entry-editor"]');
        await expect(cta).toBeVisible();
        await expect(page.locator('[data-world-info-react-action="new-entry-empty"]')).toHaveCount(0);
        await cta.click();
        expect((await save).ok()).toBe(true);
        await expect(page.locator('[data-world-info-react-editor="active"]')).toBeVisible();
        await expect(page.locator('[data-world-info-react-pane="editor"] [data-world-info-react-action="new-entry-editor"]')).toHaveCount(0);
    });

    test('desktop entry list overflows within the drawer and scrolls via mouse wheel', async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 900 });
        const entries = Array.from({ length: 30 }, (_, index) => index);
        const [book] = await importBooks(page, 'list-wheel-scroll', entries);

        await selectImportedWorld(page, book);
        const list = page.locator('[data-world-info-react-list-scroll]');
        await expect(list).toBeVisible();
        await expect(page.locator('[data-world-info-react-entry]')).toHaveCount(30);

        const metricsBefore = await list.evaluate(el => ({
            clientHeight: el.clientHeight,
            scrollHeight: el.scrollHeight,
            scrollTop: el.scrollTop,
        }));
        expect(metricsBefore.clientHeight).toBeGreaterThan(0);
        expect(metricsBefore.scrollHeight).toBeGreaterThan(metricsBefore.clientHeight);

        const box = await list.boundingBox();
        expect(box).not.toBeNull();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.wheel(0, 400);

        await expect.poll(async () => list.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
    });
});
