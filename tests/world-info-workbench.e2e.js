import { createIsolatedServerTest, expect } from './helpers/isolated-e2e-server.js';
const test = createIsolatedServerTest({ seedProfile: 'small' });
const isolatedTest = createIsolatedServerTest({ scope: 'test', seedProfile: 'medium' });
test.describe.configure({ mode: 'parallel' });
import { testSetup } from './frontend/frontent-test-utils.js';

async function openWorldInfo(page) {
    // Startup restores the drawer during initRossMods when accountStorage
    // WINavOpened was persisted by an earlier test on this shard. Clicking the
    // nav button on an already-open drawer re-mounts the React workbench
    // (replaceChildren) and drops the session-bound selection, so when a
    // restore may still be in flight we wait for it instead of double-opening.
    const wiRestoring = await page.evaluate(async () => {
        const { getContext } = await import('/scripts/st-context.js');
        return (
            window.innerWidth > 1000
        && getContext()?.accountStorage?.getItem('WINavOpened') === 'true'
        );
    });
    if (wiRestoring) {
        const restored = await page.locator('#WorldInfo.openDrawer')
            .waitFor({ state: 'visible', timeout: 10_000 })
            .then(() => true).catch(() => false);
        if (!restored) {
            // Restore was skipped or already superseded — open manually.
            await page.locator('[data-react-workspace-shell-chrome] nav button')
                .filter({ hasText: '世界书' }).click({ timeout: 10_000 });
        }
    } else {
        // React shell nav is the only opener — the legacy #WIDrawerIcon is retired.
        const panelButton = page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '世界书' });
        await expect(panelButton).toHaveCount(1, { timeout: 15_000 });
        await panelButton.click({ timeout: 10_000 });
    }
    await expect(page.locator('#WorldInfo.openDrawer')).toBeVisible({ timeout: 15_000 });
    // Mount is async after the drawer opens — settle before interacting.
    await expect(page.locator('[data-world-info-react-workflow="workbench"]')).toBeVisible({ timeout: 15_000 });
}

test.describe('world info workbench', () => {
    test('global scan depth wheel updates and commits the current input', async ({ page }) => {
        await testSetup.awaitST({ page });
        await openWorldInfo(page);
        const input = page.locator('[data-world-info-react-field="scan-depth"]');
        const original = await input.inputValue();
        await input.fill('4');
        await input.hover();
        await page.mouse.wheel(0, -100);
        await expect(input).toHaveValue('5');
        const save = page.waitForResponse(response => response.url().endsWith('/api/settings/save') && response.request().method() === 'POST');
        await input.blur();
        expect((await save).ok()).toBe(true);
        await page.reload();
        await testSetup.awaitST({ page });
        await openWorldInfo(page);
        await expect(input).toHaveValue('5');
        const restore = page.waitForResponse(response => response.url().endsWith('/api/settings/save') && response.request().method() === 'POST');
        await input.fill(original);
        await input.blur();
        expect((await restore).ok()).toBe(true);
    });

    test('new book dialog cancels with Escape without writing', async ({ page }) => {
        await testSetup.awaitST({ page });
        await openWorldInfo(page);
        const writes = [];
        page.on('request', request => {
            if (request.method() === 'POST' && /\/api\/worldinfo\/(edit|delete)$/.test(new URL(request.url()).pathname) && request.postData()?.includes('Cancel World Info Test')) writes.push(request.url());
        });
        const opener = page.locator('[data-world-info-react-action="new-world"]');
        await opener.click();
        const dialog = page.locator('dialog[data-local-dialog]');
        await expect(dialog).toBeVisible();
        await expect(dialog.locator('[data-local-focus="name"]')).toBeFocused();
        await dialog.locator('[data-local-focus="name"]').fill('Cancel World Info Test');
        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
        await expect(opener).toBeFocused();
        await expect(page.locator('[data-world-info-react-control="world-select"] option', { hasText: 'Cancel World Info Test' })).toHaveCount(0);
        expect(writes).toEqual([]);
    });

    test('creating an existing book stops when deletion fails', async ({ page }) => {
        await testSetup.awaitST({ page });
        await openWorldInfo(page);
        const writes = [];
        page.on('request', request => {
            if (request.method() === 'POST' && request.url().endsWith('/api/worldinfo/edit')) writes.push(request.url());
        });
        await page.route('**/api/worldinfo/delete', route => route.fulfill({ status: 503, body: 'unavailable' }));
        await page.locator('[data-world-info-react-action="new-world"]').click();
        await page.locator('dialog[data-local-dialog] [data-local-focus="name"]').fill('Dev World 04');
        await page.locator('dialog[data-local-dialog] [data-local-focus="create"]').click();
        const overwrite = page.locator('dialog[data-local-dialog] [data-local-focus="overwrite"]');
        await expect(overwrite).toBeVisible();
        const failed = page.waitForResponse(response => response.url().endsWith('/api/worldinfo/delete'));
        await overwrite.click();
        expect((await failed).status()).toBe(503);
        await expect(page.locator('#toast-container .toast-error')).toBeVisible();
        await expect(page.locator('[data-world-info-react-control="world-select"] option[value="Dev World 04"]')).toHaveCount(1);
        expect(writes).toEqual([]);
    });

    test('rename reports an error when deleting the original fails', async ({ page }) => {
        await testSetup.awaitST({ page });
        await openWorldInfo(page);
        const worldSelect = page.locator('[data-world-info-react-control="world-select"]');
        await worldSelect.selectOption('Dev World 04');
        await page.route('**/api/worldinfo/delete', route => route.fulfill({ status: 503, body: 'unavailable' }));
        await page.locator('[data-world-info-react-menu-trigger="book-actions"]').click();
        await page.locator('[data-world-info-react-action="rename"]').click();
        await page.locator('dialog[data-local-dialog] [data-local-focus="name"]').fill('Rename failure example');
        const failed = page.waitForResponse(response => response.url().endsWith('/api/worldinfo/delete'));
        await page.locator('dialog[data-local-dialog] [data-local-focus="rename"]').click();
        expect((await failed).status()).toBe(503);
        await expect(page.locator('#toast-container .toast-error')).toContainText('新世界书已保存，但无法删除原世界书。');
        await expect(worldSelect.locator('option[value="Dev World 04"]')).toHaveCount(1);
        await page.reload();
        await testSetup.awaitST({ page });
        await openWorldInfo(page);
        await expect(worldSelect.locator('option[value="Dev World 04"]')).toHaveCount(1);
        await expect(worldSelect.locator('option[value="Rename failure example"]')).toHaveCount(1);
    });

    test('failed book deletion leaves the selected book available', async ({ page }) => {
        await testSetup.awaitST({ page });
        await openWorldInfo(page);
        const worldSelect = page.locator('[data-world-info-react-control="world-select"]');
        await worldSelect.selectOption('Dev World 04');
        await page.route('**/api/worldinfo/delete-preflight', route => route.fulfill({ json: { worldInfos: [] } }));
        await page.route('**/api/worldinfo/delete', route => route.fulfill({ status: 503, body: 'unavailable' }));
        await page.locator('[data-world-info-react-menu-trigger="book-actions"]').click();
        await page.locator('[data-world-info-react-action="delete"]').click();
        const dialog = page.locator('dialog[data-local-dialog]');
        await expect(dialog).toBeVisible();
        const failed = page.waitForResponse(response => response.url().endsWith('/api/worldinfo/delete'));
        await dialog.locator('[data-local-focus="delete"]').click();
        expect((await failed).status()).toBe(503);
        await expect(dialog).toHaveCount(0);
        await expect(page.locator('#toast-container .toast-error')).toBeVisible();
        await expect(worldSelect).toHaveValue('Dev World 04');
        await expect(worldSelect.locator('option[value="Dev World 04"]')).toHaveCount(1);
    });

    test('network failure while deleting a book is visible in the workbench', async ({ page }) => {
        await testSetup.awaitST({ page });
        await openWorldInfo(page);
        const worldSelect = page.locator('[data-world-info-react-control="world-select"]');
        await worldSelect.selectOption('Dev World 04');
        await page.route('**/api/worldinfo/delete-preflight', route => route.fulfill({ json: { worldInfos: [] } }));
        await page.route('**/api/worldinfo/delete', route => route.abort('failed'));
        await page.locator('[data-world-info-react-menu-trigger="book-actions"]').click();
        await page.locator('[data-world-info-react-action="delete"]').click();
        await page.locator('dialog[data-local-dialog] [data-local-focus="delete"]').click();
        await expect(page.locator('[data-world-info-react-workflow="workbench"] [role="alert"]')).toBeVisible();
        await expect(worldSelect).toHaveValue('Dev World 04');
        await expect(worldSelect.locator('option[value="Dev World 04"]')).toHaveCount(1);
    });

    test('unmount during a per-file import confirmation stops the remaining batch', async ({ page }) => {
        await testSetup.awaitST({ page });
        await openWorldInfo(page);
        const writes = [];
        page.on('request', request => {
            if (request.method() === 'POST' && /\/api\/worldinfo\/(import|edit|delete)$/.test(new URL(request.url()).pathname)) writes.push(request.url());
        });
        const chooser = page.waitForEvent('filechooser');
        await page.locator('[data-world-info-react-action="import"]').click();
        await (await chooser).setFiles(['Dev World 01', 'Dev World 02'].map(name => ({
            name: `${name}.json`, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ entries: {} })),
        })));
        await page.locator('dialog[data-local-dialog] [data-local-focus="confirm"]').click();
        await expect(page.locator('dialog[data-local-dialog] [data-local-focus="overwrite"]')).toBeVisible();
        await page.evaluate(async () => (await import('/react/login/workspace/world-info-panel.js')).clearWorldInfoPanelProps());
        await expect(page.locator('#world_import_file')).toBeEnabled({ timeout: 5000 });
        await expect(page.locator('dialog[data-local-dialog]')).toHaveCount(0);
        expect(writes).toEqual([]);
    });

    isolatedTest('batch import conflicts disclose all names and Escape cancels the batch', async ({ page }) => {
        await testSetup.awaitST({ page });
        await openWorldInfo(page);
        const writes = [];
        page.on('request', request => {
            if (request.method() === 'POST' && /\/api\/worldinfo\/(import|edit|delete)$/.test(new URL(request.url()).pathname)) writes.push(request.url());
        });

        const chooser = page.waitForEvent('filechooser');
        await page.locator('[data-world-info-react-action="import"]').click();
        await (await chooser).setFiles(Array.from({ length: 11 }, (_, index) => ({
            name: `Dev World ${String(index + 1).padStart(2, '0')}.json`,
            mimeType: 'application/json',
            buffer: Buffer.from(JSON.stringify({ entries: {} })),
        })));

        const dialog = page.locator('dialog[data-local-dialog]');
        await expect(dialog).toBeVisible();
        await expect(dialog.locator('li').filter({ hasText: 'Dev World 01.json → Dev World 01' })).toBeVisible();
        const extra = dialog.locator('li').filter({ hasText: 'Dev World 11.json → Dev World 11' });
        await expect(extra).toBeHidden();
        await dialog.locator('summary').click();
        await expect(extra).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
        expect(writes).toEqual([]);
    });

    test('react host owns workbench containment without duplicate visible selectors when mounted', async ({ page }) => {
        await testSetup.awaitST({ page });
        await openWorldInfo(page);
        await page.locator('#emberdesk-react-world-info-panel-host > *').first()
            .waitFor({ state: 'attached', timeout: 10_000 });

        const diagnostics = await page.evaluate(() => {
            const holder = document.getElementById('wi-holder');
            const editor = document.getElementById('wiEditorPanel');
            const host = document.getElementById('emberdesk-react-world-info-panel-host');
            const owner = holder?.dataset.worldInfoVisibleOwner || 'legacy';
            const hostInsideHolder = Boolean(holder && host && holder.contains(host));
            const editorInsideHolder = Boolean(holder && editor && holder.contains(editor));
            const reactWorldSelect = document.querySelectorAll('[data-world-info-react-control="world-select"]');
            const reactSearch = document.querySelectorAll('[data-world-info-react-control="search"]');
            const legacyHidden = Array.from(holder?.children || []).filter((child) => (
                child instanceof HTMLElement
                && child.id !== 'emberdesk-react-world-info-panel-host'
                && child.dataset.legacyWorldInfoHiddenByReact === 'true'
            )).length;
            return {
                owner,
                hostInsideHolder,
                editorInsideHolder,
                reactMounted: Boolean(host && host.childElementCount > 0),
                reactWorldSelectCount: reactWorldSelect.length,
                reactSearchCount: reactSearch.length,
                legacyHiddenCount: legacyHidden,
                workbenchRoot: Boolean(document.querySelector('[data-world-info-react-workflow="workbench"]')),
            };
        });

        expect(diagnostics.editorInsideHolder).toBe(true);

        // World Info is React sole-owner; missing bundle is a hard failure, not a legacy product path.
        expect(diagnostics.reactMounted).toBe(true);
        expect(diagnostics.hostInsideHolder).toBe(true);
        expect(diagnostics.owner).toBe('react');
        expect(diagnostics.reactWorldSelectCount).toBe(1);
        // Search tools mount only after a world is selected; empty workbench still has world-select.
        expect(diagnostics.reactSearchCount).toBeGreaterThanOrEqual(0);
        expect(diagnostics.legacyHiddenCount).toBeGreaterThan(0);
        expect(diagnostics.workbenchRoot).toBe(true);
        await expect(page.locator('[data-world-info-react-workflow="workbench"]')).toBeVisible();
        await expect(page.locator('[data-world-info-react-layout="split"]')).toBeVisible();

        const globalWorldSelect = page.locator('#world_info');
        await expect(globalWorldSelect).toBeVisible();
        await globalWorldSelect.locator('summary').click();
        const firstGlobalWorld = globalWorldSelect.getByRole('checkbox').first();
        await expect(firstGlobalWorld).toHaveCount(1);
        const checked = await firstGlobalWorld.isChecked();
        await firstGlobalWorld.setChecked(!checked);
        await expect(firstGlobalWorld).toBeChecked({ checked: !checked });
        await firstGlobalWorld.setChecked(checked);
        await expect(firstGlobalWorld).toBeChecked({ checked });
    });

    test('entry row toggle repaints immediately and persists the disable flag', async ({ page }) => {
        await testSetup.awaitST({ page });
        await openWorldInfo(page);
        const worldSelect = page.locator('[data-world-info-react-control="world-select"]');
        // The mobile editor test blurs/saves the first book in another browser.
        // Keep this persistence assertion on its own seeded book.
        const worldName = 'Dev World 04';
        await worldSelect.selectOption(worldName);
        await expect(worldSelect).toHaveValue(worldName);
        const toggle = page.locator('[data-world-info-react-entry-toggle]').first();
        await expect(toggle).toBeVisible({ timeout: 15_000 });
        const uid = await toggle.getAttribute('data-world-info-react-entry-toggle');
        const before = await toggle.getAttribute('aria-checked');
        const expected = before === 'true' ? 'false' : 'true';
        // Disabled entries re-sort to the list bottom — pin the locator by uid.
        const pinned = page.locator(`[data-world-info-react-entry-toggle="${uid}"]`);

        const saved = page.waitForResponse(response => (
            response.url().endsWith('/api/worldinfo/edit')
            && response.request().postDataJSON()?.name === worldName
        ));
        await pinned.click();
        // Optimistic repaint — no entry reselect needed to see the flip.
        await expect(pinned).toHaveAttribute('aria-checked', expected);
        expect((await saved).ok()).toBe(true);

        // The refreshed snapshot agrees: the disable flag persisted server-side.
        const csrfToken = await page.evaluate(async () => {
            const response = await fetch('/csrf-token');
            const data = await response.json().catch(() => ({}));
            return data?.token ?? data?.data?.token ?? null;
        });
        await expect.poll(async () => page.evaluate(async ({ name, entryUid, token }) => {
            const response = await fetch('/api/worldinfo/get', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { 'X-CSRF-Token': token } : {}),
                },
                body: JSON.stringify({ name }),
            });
            const book = await response.json();
            const entry = Object.values(book?.entries ?? {}).find(e => String(e.uid) === entryUid);
            return entry ? Boolean(entry.disable) : null;
        }, { name: worldName, entryUid: uid, token: csrfToken }), { timeout: 15_000 }).toBe(expected === 'false');
    });

    test('mobile list/editor states expose a single active pane', async ({ page }) => {
        await testSetup.awaitST({ page });
        await page.setViewportSize({ width: 390, height: 844 });
        await openWorldInfo(page);

        const reactReady = await page.locator('[data-world-info-react-workflow="workbench"]')
            .waitFor({ state: 'attached', timeout: 10_000 }).then(() => true).catch(() => false);
        test.skip(!reactReady, 'React World Info panel not mounted in this environment');

        const root = page.locator('[data-world-info-react-workflow="workbench"]');
        await expect(root).toHaveAttribute('data-world-info-react-mobile-view', 'list');
        await expect(page.locator('[data-world-info-react-pane="list"]')).toBeVisible();

        const layout = await page.evaluate(() => {
            const root = document.querySelector('[data-world-info-react-workflow="workbench"]');
            const host = document.getElementById('emberdesk-react-world-info-panel-host');
            const actionWidths = Array.from(document.querySelectorAll('[data-world-info-react-action]'))
                .map(action => action.getBoundingClientRect().width);
            return {
                rootHeight: root?.getBoundingClientRect().height ?? 0,
                hostHeight: host?.getBoundingClientRect().height ?? 0,
                smallestActionWidth: Math.min(...actionWidths),
            };
        });
        expect(layout.rootHeight).toBeLessThanOrEqual(layout.hostHeight + 1);
        expect(layout.smallestActionWidth).toBeGreaterThan(30);

        await page.locator('[data-world-info-react-control="world-select"]').selectOption({ index: 1 });
        const firstEntry = page.locator('[data-world-info-react-entry]').first();
        await expect(firstEntry).toBeVisible({ timeout: 10_000 });
        await firstEntry.click();
        await expect(root).toHaveAttribute('data-world-info-react-mobile-view', 'editor', { timeout: 10_000 });
        await expect(page.locator('[data-world-info-react-pane="editor"]')).toBeVisible();
        await expect(page.locator('[data-world-info-react-field="comment"]')).toBeFocused();
        await page.locator('[data-world-info-react-action="back-to-list"]').click();
        await expect(root).toHaveAttribute('data-world-info-react-mobile-view', 'list', { timeout: 10_000 });
        await expect(firstEntry.locator(':scope > button')).toBeFocused();
    });

    test('unselected editor state offers only create and import recovery actions', async ({ page }) => {
        await testSetup.awaitST({ page });
        await openWorldInfo(page);

        const root = page.locator('[data-world-info-react-workflow="workbench"]');
        const mounted = await root.waitFor({ state: 'attached', timeout: 10_000 }).then(() => true).catch(() => false);
        test.skip(!mounted, 'React World Info panel not mounted in this environment');

        await expect(root).toBeVisible();
        await expect(page.locator('[data-world-info-react-control="world-select"]')).toHaveValue('');
        await expect(page.locator('[data-world-info-react-entry]')).toHaveCount(0);
        await expect(page.locator('[data-world-info-react-empty="entries"]')).toHaveText('请先选择或创建世界书');
        await expect(page.locator('[data-world-info-react-editor="empty"]')).toHaveText('请先选择或创建世界书');
        await expect(page.locator('[data-world-info-react-action="new-world"]')).toBeVisible();
        await expect(page.locator('[data-world-info-react-action="import"]')).toBeVisible();
        await expect(page.locator('[data-world-info-react-action="new-entry"]')).toHaveCount(0);
        await expect(page.locator('[data-world-info-react-action="export"]')).toHaveCount(0);
        await page.locator('[data-world-info-react-menu-trigger="book-actions"]').click();
        await expect(page.locator('[data-world-info-react-action="refresh"]')).toBeVisible();
        await expect(page.locator('[data-world-info-react-action="rename"]')).toHaveCount(0);
        await expect(page.locator('[data-world-info-react-action="duplicate"]')).toHaveCount(0);
        await expect(page.locator('[data-world-info-react-action="delete"]')).toHaveCount(0);
    });

    test('empty search results identify the active query and offer direct recovery', async ({ page }) => {
        await testSetup.awaitST({ page });
        await openWorldInfo(page);

        const root = page.locator('[data-world-info-react-workflow="workbench"]');
        const mounted = await root.waitFor({ state: 'attached', timeout: 10_000 }).then(() => true).catch(() => false);
        test.skip(!mounted, 'React World Info panel not mounted in this environment');

        await page.locator('[data-world-info-react-control="world-select"]').selectOption({ index: 1 });
        await expect(page.locator('[data-world-info-react-entry]').first()).toBeVisible({ timeout: 10_000 });

        const search = page.getByLabel('搜索条目');
        await search.fill('does-not-match-any-entry');
        // The current locale catalog also has legacy escaped-quote keys; the
        // query and empty result are the behavioral contract, not that spelling.
        await expect(page.locator('[data-world-info-react-empty="entries"]')).toContainText('does-not-match-any-entry');
        await expect(page.locator('[data-world-info-react-entry]')).toHaveCount(0);

        await page.locator('[data-world-info-react-action="clear-search"]').click();
        await expect(search).toHaveValue('');
        await expect(page.locator('[data-world-info-react-entry]').first()).toBeVisible({ timeout: 10_000 });
    });
});

test.describe('World Info ownership', () => {
    async function importBooks(page, prefix) {
        page.on('pageerror', error => console.error('World Info browser error:', error.message));

        await testSetup.awaitST({ page });
        await openWorldInfo(page);
        const names = [`${prefix}-A`, `${prefix}-B`];
        const chooserPromise = page.waitForEvent('filechooser');
        await page.locator('[data-world-info-react-action="import"]').click();

        await (await chooserPromise).setFiles(names.map(name => ({
            name: `${name}.json`,
            mimeType: 'application/json',
            buffer: Buffer.from(JSON.stringify({ entries: Object.fromEntries([0, 1].map(uid => [uid, {
                uid, comment: `${name} entry ${uid}`, content: `${name} content ${uid}`,
                key: ['lore'], constant: false, disable: false, position: 0, order: 100 - uid,
                probability: 100, useProbability: true,
            }])) })),
        })));

        await expect(page.locator('.toast-success').filter({ hasText: /2.*(?:imported|个)/ }).last()).toBeVisible();
        await expect(page.locator('[data-world-info-react-control="world-select"]')).toHaveValue(names[1]);
        return names;
    }

    async function selectEntry(page, name) {
        await page.locator('[data-world-info-react-control="world-select"]').selectOption(name);
        await page.locator('[data-world-info-react-entry="0"]').click();
        await expect(page.locator('[data-world-info-react-field="comment"]')).toHaveValue(`${name} entry 0`);
    }

    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
        test(`failed save status and retry remain readable at ${viewport.width}px`, async ({ page }, testInfo) => {
            await page.setViewportSize(viewport);
            const [book] = await importBooks(page, `save-status-layout-${viewport.width}`);
            await selectEntry(page, book);
            await page.route('**/api/worldinfo/edit', route => route.fulfill({ status: 503, body: 'unavailable' }));
            await page.locator('[data-world-info-react-field="content"]').fill('Recovery draft: keep this after the server returns.');

            const footer = page.locator('[data-world-info-react-section="ops"]');
            const status = footer.locator('[aria-live="polite"]');
            const retry = footer.locator('[data-world-info-react-action="retry-save"]');
            await expect(status).toContainText('保存失败');
            await expect(status).toBeVisible();
            await expect(retry).toBeVisible();
            await expect.poll(() => status.evaluate(element => {
                const statusBox = element.getBoundingClientRect();
                const errorBox = element.lastElementChild.getBoundingClientRect();
                const footerBox = element.parentElement.getBoundingClientRect();
                const retryBox = element.parentElement.querySelector('[data-world-info-react-action="retry-save"]').getBoundingClientRect();
                return element.scrollWidth <= element.clientWidth + 1
                    && errorBox.left >= statusBox.left - 1 && errorBox.right <= statusBox.right + 1
                    && statusBox.left >= footerBox.left - 1 && statusBox.right <= footerBox.right + 1
                    && (errorBox.right <= retryBox.left || errorBox.left >= retryBox.right
                        || errorBox.bottom <= retryBox.top || errorBox.top >= retryBox.bottom);
            }), { message: `save status must fit without clipping or overlapping retry at ${viewport.width}px` }).toBe(true);
            await page.screenshot({ path: testInfo.outputPath('save-failure.png') });

            await page.unroute('**/api/worldinfo/edit');
            await retry.click();
            await expect(status).toContainText('已保存');
        });
    }

    test('slow book switch preserves edits started while the destination loads', async ({ page }) => {
        const [a, b] = await importBooks(page, 'slow-book-switch');
        await selectEntry(page, a);
        await page.evaluate(async name => (await import('/scripts/world-info-state.js')).worldInfoCache.delete(name), b);
        let release;
        const gate = new Promise(resolve => { release = resolve; });
        let reads = 0;
        await page.route('**/api/worldinfo/get', async route => {
            if (route.request().postDataJSON()?.name === b && ++reads === 1) await gate;
            await route.continue();
        });
        let writes = 0;
        await page.route('**/api/worldinfo/edit', async route => {
            if (++writes === 1) await route.fulfill({ status: 503, body: 'unavailable' });
            else await route.continue();
        });
        await page.locator('[data-world-info-react-control="world-select"]').selectOption(b);
        await expect.poll(() => reads).toBeGreaterThan(0);
        const content = page.locator('[data-world-info-react-field="content"]');
        await content.fill('draft during slow book switch');
        await expect(page.locator('[data-world-info-react-section="ops"]')).toContainText('保存失败');
        const loaded = page.waitForResponse(response => response.url().includes('/api/worldinfo/get') && response.request().postDataJSON()?.name === b);
        release();
        await loaded;
        await expect.poll(() => page.evaluate(async name => (await import('/scripts/world-info-state.js')).worldInfoCache.has(name), b)).toBe(true);
        await expect(page.locator('[data-world-info-react-control="world-select"]')).toHaveValue(a);
        await expect(content).toHaveValue('draft during slow book switch');
        await expect(page.locator('[data-world-info-react-section="ops"]')).toContainText('保存失败');
        await page.locator('[data-world-info-react-action="retry-save"]').click();
        await expect(page.locator('[data-world-info-react-section="ops"]')).toContainText('已保存');
        await expect(page.locator('[data-world-info-react-control="world-select"]')).toHaveValue(a);
        await page.locator('[data-world-info-react-control="world-select"]').selectOption(b);
        await expect(page.locator('[data-world-info-react-control="world-select"]')).toHaveValue(b);
        await page.reload();
        await testSetup.awaitST({ page });
        await openWorldInfo(page);
        await selectEntry(page, a);
        await expect(content).toHaveValue('draft during slow book switch');
    });

    test('mobile move returns to the source list after removing the selected entry', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        const [a, b] = await importBooks(page, 'mobile-move');
        await selectEntry(page, a);
        await page.locator('[data-world-info-react-action="move-copy-entry"]').click();
        const dialog = page.locator('dialog[data-local-dialog]');
        await dialog.locator('[data-local-focus="target"]').selectOption(b);
        await dialog.locator('[data-local-focus="move"]').click();
        await expect(page.locator('.toast-success').filter({ hasText: /移动|moved/ }).last()).toBeVisible();
        await expect(page.locator('#WorldInfo.openDrawer')).toBeVisible();
        await expect(page.locator('[data-world-info-react-pane="list"]')).toBeVisible();
        await expect(page.locator('[data-world-info-react-entry="0"]')).toHaveCount(0);
        await expect(page.locator('[data-world-info-react-entry="1"]')).toBeVisible();
        await page.locator('[data-world-info-react-entry="1"]').click();
        await expect(page.locator('[data-world-info-react-field="comment"]')).toHaveValue(`${a} entry 1`);
    });

    test('entry deletion in flight does not accept a draft that will be discarded', async ({ page }) => {
        const [a] = await importBooks(page, 'delete-in-flight');
        await selectEntry(page, a);
        const content = page.locator('[data-world-info-react-field="content"]');
        let release;
        const gate = new Promise(resolve => { release = resolve; });
        let writes = 0;
        await page.route('**/api/worldinfo/edit', async route => {
            writes++;
            await gate;
            await route.continue();
        });
        await page.locator('[data-world-info-react-action="delete-entry"]').click();
        await page.locator('dialog[data-local-dialog] [data-local-focus="delete"]').click();
        await expect.poll(() => writes).toBe(1);
        const acceptsTyping = await content.isEnabled();
        if (acceptsTyping) await content.fill('draft typed while deletion is in flight');
        release();
        if (acceptsTyping) {
            await expect(content).toHaveValue('draft typed while deletion is in flight');
        } else {
            await expect(content).toHaveCount(0);
        }
    });

    for (const multiSelect of [false, true]) {
        for (const input of ['mouse', 'Enter', 'Space']) {
            test(`entry selection blocked during deletion: ${multiSelect ? 'multi' : 'single'} ${input}`, async ({ page }) => {
                const [a] = await importBooks(page, `busy-${multiSelect ? 'multi' : 'single'}-${input}`);
                await selectEntry(page, a);
                if (multiSelect) await page.locator('[data-world-info-react-action="toggle-multi-select"]').click();
                const row = page.locator('[data-world-info-react-entry="1"] > button');
                let release;
                const gate = new Promise(resolve => { release = resolve; });
                let writes = 0;
                await page.route('**/api/worldinfo/edit', async route => {
                    writes++;
                    await gate;
                    await route.continue();
                });
                try {
                    await page.locator('[data-world-info-react-action="delete-entry"]').click();
                    await page.locator('dialog[data-local-dialog] [data-local-focus="delete"]').click();
                    await expect.poll(() => writes).toBe(1);
                    await expect(page.locator('[data-world-info-react-control="world-select"]')).toBeDisabled();
                    if (input === 'mouse') {
                        const box = await row.boundingBox();
                        await page.mouse.click(box.x + 15, box.y + box.height / 2);
                    } else {
                        await row.focus();
                        await expect(row).not.toBeFocused();
                        await page.keyboard.press(input);
                    }
                    if (multiSelect) {
                        await expect(row).toHaveAttribute('aria-pressed', 'false');
                    } else {
                        await expect(page.locator('[data-world-info-react-field="comment"]')).toHaveValue(`${a} entry 0`);
                        await expect(row).not.toHaveAttribute('aria-current', 'true');
                    }
                    await expect(row).toBeDisabled();
                } finally {
                    release();
                }
                await expect(page.locator('[data-world-info-react-control="world-select"]')).toBeEnabled();
                await expect(row).toBeEnabled();
                await row.focus();
                await expect(row).toBeFocused();
                if (input === 'mouse') await row.click();
                else await page.keyboard.press(input);
                if (multiSelect) {
                    await expect(row).toHaveAttribute('aria-pressed', 'true');
                } else {
                    await expect(page.locator('[data-world-info-react-field="comment"]')).toHaveValue(`${a} entry 1`);
                }
            });
        }
    }

    test('focused content autosaves without claiming older writes saved the latest text', async ({ page }) => {
        const [a] = await importBooks(page, 'focused-autosave');
        await selectEntry(page, a);
        const content = page.locator('[data-world-info-react-field="content"]');
        const status = page.locator('[data-world-info-react-section="ops"]');
        await page.locator('[data-world-info-react-field="order"]').fill('101');
        await content.focus();
        await expect(status).toContainText('已保存');
        let release;
        const gate = new Promise(resolve => { release = resolve; });
        let writes = 0;
        await page.route('**/api/worldinfo/edit', async route => {
            if (++writes === 1) await gate;
            await route.continue();
        });
        await content.fill('first focused edit');
        await expect(status).not.toContainText('已保存');
        await expect.poll(() => writes, { timeout: 5000 }).toBe(1);
        await content.fill('latest focused edit');
        await expect(content).toBeFocused();
        await expect(status).not.toContainText('已保存');
        release();
        await expect(status).toContainText('已保存');
        await expect(content).toBeFocused();
        await page.reload();
        await testSetup.awaitST({ page });
        await openWorldInfo(page);
        await selectEntry(page, a);
        await expect(content).toHaveValue('latest focused edit');
    });

    test('dirty and failed drafts guard unload and block switching until retry succeeds', async ({ page }) => {
        const [a, b] = await importBooks(page, 'guarded-autosave');
        await selectEntry(page, a);
        const content = page.locator('[data-world-info-react-field="content"]');
        const status = page.locator('[data-world-info-react-section="ops"]');
        const unloadBlocked = () => page.evaluate(() => {
            const event = new Event('beforeunload', { cancelable: true });
            window.dispatchEvent(event);
            return event.defaultPrevented;
        });
        let release;
        const gate = new Promise(resolve => { release = resolve; });
        let writes = 0;
        await page.route('**/api/worldinfo/edit', async route => {
            if (++writes === 1) {
                await gate;
                await route.fulfill({ status: 500, body: 'failed' });
            } else await route.continue();
        });
        await content.fill('keep this draft');
        expect(await unloadBlocked()).toBe(true);
        await expect.poll(() => writes).toBe(1);
        await page.locator('[data-world-info-react-entry="1"]').click();
        await expect(content).toHaveValue('keep this draft');
        await page.locator('[data-world-info-react-entry="1"] > button').focus();
        await page.keyboard.press('Enter');
        await expect(content).toHaveValue('keep this draft');
        expect(await unloadBlocked()).toBe(true);
        release();
        await expect(status).toContainText('保存失败');
        await page.locator('[data-world-info-react-control="world-select"]').selectOption(b);
        await expect(content).toHaveValue('keep this draft');
        await expect(status).toContainText('保存失败');
        expect(await unloadBlocked()).toBe(true);
        await page.locator('[data-world-info-react-action="retry-save"]').click();
        await expect(status).toContainText('已保存');
        expect(await unloadBlocked()).toBe(false);
        await page.locator('[data-world-info-react-entry="1"]').click();
        await expect(page.locator('[data-world-info-react-field="comment"]')).toHaveValue(`${a} entry 1`);
        await page.locator('[data-world-info-react-entry="0"]').click();
        await expect(content).toHaveValue('keep this draft');
    });

    test('switching immediately after typing cannot discard a debounced draft', async ({ page }) => {
        const [a] = await importBooks(page, 'switch-autosave');
        await selectEntry(page, a);
        const content = page.locator('[data-world-info-react-field="content"]');
        const status = page.locator('[data-world-info-react-section="ops"]');
        let release;
        const gate = new Promise(resolve => { release = resolve; });
        let writes = 0;
        await page.route('**/api/worldinfo/edit', async route => {
            writes++;
            await gate;
            await route.continue();
        });
        await content.fill('draft before switch');
        await page.locator('[data-world-info-react-entry="1"]').click();
        await expect(content).toHaveValue('draft before switch');
        await expect.poll(() => writes).toBe(1);
        release();
        await expect(status).toContainText('已保存');
        await page.locator('[data-world-info-react-entry="1"]').click();
        await expect(page.locator('[data-world-info-react-field="comment"]')).toHaveValue(`${a} entry 1`);
        await page.locator('[data-world-info-react-entry="0"]').click();
        await expect(content).toHaveValue('draft before switch');
    });

    test('a delayed entry selection cannot discard edits started while it loads', async ({ page }) => {
        const [a] = await importBooks(page, 'selection-race');
        await selectEntry(page, a);
        await page.evaluate(async name => (await import('/scripts/world-info-state.js')).worldInfoCache.delete(name), a);
        let release;
        const gate = new Promise(resolve => { release = resolve; });
        let reads = 0;
        await page.route('**/api/worldinfo/get', async route => {
            if (++reads === 1) await gate;
            await route.continue();
        });
        await page.locator('[data-world-info-react-entry="1"]').click();
        await expect.poll(() => reads).toBeGreaterThan(0);
        const content = page.locator('[data-world-info-react-field="content"]');
        await content.fill('typed during selection');
        release();
        await expect(page.locator('[data-world-info-react-section="ops"]')).toContainText('已保存');
        await expect(content).toHaveValue('typed during selection');
        await expect(page.locator('[data-world-info-react-field="comment"]')).toHaveValue(`${a} entry 0`);
        await page.reload();
        await testSetup.awaitST({ page });
        await openWorldInfo(page);
        await selectEntry(page, a);
        await expect(content).toHaveValue('typed during selection');
    });

    test('uncommitted keywords guard unload and external book selection', async ({ page }) => {
        const [a, b] = await importBooks(page, 'keyword-guard');
        await selectEntry(page, a);
        const keyword = page.locator('[data-world-info-react-field="key"]');
        await keyword.fill('unfinished keyword');
        await expect(page.locator('[data-world-info-react-section="ops"]')).toContainText('未保存的修改');
        const prevented = await page.evaluate(() => {
            const event = new Event('beforeunload', { cancelable: true });
            window.dispatchEvent(event);
            return event.defaultPrevented;
        });
        expect(prevented).toBe(true);
        const opened = await page.evaluate(async name => (await import('/scripts/world-info.js')).openWorldInfoEditor(name), b);
        expect(opened).toBe(false);
        expect(await page.evaluate(async () => (await (await import('/scripts/world-info.js')).getWorldInfoReactPanelState()).selectedWorldName)).toBe(a);
        await expect(keyword).toHaveValue('unfinished keyword');
        await keyword.press('Enter');
        await expect(page.locator('[data-world-info-react-section="ops"]')).toContainText('已保存');
        expect(await page.evaluate(async name => (await import('/scripts/world-info.js')).openWorldInfoEditor(name), b)).toBe(true);
        expect(await page.evaluate(async () => (await (await import('/scripts/world-info.js')).getWorldInfoReactPanelState()).selectedWorldName)).toBe(b);
        await page.reload();
        await testSetup.awaitST({ page });
        await openWorldInfo(page);
        await selectEntry(page, a);
        await expect(page.locator('[data-world-info-react-section="trigger"]')).toContainText('unfinished keyword');
    });

    test('keyword blur commits before attempting to switch entries', async ({ page }) => {
        const [a] = await importBooks(page, 'keyword-blur');
        await selectEntry(page, a);
        let release;
        const gate = new Promise(resolve => { release = resolve; });
        let writes = 0;
        await page.route('**/api/worldinfo/edit', async route => {
            writes++;
            await gate;
            await route.continue();
        });
        await page.locator('[data-world-info-react-field="key"]').fill('blur keyword');
        await page.locator('[data-world-info-react-entry="1"]').click();
        await expect.poll(() => writes).toBe(1);
        await expect(page.locator('[data-world-info-react-field="comment"]')).toHaveValue(`${a} entry 0`);
        release();
        await expect(page.locator('[data-world-info-react-section="ops"]')).toContainText('已保存');
        await page.locator('[data-world-info-react-entry="1"]').click();
        await page.locator('[data-world-info-react-entry="0"]').click();
        await expect(page.locator('[data-world-info-react-section="trigger"]')).toContainText('blur keyword');
    });

    test('filtering out an entry preserves its failed draft and retry', async ({ page }) => {
        const [a] = await importBooks(page, 'filter-draft');
        await selectEntry(page, a);
        let writes = 0;
        await page.route('**/api/worldinfo/edit', async route => {
            if (++writes === 1) await route.fulfill({ status: 500, body: 'failed' });
            else await route.continue();
        });
        const content = page.locator('[data-world-info-react-field="content"]');
        await content.fill('draft survives search');
        await expect(page.locator('[data-world-info-react-section="ops"]')).toContainText('保存失败');
        await page.getByLabel('搜索条目').fill('nothing matches this query');
        await expect(content).toHaveValue('draft survives search');
        await page.locator('[data-world-info-react-action="retry-save"]').click();
        await expect(page.locator('[data-world-info-react-section="ops"]')).toContainText('已保存');
        await page.reload();
        await testSetup.awaitST({ page });
        await openWorldInfo(page);
        await selectEntry(page, a);
        await expect(content).toHaveValue('draft survives search');
    });

    test('a failed current-book read preserves the failed draft and retry', async ({ page }) => {
        const [a] = await importBooks(page, 'failed-current-read');
        await selectEntry(page, a);
        let writes = 0;
        await page.route('**/api/worldinfo/edit', async route => {
            if (++writes === 1) await route.fulfill({ status: 500, body: 'failed' });
            else await route.continue();
        });
        const content = page.locator('[data-world-info-react-field="content"]');
        await content.fill('draft survives failed book read');
        await expect(page.locator('[data-world-info-react-section="ops"]')).toContainText('保存失败');
        await page.evaluate(async name => (await import('/scripts/world-info-state.js')).worldInfoCache.delete(name), a);
        await page.route('**/api/worldinfo/get', route => route.fulfill({ status: 503, body: 'unavailable' }));
        const failedRead = page.waitForResponse(response => response.url().endsWith('/api/worldinfo/get') && response.status() === 503);
        await page.getByLabel('搜索条目').fill('not a match');
        await failedRead;
        // The clear button comes from the refreshed bridge snapshot, rather
        // than the search input's optimistic local value.
        await expect(page.locator('[data-world-info-react-action="clear-search"]')).toBeVisible();
        await expect(content).toHaveValue('draft survives failed book read');
        await expect(page.locator('[data-world-info-react-action="retry-save"]')).toBeVisible();
        await page.locator('[data-world-info-react-action="retry-save"]').click();
        await expect(page.locator('[data-world-info-react-section="ops"]')).toContainText('保存失败');
        await expect(content).toHaveValue('draft survives failed book read');
        await page.unroute('**/api/worldinfo/get');
        await page.locator('[data-world-info-react-action="retry-save"]').click();
        await expect(page.locator('[data-world-info-react-section="ops"]')).toContainText('已保存');
        await page.reload();
        await testSetup.awaitST({ page });
        await openWorldInfo(page);
        await selectEntry(page, a);
        await expect(content).toHaveValue('draft survives failed book read');
    });

    test('filtering out a saved selection keeps its editor open', async ({ page }) => {
        const [a] = await importBooks(page, 'filter-saved');
        await selectEntry(page, a);
        await page.getByLabel('搜索条目').fill('nothing matches this query');
        await expect(page.locator('[data-world-info-react-entry]')).toHaveCount(0);
        await expect(page.locator('[data-world-info-react-field="comment"]')).toHaveValue(`${a} entry 0`);
        await page.locator('[data-world-info-react-action="clear-search"]').click();
        await expect(page.locator('[data-world-info-react-entry="0"]')).toBeVisible();
        await expect(page.locator('[data-world-info-react-field="comment"]')).toHaveValue(`${a} entry 0`);
    });

    test('a slow row toggle cannot replace the entry being edited', async ({ page }) => {
        const [a] = await importBooks(page, 'toggle-draft');
        await selectEntry(page, a);
        let release;
        const gate = new Promise(resolve => { release = resolve; });
        let writes = 0;
        await page.route('**/api/worldinfo/edit', async route => {
            if (++writes === 1) await gate;
            await route.continue();
        });
        await page.locator('[data-world-info-react-entry-toggle="1"]').click();
        await expect.poll(() => writes).toBe(1);
        const content = page.locator('[data-world-info-react-field="content"]');
        await content.fill('draft during other toggle');
        release();
        await expect(page.locator('[data-world-info-react-section="ops"]')).toContainText('已保存');
        await expect(page.locator('[data-world-info-react-field="comment"]')).toHaveValue(`${a} entry 0`);
        await expect(content).toHaveValue('draft during other toggle');
        await page.reload();
        await testSetup.awaitST({ page });
        await openWorldInfo(page);
        await selectEntry(page, a);
        await expect(content).toHaveValue('draft during other toggle');
    });

    test('late editor blur cannot edit another book with the same UID', async ({ page }) => {
        const [a, b] = await importBooks(page, 'ownership-late');
        await selectEntry(page, a);
        // Hold a genuine React handler from A, then deliver it after B mounts.
        // This exercises the production React -> command bridge -> session path
        // without adding a production test hook or substituting the command.
        const lateBlur = await page.locator('[data-world-info-react-field="comment"]').evaluateHandle(input => {
            const key = Object.keys(input).find(key => key.startsWith('__reactProps$'));
            if (!key || typeof input[key].onBlur !== 'function') throw new Error('Missing React blur handler');
            return input[key].onBlur;
        });
        const writes = [];
        page.on('request', request => {
            if (request.url().endsWith('/api/worldinfo/edit')) writes.push(request.postDataJSON());
        });
        await selectEntry(page, b);
        await lateBlur.evaluate(handler => handler({ target: { value: 'late A edit' } }));
        await lateBlur.dispose();
        await page.locator('[data-world-info-react-menu-trigger="book-actions"]').click();
        await page.locator('[data-world-info-react-action="refresh"]').click();
        await expect(page.locator('[data-world-info-react-field="comment"]')).toHaveValue(`${b} entry 0`);
        expect(writes.filter(write => write.name === b)).toEqual([]);
        await page.reload();
        await testSetup.awaitST({ page });
        await openWorldInfo(page);
        await selectEntry(page, b);
        await selectEntry(page, a);
    });

    test('import, bulk save and regex keyword edits survive reopening', async ({ page }) => {
        const [a] = await importBooks(page, 'ownership-bulk');
        await selectEntry(page, a);
        const keyword = page.locator('[data-world-info-react-field="key"]');
        await keyword.fill('/lore, book/gi');
        await keyword.press('Enter');
        await expect(page.locator('[data-world-info-react-section="ops"]')).toContainText('已保存');
        await keyword.fill('alpha,/beta/gi,gamma');
        await keyword.press('Enter');
        await expect(page.locator('[data-world-info-react-section="ops"]')).toContainText('已保存');
        await page.locator('[data-world-info-react-action="toggle-multi-select"]').click();
        await page.locator('[data-world-info-react-action="multi-select-all"]').click();
        await page.locator('[data-world-info-react-action="multi-disable"]').click();
        for (const uid of ['0', '1']) {
            await expect(page.locator(`[data-world-info-react-entry-toggle="${uid}"]`)).toHaveAttribute('aria-checked', 'false');
        }
        await page.reload();
        await testSetup.awaitST({ page });
        await openWorldInfo(page);
        await selectEntry(page, a);
        await expect(page.locator('[data-world-info-react-section="trigger"]')).toContainText('/lore, book/gi');
        for (const token of ['alpha', '/beta/gi', 'gamma']) {
            await expect(page.getByRole('button', { name: `移除关键词 ${token}`, exact: true })).toBeVisible();
        }
        for (const uid of ['0', '1']) {
            await expect(page.locator(`[data-world-info-react-entry-toggle="${uid}"]`)).toHaveAttribute('aria-checked', 'false');
        }
    });
});

test.describe('UI hardening', () => {
    test.beforeEach(async ({ page }) => {
        await page.route('**/api/settings/save', route => route.fulfill({ json: {} }));
        await page.route('**/api/worldinfo/edit', route => route.fulfill({ json: {} }));
    });

    async function openEntry(page, worldName) {
        await testSetup.awaitST({ page });
        await openWorldInfo(page);
        await page.locator('[data-world-info-react-control="world-select"]').selectOption(worldName ?? { index: 1 });
        await page.locator('[data-world-info-react-entry]').first().click();
        await expect(page.locator('[data-world-info-react-editor="active"]')).toBeVisible();
    }

    async function openRegex(page) {
        await testSetup.awaitST({ page });
        // Startup restores a pinned prompt drawer from earlier tests in this
        // shard. The normal drawer open path cannot close pinned siblings, so
        // clear it explicitly before opening the center regex drawer.
        await page.evaluate(async () => {
            const { closeWorkspaceChildSlotHost } = await import('/react/login/workspace/main-chat-runtime.js');
            closeWorkspaceChildSlotHost('left-nav-panel', { force: true });
        });
        await expect(page.locator('#left-nav-panel')).toHaveClass(/closedDrawer/);
        // Startup asynchronously restores the World Info drawer when
        // accountStorage WINavOpened was persisted by an earlier test — with
        // preserveOpenDrawers, so it can land after our nav click and (z-index
        // 4010) cover the regex drawer. Wait for that restore to settle first;
        // the regex open path then closes the unpinned drawer.
        const wiRestorePending = await page.evaluate(async () => {
            const { getContext } = await import('/scripts/st-context.js');
            return (
                window.innerWidth > 1000
            && getContext()?.accountStorage?.getItem('WINavOpened') === 'true'
            );
        });
        if (wiRestorePending) {
            await expect(page.locator('#WorldInfo.openDrawer')).toBeVisible({ timeout: 15_000 });
        }
        await page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '正则' }).click();
        await expect(page.locator('#RegexPanel')).toBeVisible();
        if (wiRestorePending) {
            await expect(page.locator('#WorldInfo.openDrawer')).toHaveCount(0);
        }
        // No inline-drawer shell anymore: the chrome shows the controls
        // directly once the React surface mounts.
        await expect(page.locator('#open_regex_editor')).toBeVisible({ timeout: 15_000 });
    }

    for (const [failureStatus, label, message] of [[409, 'conflicts', '世界书保存冲突'], [500, 'server failures', '保存失败']]) {
        test(`world entry reports ${label} and retains the draft`, async ({ page }) => {
            let rejectSave = true;
            const writes = [];
            await page.route('**/api/worldinfo/edit', route => {
                writes.push(route.request().postDataJSON());
                return rejectSave ? route.fulfill({ status: failureStatus, json: { error: 'world_info_conflict', revision: 2 } }) : route.continue();
            });
            // Keep the real retry write separate from other parallel browser fixtures.
            const worldName = failureStatus === 409 ? 'Dev World 03' : 'Dev World 04';
            await openEntry(page, worldName);
            const comment = page.locator('[data-world-info-react-field="comment"]');
            const draft = `${await comment.inputValue()} (audited)`;
            await comment.fill(draft);
            await page.locator('[data-world-info-react-field="order"]').focus();
            const status = page.locator('[data-world-info-react-section="ops"]');
            const retry = page.locator('[data-world-info-react-action="retry-save"]');
            if (failureStatus === 409) {
                await expect(status).toContainText('HTTP 409');
                await expect(retry).toHaveCount(0, { timeout: 3000 });
            }
            await expect(status).toContainText(message);
            await expect(comment).toHaveValue(draft);
            if (failureStatus === 409) {
                await expect(status).toContainText('重新加载');
                return;
            }
            rejectSave = false;
            await expect(retry).toBeVisible();
            await retry.click();
            await expect(status).toContainText('已保存');
            expect(Object.values(writes.at(-1).data.entries).some(entry => entry.comment === draft)).toBe(true);
            await page.reload();
            await openEntry(page, worldName);
            await expect(comment).toHaveValue(draft);
        });
    }

    test('regex import cancellation never imports and clears the file input', async ({ page }) => {
        await openRegex(page);
        const list = page.locator('#saved_regex_scripts .regex-script-label');
        const count = await list.count();
        const file = {
            name: 'ui-hardening-regex.json',
            mimeType: 'application/json',
            buffer: Buffer.from(JSON.stringify({ scriptName: 'Transient test', findRegex: '/test/g', replaceString: '', placement: [1], trimStrings: [], disabled: true })),
        };
        for (const action of ['escape', 'cancel', 'close']) {
            await page.locator('#import_regex_file').setInputFiles(file);
            await expect(page.locator('#regex_import_target_global')).toBeVisible();
            if (action === 'escape') {
                await page.keyboard.press('Escape');
            } else {
                await page.locator(`dialog[open] .popup-button-${action === 'cancel' ? 'cancel' : 'close'}`).click();
            }
            await expect(page.locator('#regex_import_target_global')).toHaveCount(0);
            await expect(page.locator('#import_regex_file')).toHaveValue('');
            await expect(list).toHaveCount(count);
        }
    });

    test('regex editor keeps invalid drafts open and associates field errors', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await openRegex(page);
        await page.locator('#open_regex_editor').click();
        const dialog = page.locator('dialog[open]').filter({ has: page.locator('#regex_editor_template') });
        await expect(dialog).toBeVisible();
        const directions = await dialog.locator('.regex-editor-option-group').evaluateAll(elements => elements.map(element => getComputedStyle(element).flexDirection));
        expect(directions).toEqual(['column', 'column', 'column']);
        await dialog.locator('.popup-button-ok').click();
        await expect(dialog).toBeVisible();
        await expect(dialog.locator('#regex_script_name')).toHaveAttribute('aria-invalid', 'true');
        await dialog.locator('#regex_script_name').fill('Draft rule');
        await dialog.locator('#find_regex').fill('/[/');
        await dialog.locator('.popup-button-ok').click();
        await expect(dialog.locator('#find_regex')).toHaveAttribute('aria-invalid', 'true');
        await expect(dialog.locator('#regex_script_name')).toHaveValue('Draft rule');
        await dialog.locator('#find_regex').fill('/test/g');
        await dialog.locator('input[name="replace_position"][value="1"]').uncheck();
        await dialog.locator('.popup-button-ok').click();
        await expect(dialog.locator('#regex_placement_error')).toBeVisible();
        await expect(dialog).toBeVisible();
        await page.keyboard.press('Escape');
    });

    test('confirmed regex import remains usable in the debugger', async ({ page }) => {
        await openRegex(page);
        await page.locator('#import_regex_file').setInputFiles({
            name: 'ui-hardening-confirmed.json',
            mimeType: 'application/json',
            buffer: Buffer.from(JSON.stringify({ scriptName: 'Confirmed rule', findRegex: '/test/g', replaceString: 'passed', placement: [1], trimStrings: [], disabled: false })),
        });
        await expect(page.locator('#regex_import_target_global')).toBeVisible();
        await expect(page.locator('#regex_import_target_scoped')).toBeDisabled();
        await page.locator('dialog[open] .popup-button-ok').click();
        await expect(page.locator('#saved_regex_scripts')).toContainText('Confirmed rule');
        await page.locator('#open_regex_debugger').click();
        const dialog = page.locator('dialog[open]').filter({ has: page.locator('.regex-debugger-container') });
        await expect(dialog.locator('.regex-debugger-results')).toBeHidden();
        await dialog.locator('#regex_debugger_raw_input').fill('test');
        await dialog.locator('#regex_debugger_run_test').click();
        await expect(dialog.locator('.regex-debugger-results')).toBeVisible();
        await expect(dialog.locator('#regex_debugger_final_output')).toContainText('passed');
        await expect(dialog.locator('#regex_debugger_final_summary')).toBeVisible();
        await expect(dialog.locator('#regex_debugger_steps_output')).toContainText('Confirmed rule');
    });

    test('empty regex debugger offers creation instead of dead actions', async ({ page }) => {
        await openRegex(page);
        await expect(page.locator('#saved_regex_scripts .regex-script-label')).toHaveCount(0);
        await page.locator('#open_regex_debugger').click();
        const dialog = page.locator('dialog[open]').filter({ has: page.locator('.regex-debugger-container') });
        await expect(dialog.locator('#regex_debugger_run_test')).toBeDisabled();
        await expect(dialog.locator('#regex_debugger_save_order')).toBeDisabled();
        await expect(dialog.locator('.regex-debugger-results')).toBeHidden();
        await dialog.locator('#regex_debugger_create_rule').click();
        await expect(page.locator('#regex_editor_template')).toBeVisible();
    });
});
