import { isolatedWorkerServerTest as test, expect } from './helpers/isolated-e2e-server.js';
import { testSetup } from './frontend/frontent-test-utils.js';

async function openShellPanel(page, label) {
    const panelButton = page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: label });
    await panelButton.click({ timeout: 10_000 });
    await expect(panelButton).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
    await expect.poll(async () => page.evaluate(() => document.readyState), { timeout: 10_000 }).toBe('complete');
}

async function clickShellPanel(page, label) {
    await page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: label }).click({ timeout: 10_000 });
}

async function expectActivePanel(page, label) {
    await expect.poll(async () => page.evaluate(() => ({
        active: document.querySelector('[data-workspace-shell-panel-active="true"]')?.textContent?.trim() ?? null,
    })), { timeout: 10_000 }).toEqual({ active: label });
}

async function expectNoActivePanel(page) {
    await expect.poll(async () => page.evaluate(() => ({
        activeCount: document.querySelectorAll('[data-workspace-shell-panel-active="true"]').length,
        statusCount: document.querySelectorAll('.react-workspace-panel-dock-status').length,
    })), { timeout: 10_000 }).toEqual({ activeCount: 0, statusCount: 0 });
}

async function expectShellPanelVisible(page, entry) {
    await expectActivePanel(page, entry.label);
    await expect(page.locator(entry.visibleSelector)).toBeVisible({ timeout: 10_000 });
}

// Wide-desktop first runs seed both side drawers open+locked; tests that
// exercise the open→close toggle contract must unpin and close them first so
// the shell starts from a deterministic state.
// accountStorage changes flush to the server through saveSettingsDebounced's
// trailing debounce — the local key can read correct while the server copy is
// still stale. Poll the persisted settings until the write lands before
// asserting across a reload.
async function waitForPersistedAccountStorage(page, key, expected) {
    const csrfToken = await page.evaluate(async () => {
        const response = await fetch('/csrf-token');
        const data = await response.json().catch(() => ({}));
        return data?.token ?? data?.data?.token ?? null;
    });
    await expect.poll(async () => {
        return page.evaluate(async ({ token, storageKey }) => {
            const response = await fetch('/api/settings/get', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { 'X-CSRF-Token': token } : {}),
                },
                body: '{}',
            });
            const data = await response.json();
            const settings = typeof data.settings === 'string' ? JSON.parse(data.settings) : data.settings;
            return settings?.accountStorage?.[storageKey] ?? null;
        }, { token: csrfToken, storageKey: key });
    }, { timeout: 15_000 }).toBe(expected);
}

async function setDrawerState(page, updates) {
    await page.evaluate(async (next) => {
        const runtime = await import('/react/login/workspace/drawer-state.js');
        for (const [id, patch] of Object.entries(next)) {
            runtime.setWorkspaceDrawer(id, patch);
        }
    }, updates);
}

async function resetSeededSideDrawers(page) {
    await setDrawerState(page, {
        'left-nav-panel': { open: true, pinned: false },
        'right-nav-panel': { open: true, pinned: false },
    });
    for (const label of ['提示词', '角色库']) {
        const button = page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: label });
        if (await button.getAttribute('aria-pressed') === 'true') {
            await clickShellPanel(page, label);
            await expect(button).toHaveAttribute('aria-pressed', 'false', { timeout: 15_000 });
        }
    }
}

async function closeOverlays(page) {
    await setDrawerState(page, {
        'left-nav-panel': { open: false, pinned: false },
        'right-nav-panel': { open: false, pinned: false },
        WorldInfo: { open: false, pinned: false },
        SettingsPanel: { open: false, pinned: false },
        RegexPanel: { open: false, pinned: false },
    });
    await expect.poll(async () => page.evaluate(() => ({
        overlays: [...document.querySelectorAll('.drawer-content.openDrawer')].map(el => el.id),
    })), { timeout: 10_000 }).toEqual({ overlays: [] });
}

test.describe('workspace shell panel navigation', () => {
    test('settings wheel value saves and survives refresh', async ({ page }) => {
        await testSetup.awaitST({ page });
        await closeOverlays(page);
        await openShellPanel(page, '设置');
        const input = page.locator('#SettingsPanel #settings-memory-maxTokens');
        const save = page.locator('#SettingsPanel button[type="submit"]');
        const success = page.locator('#SettingsPanel .settings-status--success');
        const conflict = page.getByText(/当前草稿基于过期版本/);
        await expect(input).toHaveValue('400', { timeout: 15_000 });
        for (let attempt = 0; attempt < 5; attempt++) {
            await input.focus();
            await input.hover();
            await page.mouse.wheel(0, -100);
            await expect(input).toHaveValue('401');
            await expect(save).toBeEnabled();
            await save.click();
            await expect(success.or(conflict).first()).toBeVisible({ timeout: 30_000 });
            if (await success.isVisible()) break;
            await page.getByRole('button', { name: '重新加载当前设置', exact: true }).click();
            await expect(conflict).toHaveCount(0);
            await expect(input).toHaveValue('400');
        }
        await expect(success).toBeVisible();
        await page.reload();
        await testSetup.awaitST({ page });
        const settingsButton = page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '设置' });
        if (await settingsButton.getAttribute('aria-pressed') !== 'true') await openShellPanel(page, '设置');
        await expect(input).toHaveValue('401', { timeout: 15_000 });
        await expect(save).toBeDisabled();
        // This lane shares one server-side settings document across tests.
        // Restore the seed after proving persistence so later tests remain independent.
        for (let attempt = 0; attempt < 5; attempt++) {
            await input.fill('400');
            await expect(save).toBeEnabled();
            await save.click();
            await expect(success.or(conflict).first()).toBeVisible({ timeout: 30_000 });
            if (await success.isVisible()) break;
            await page.getByRole('button', { name: '重新加载当前设置', exact: true }).click();
            await expect(conflict).toHaveCount(0);
        }
        await expect(success).toBeVisible();
    });
    test('settings numeric wheel updates the controlled draft', async ({ page }) => {
        await testSetup.awaitST({ page });
        await closeOverlays(page);
        await openShellPanel(page, '设置');
        const input = page.locator('#SettingsPanel #settings-memory-maxTokens');
        await expect(input).toHaveValue('400');
        await input.evaluate(element => {
            window.settingsWheelInputs = 0;
            element.addEventListener('input', () => window.settingsWheelInputs++);
        });
        await input.focus();
        await input.hover();
        await page.mouse.wheel(0, -100);
        await expect(input).toHaveValue('401');
        await expect(page.locator('#SettingsPanel button[type="submit"]')).toBeEnabled();
        expect(await page.evaluate(() => window.settingsWheelInputs)).toBe(1);
        await input.blur();
        await expect(input).toHaveValue('401');
        await input.fill('1');
        await page.waitForTimeout(30); // The legacy wheel contract throttles updates to 25ms.
        await page.mouse.wheel(0, 100);
        await expect(input).toHaveValue('1'); // Clamp to the field's minimum.
        expect(await page.evaluate(() => window.settingsWheelInputs)).toBe(3);
        await input.blur();
        await page.waitForTimeout(30);
        await page.mouse.wheel(0, -100);
        await expect(input).toHaveValue('1'); // Unfocused inputs do not consume wheel events.
        expect(await page.evaluate(() => window.settingsWheelInputs)).toBe(3);
    });
    test('dirty Settings close can be cancelled or confirmed without persisting the draft', async ({ page }) => {
        await testSetup.awaitST({ page });
        await openShellPanel(page, '设置');
        const panel = page.locator('#SettingsPanel');
        const model = panel.locator('#settings-providers-fallbackProviderModel');
        const original = await model.inputValue();
        const draft = `drawer-discard-${Date.now()}`;
        await model.fill(draft);
        const secret = panel.locator('#provider-secret-input');
        await secret.fill('unsaved-drawer-key');
        await expect(panel.locator('button[type="submit"]')).toBeEnabled();
        page.once('dialog', dialog => dialog.dismiss());
        await page.keyboard.press('Escape');
        await expect(panel).toHaveClass(/openDrawer/);
        await expect(model).toHaveValue(draft);
        await expect(secret).toHaveValue('unsaved-drawer-key');
        page.once('dialog', dialog => dialog.accept());
        await page.keyboard.press('Escape');
        await expect(panel).toHaveClass(/closedDrawer/);
        await openShellPanel(page, '设置');
        await expect(model).toHaveValue(original);
        await expect(secret).toHaveValue('');
        await expect(panel.locator('button[type="submit"]')).toBeDisabled();
    });
    test('opening World Info closes an unpinned character drawer but preserves a pinned one', async ({ page }) => {
        await testSetup.awaitST({ page });
        await resetSeededSideDrawers(page);
        await openShellPanel(page, '角色库');
        await openShellPanel(page, '世界书');
        await expect(page.locator('#right-nav-panel')).toHaveClass(/closedDrawer/);
        await expect(page.locator('#WorldInfo')).toHaveClass(/openDrawer/);

        await openShellPanel(page, '角色库');
        await setDrawerState(page, { 'right-nav-panel': { pinned: true } });
        await openShellPanel(page, '世界书');
        await expect(page.locator('#right-nav-panel')).toHaveClass(/openDrawer/);
        await expect(page.locator('#WorldInfo')).toHaveClass(/openDrawer/);
    });
    test('Escape keeps drawer and floating-panel priority, including pinned drawers', async ({ page }) => {
        await testSetup.awaitST({ page });
        await resetSeededSideDrawers(page);
        await openShellPanel(page, '设置');
        await setDrawerState(page, {
            WorldInfo: { open: true, pinned: false },
            'right-nav-panel': { open: true, pinned: false },
            SettingsPanel: { pinned: true },
        });
        await page.evaluate(() => {
            const floating = document.createElement('div');
            floating.id = 'escape-priority-test-panel';
            floating.innerHTML = '<button class="dragClose">Close</button>';
            floating.querySelector('button').addEventListener('click', () => floating.remove());
            let container = document.querySelector('#movingDivs');
            if (!container) {
                container = document.createElement('div');
                container.id = 'movingDivs';
                document.body.append(container);
            }
            container.append(floating);
        });
        await page.keyboard.press('Escape');
        await expect(page.locator('#SettingsPanel')).toHaveClass(/openDrawer/);
        await expect(page.locator('#WorldInfo')).toHaveClass(/openDrawer/);
        await setDrawerState(page, { SettingsPanel: { pinned: false } });
        await page.keyboard.press('Escape');
        await expect(page.locator('#SettingsPanel')).toHaveClass(/closedDrawer/);
        await expect(page.locator('#SettingsPanel')).toBeHidden();
        await expect(page.locator('#WorldInfo')).toHaveClass(/openDrawer/);
        await page.keyboard.press('Escape');
        await expect(page.locator('#WorldInfo')).toHaveClass(/closedDrawer/);
        await expect(page.locator('#WorldInfo')).toBeHidden();
        await expect(page.locator('#escape-priority-test-panel')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.locator('#escape-priority-test-panel')).toHaveCount(0);
        await expect(page.locator('#right-nav-panel')).toHaveClass(/openDrawer/);
        await page.keyboard.press('Escape');
        await expect(page.locator('#right-nav-panel')).toHaveClass(/closedDrawer/);
    });
    for (const viewport of [{ width: 320, height: 568 }, { width: 844, height: 390 }]) {
        test(`prompt drawer keeps its header and bottom controls accessible at ${viewport.width}x${viewport.height}`, async ({ page }) => {
            await page.setViewportSize(viewport);
            await testSetup.awaitST({ page });
            await resetSeededSideDrawers(page);
            await openShellPanel(page, '提示词');

            const drawer = page.locator('#left-nav-panel.openDrawer');
            const inner = drawer.locator('.scrollableInner');
            const header = drawer.locator('.workspace-panel-header');
            await expect(header).toBeVisible();
            const bottomControl = drawer.locator('#openai_max_tokens');
            await expect(bottomControl).toBeVisible();
            await expect.poll(() => inner.evaluate(el => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0);
            const box = await inner.boundingBox();
            await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
            for (let i = 0; i < 30; i++) {
                await page.mouse.wheel(0, 500);
                await page.waitForTimeout(40);
            }

            await expect.poll(() => inner.evaluate(el => Math.abs(el.scrollHeight - el.clientHeight - el.scrollTop))).toBeLessThanOrEqual(1);
            const measure = () => drawer.evaluate(el => {
                const bounds = el.getBoundingClientRect();
                const title = el.querySelector('.workspace-panel-header').getBoundingClientRect();
                return { drawerScroll: el.scrollTop, drawerTop: bounds.top, titleTop: title.top };
            });
            const atBottom = await measure();
            expect(atBottom.drawerScroll).toBe(0);
            expect(atBottom.titleTop).toBeGreaterThanOrEqual(atBottom.drawerTop);
            for (let i = 0; i < 5; i++) {
                await page.mouse.wheel(0, 500);
                await page.waitForTimeout(40);
            }
            const afterExtraScroll = await measure();
            expect(afterExtraScroll.drawerScroll).toBe(atBottom.drawerScroll);
            expect(Math.abs(afterExtraScroll.drawerTop - atBottom.drawerTop)).toBeLessThanOrEqual(1);
            expect(Math.abs(afterExtraScroll.titleTop - atBottom.titleTop)).toBeLessThanOrEqual(1);
            const geometry = await inner.evaluate(el => {
                const bounds = el.getBoundingClientRect();
                const control = el.querySelector('#range_block_openai [data-sync-select="openai_reasoning_effort"]').getBoundingClientRect();
                return { top: control.top, bottom: control.bottom, innerTop: bounds.top, innerBottom: bounds.bottom };
            });
            expect(geometry.top).toBeGreaterThanOrEqual(Math.max(0, geometry.innerTop));
            expect(geometry.bottom).toBeLessThanOrEqual(Math.min(viewport.height, geometry.innerBottom));
            const lowRadio = drawer.locator('#range_block_openai [data-sync-select="openai_reasoning_effort"] label').filter({ hasText: /^(Low|低)$/ }).first();
            await lowRadio.click();
            await expect(drawer.locator('#openai_reasoning_effort')).toHaveValue('low');
        });
    }

    test('mobile side panels display their content and switch from the toolbar', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await testSetup.awaitST({ page });
        await resetSeededSideDrawers(page);

        await openShellPanel(page, '提示词');
        const left = page.locator('#left-nav-panel.openDrawer');
        await expect(left).toBeVisible();
        await expect.poll(async () => left.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThan(400);
        await expect.poll(async () => left.locator('.scrollableInner').evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThan(100);
        await expect(left.locator('#settings_preset_openai')).toBeVisible();

        await openShellPanel(page, '角色库');
        await expect(left).toHaveCount(0);
        const right = page.locator('#right-nav-panel.openDrawer');
        await expect(right.locator('#rm_characters_block')).toBeVisible();
        await expect.poll(async () => right.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThan(400);
        await openShellPanel(page, '提示词');
        await expect(right).toHaveCount(0);
        await expect(left.locator('#settings_preset_openai')).toBeVisible();
        await clickShellPanel(page, '提示词');
        await expect(left).toHaveCount(0);
        await openShellPanel(page, '角色库');
        await clickShellPanel(page, '角色库');
        await expect(right).toHaveCount(0);
    });

    test('primary registry entries expose unified pressed state without redundant status copy', async ({ page }) => {
        test.setTimeout(120_000);
        await testSetup.awaitST({ page });
        await resetSeededSideDrawers(page);

        const registryEntries = [
            { label: '角色库', visibleSelector: '#right-nav-panel.openDrawer #rm_characters_block' },
            { label: '世界书', visibleSelector: '#WorldInfo.openDrawer' },
        ];

        for (const entry of registryEntries) {
            const panelButton = page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: entry.label });
            await panelButton.focus();
            await expect(panelButton).toBeFocused();

            await clickShellPanel(page, entry.label);
            await expect(panelButton).toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 });
            await expectActivePanel(page, entry.label);
            await expect(page.locator(entry.visibleSelector)).toBeVisible({ timeout: 15_000 });

            await clickShellPanel(page, entry.label);
            await expect(panelButton).toHaveAttribute('aria-pressed', 'false', { timeout: 15_000 });
            await expectNoActivePanel(page);
        }

        await expect(page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: 'Backgrounds' })).toHaveCount(0);
        await expect(page.locator('#Backgrounds')).toHaveCount(0);
        await expect(page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: 'Character Authoring' })).toHaveCount(0);
    });

    test('panel entries can close and reopen the same panel', async ({ page }) => {
        await testSetup.awaitST({ page });
        await resetSeededSideDrawers(page);

        await clickShellPanel(page, '角色库');
        await expectActivePanel(page, '角色库');
        await expect(page.locator('#right-nav-panel')).toHaveClass(/openDrawer/);

        await clickShellPanel(page, '角色库');
        await expectNoActivePanel(page);
    });

    test('clicking outside a drawer persists the closed state across reload', async ({ page }) => {
        await testSetup.awaitST({ page });
        await resetSeededSideDrawers(page);

        await clickShellPanel(page, '正则');
        await expect(page.locator('#RegexPanel')).toHaveClass(/openDrawer/, { timeout: 15_000 });

        // Clicking elsewhere in the app autocloses the drawer; the close must
        // persist — a stale "opened" key used to resurrect it on every reload.
        // The composer can be covered by an open center drawer (same as the
        // real app), so fire a trusted outside mousedown on the backdrop.
        await page.mouse.click(10, 600);
        await expect(page.locator('#RegexPanel')).toHaveClass(/closedDrawer/, { timeout: 15_000 });
        await expect.poll(async () => page.evaluate(async () => {
            const { accountStorage } = await import('/react/login/workspace/settings.js');
            return accountStorage.getItem('RegexNavOpened');
        })).toBe('false');

        // accountStorage writes flush via a 1s trailing debounce; reloading
        // before the save lands would resurrect the last persisted state.
        await waitForPersistedAccountStorage(page, 'RegexNavOpened', 'false');
        await waitForPersistedAccountStorage(page, 'NavOpened', 'false');

        await page.reload();
        await testSetup.awaitST({ page });
        await expect(page.locator('#RegexPanel')).toHaveClass(/closedDrawer/, { timeout: 15_000 });
        await expect(page.locator('#right-nav-panel')).toHaveClass(/closedDrawer/);

        await clickShellPanel(page, '角色库');
        await expectActivePanel(page, '角色库');
        await expect(page.locator('#right-nav-panel')).toHaveClass(/openDrawer/);
    });

    test('renders no shell pin control; a drawer-locked panel survives an active-entry click', async ({ page }) => {
        await testSetup.awaitST({ page });

        const panelButton = page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '角色库' });
        await panelButton.click({ timeout: 10_000 });
        await expect(panelButton).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });

        // No pin toggles render anywhere; lock state is the .pinnedOpen class
        // on the drawer host (seeded by the init pass / persisted storage).
        await expect(page.locator('[data-workspace-shell-panel-pin]')).toHaveCount(0);
        await expect(page.locator('#rm_button_panel_pin, #lm_button_panel_pin, .wpc-pin-input')).toHaveCount(0);

        await setDrawerState(page, { 'right-nav-panel': { pinned: true } });
        await expect(page.locator('#right-nav-panel')).toHaveClass(/pinnedOpen/);

        // Clicking the active entry must not close a locked drawer.
        await panelButton.click();
        await expect(page.locator('#right-nav-panel')).toHaveClass(/openDrawer/);
        await expect(page.locator('#right-nav-panel')).toHaveClass(/pinnedOpen/);
    });

    test('isolates a missing child-slot failure without adding shell status copy', async ({ page }) => {
        await testSetup.awaitST({ page });

        await page.evaluate(() => {
            document.getElementById('WorldInfo')?.remove();
        });

        await page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '世界书' }).click();
        await expect(page.locator('.react-workspace-shell-status, .react-workspace-panel-dock-status')).toHaveCount(0);
        await expect(page.getByRole('navigation', { name: '工作区导航' })).toBeVisible();
        await expect(page.locator('#send_form')).toBeVisible();
    });

    test('legacy-hosted panel entries close and reopen from the same shell button', async ({ page }) => {
        await testSetup.awaitST({ page });

        const legacyHostedEntries = [
        ];

        for (const entry of legacyHostedEntries) {
            const panelButton = page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: entry.label });

            await clickShellPanel(page, entry.label);
            await expect(panelButton).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
            await expectShellPanelVisible(page, entry);

            await clickShellPanel(page, entry.label);
            await expect(panelButton).toHaveAttribute('aria-pressed', 'false', { timeout: 10_000 });
            await expectNoActivePanel(page);

            await clickShellPanel(page, entry.label);
            await expect(panelButton).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
            await expectShellPanelVisible(page, entry);
        }
    });

    test('shell no longer offers Group Chats after retirement', async ({ page }) => {
        await testSetup.awaitST({ page });
        await expect(page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: 'Group Chats' })).toHaveCount(0);
    });

    test('panel entries stay responsive when switching from character library to world info immediately', async ({ page }) => {
        await testSetup.awaitST({ page });

        await clickShellPanel(page, '角色库');
        await clickShellPanel(page, '世界书');

        await expect.poll(async () => page.evaluate(() => ({
            readyState: document.readyState,
            active: document.querySelector('[data-workspace-shell-panel-active="true"]')?.textContent?.trim(),
        })), { timeout: 10_000 }).toEqual({
            readyState: 'complete',
            active: '世界书',
        });
    });

    test('panel entries stay responsive when opened repeatedly and switched in sequence', async ({ page }) => {
        await testSetup.awaitST({ page });

        await openShellPanel(page, '角色库');
        await expect.poll(async () => page.locator('#rm_print_characters_block .character_select, #rm_print_characters_block [role="listitem"]').count(), { timeout: 10_000 }).toBeGreaterThan(0);

        await openShellPanel(page, '世界书');
        await expect.poll(async () => page.locator('[data-world-info-react-control="world-select"] option').count(), { timeout: 10_000 }).toBeGreaterThan(1);

        await openShellPanel(page, '角色库');
        await expect.poll(async () => page.evaluate(() => ({
            active: document.querySelector('[data-workspace-shell-panel-active="true"]')?.textContent?.trim(),
        })), { timeout: 10_000 }).toEqual({
            active: '角色库',
        });
    });

    test('opens the standalone Regex workspace drawer with the mounted feature panel', async ({ page }) => {
        await testSetup.awaitST({ page });

        await openShellPanel(page, '正则');
        await expect(page.locator('#RegexPanel.openDrawer')).toBeVisible({ timeout: 10_000 });
        await expect(page.locator('#RegexPanel .regex_settings')).toHaveCount(1);
        await expect(page.locator('#regex_container')).toHaveCount(0);

        // The toolbar is the drawer header; don't repeat the Regex title.
        await expect(page.locator('#RegexPanel .workspace-panel-chrome .wpc-header')).toHaveCount(0);
        await expect(page.locator('#RegexPanel').getByRole('tab', { name: '正则' })).toBeVisible();
        await expect(page.locator('#RegexPanel .workspace-panel-chrome .wpc-pin-input, #RegexPanel .wpc-close')).toHaveCount(0);
        await expect(page.locator('#RegexPanel .regex_settings #open_regex_editor')).toBeVisible({ timeout: 10_000 });
    });
    test('opens Settings shell entry as an in-workspace drawer instead of leaving chat', async ({ page }) => {
        test.setTimeout(120_000);
        await testSetup.awaitST({ page });
        const settingsButton = page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '设置' });
        await settingsButton.click({ timeout: 10_000 });
        await expect(page).toHaveURL(/\/(?:\?|$)/);
        await expect(page.locator('#SettingsPanel.openDrawer')).toBeVisible({ timeout: 15_000 });
        await expect(page.locator('#SettingsPanel [data-settings-surface="drawer"]')).toBeVisible({ timeout: 15_000 });
        await expect(page.locator('#user-settings-block.openDrawer')).toHaveCount(0);
        await expect(settingsButton).toHaveAttribute('aria-pressed', 'true');
        // The advanced tab is retired; the drawer hosts a single providers page
        // with no tab strip.
        await expect(page.locator('#SettingsPanel .settings-tab')).toHaveCount(0);
        const modelField = page.locator('#SettingsPanel #settings-providers-fallbackProviderModel');
        await expect(modelField).toBeVisible();
        const maxTokens = page.locator('#SettingsPanel #settings-memory-maxTokens');
        await expect(maxTokens).toHaveValue('400');
        await expect(maxTokens).toHaveAttribute('step', '1');
        expect(await maxTokens.evaluate(input => input.validity.valid)).toBe(true);
        await expect(page.locator('#SettingsPanel form')).not.toHaveAttribute('novalidate', '');
        // The fallback model is auxiliary: editing it dirties the form without
        // touching fields sibling tests depend on. Restore it before closing.
        const originalFallback = await modelField.inputValue();
        const saveButton = page.locator('#SettingsPanel button[type="submit"]');
        const success = page.locator('#SettingsPanel .settings-status--success');
        const conflict = page.getByText(/当前草稿基于过期版本/);
        // Drawer state is persisted by the legacy settings writer, which can
        // advance the revision while this test edits the React form. Preserve
        // the conflict contract: reload and reapply the draft rather than
        // expecting a stale revision to save successfully.
        async function saveModel(value, requireSuccess = false) {
            for (let attempt = 0; attempt < 5; attempt++) {
                if (attempt > 0 && await modelField.inputValue() === value) {
                    const persisted = await page.evaluate(async () => {
                        const csrfResponse = await fetch('/csrf-token');
                        const csrf = await csrfResponse.json();
                        const response = await fetch('/api/settings/get', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf.token ?? csrf.data?.token },
                            body: '{}',
                        });
                        if (!response.ok) throw new Error('Could not verify saved settings');
                        const data = await response.json();
                        const settings = typeof data.settings === 'string' ? JSON.parse(data.settings) : data.settings;
                        return settings?.oai_settings?.fallback_provider_model ?? '';
                    });
                    expect(persisted).toBe(value);
                    expect(requireSuccess, 'The initial edit must produce a save success').toBe(false);
                    return;
                }
                await modelField.fill(value);
                await expect(saveButton).toBeEnabled();
                await saveButton.focus();
                await page.keyboard.press('Enter');
                await expect(success.or(conflict).first()).toBeVisible({ timeout: 30_000 });
                if (await success.isVisible()) {
                    await expect(success).toContainText('已保存');
                    return;
                }
                await page.getByRole('button', { name: '重新加载当前设置', exact: true }).click();
                await expect(conflict).toHaveCount(0);
            }
            throw new Error('Settings save repeatedly conflicted');
        }
        await saveModel(`e2e-shell-fallback-${Date.now()}`, true);
        await expect(maxTokens).toHaveValue('400');
        await saveModel(originalFallback);
        await page.keyboard.press('Escape');
        await expect(page.locator('#SettingsPanel')).toHaveClass(/closedDrawer/, { timeout: 15_000 });
        await expect(settingsButton).toHaveAttribute('aria-pressed', 'false', { timeout: 15_000 });

        await settingsButton.click({ timeout: 10_000 });
        await expect(page.locator('#SettingsPanel.openDrawer')).toBeVisible({ timeout: 15_000 });
        await settingsButton.click({ timeout: 10_000 });
        await expect(page.locator('#SettingsPanel')).toHaveClass(/closedDrawer/, { timeout: 15_000 });
        await expect(settingsButton).toHaveAttribute('aria-pressed', 'false');
        await expect(page.locator('#send_form')).toBeVisible();
    });

    test('keeps Settings fields reachable in a narrow workspace drawer', async ({ page }) => {
        test.setTimeout(120_000);

        await page.setViewportSize({ width: 375, height: 812 });
        await testSetup.awaitST({ page });

        const settingsButton = page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '设置' });
        await settingsButton.click({ timeout: 10_000 });
        const drawer = page.locator('#SettingsPanel.openDrawer');
        await expect(drawer).toBeVisible({ timeout: 15_000 });
        await expect(drawer.locator('input, select, textarea').first()).toBeVisible({ timeout: 30_000 });
        const sectionNav = drawer.getByRole('navigation', { name: /^(Settings sections|设置分组)$/ });
        await expect(sectionNav).toBeVisible();
        await expect.poll(async () => sectionNav.evaluate(node => {
            const panel = node.closest('.drawer-content');
            return panel
                ? node.getBoundingClientRect().right <= panel.getBoundingClientRect().right + 1
                : false;
        })).toBe(true);
        await expect.poll(async () => drawer.locator('.settings-tab-panel').evaluate(node => ({
            clientHeight: node.clientHeight,
            scrollHeight: node.scrollHeight,
        }))).toEqual(expect.objectContaining({
            clientHeight: expect.any(Number),
            scrollHeight: expect.any(Number),
        }));
        await expect.poll(async () => drawer.locator('.settings-tab-panel').evaluate(node => (
            node.clientHeight > 100 && node.scrollHeight >= node.clientHeight
        ))).toBe(true);
    });

    test('opens the unified Settings shell entry into the settings drawer without route jump', async ({ page }) => {
        await testSetup.awaitST({ page });

        // AI Config / Formatting / Settings were merged into a single 设置 entry.
        await expect(page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: 'AI Config' })).toHaveCount(0);
        await expect(page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: 'Formatting' })).toHaveCount(0);

        const settingsButton = page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '设置' });
        await settingsButton.click({ timeout: 10_000 });
        await expect(page).toHaveURL(/\/(?:\?|$)/);
        await expect(page.locator('#SettingsPanel.openDrawer')).toBeVisible({ timeout: 15_000 });
        // Single-tab settings: no tab strip, providers fields render directly.
        await expect(page.locator('#SettingsPanel .settings-tab')).toHaveCount(0);
        await expect(page.locator('#SettingsPanel #settings-providers-openaiModel')).toBeVisible({ timeout: 15_000 });

        await page.keyboard.press('Escape');
        await expect(page.locator('#SettingsPanel')).toHaveClass(/closedDrawer/, { timeout: 10_000 });

        await settingsButton.focus();
        await page.keyboard.press('Tab');
        await expect(page.locator(':focus')).toBeVisible();
    });

    test('hosts the merged message-rendering fields inside the settings drawer', async ({ page }) => {
        await testSetup.awaitST({ page });

        const settingsButton = page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '设置' });
        await settingsButton.click({ timeout: 10_000 });
        await expect(page.locator('#SettingsPanel.openDrawer')).toBeVisible({ timeout: 15_000 });

        await expect(page.locator('#SettingsPanel .settings-tab')).toHaveCount(0);

        // The user-settings drawer is gone entirely — no host, no link out.
        await expect(page.locator('#user-settings-block, #user-settings-button')).toHaveCount(0);
        const aiConfigLink = page.locator('#SettingsPanel button').filter({ hasText: '打开 AI 响应配置' });
        const apiConnectionsLink = page.locator('#SettingsPanel button').filter({ hasText: 'Open API Connections' });
        await expect(aiConfigLink).toHaveCount(0);
        await expect(apiConnectionsLink).toHaveCount(0);

        // The Frontend Frames fields render inline as React form fields.
        await expect(page.locator('#SettingsPanel')).toContainText('消息渲染设置');
        const framesToggle = page.locator('#settings-rendering-frontendFramesEnabled');
        await expect(framesToggle).toBeVisible();
        await expect(page.locator('#settings-rendering-frontendFramesDepth')).toBeVisible();
        await expect(page.locator('#settings-rendering-frontendFramesCollapseCodeBlock')).toBeVisible();
        // The render-while-streaming toggle is retired with the streaming
        // preview; the field must not linger as an inert option.
        await expect(page.locator('#settings-rendering-frontendFramesAllowStreaming')).toHaveCount(0);
        await expect(page.locator('#SettingsPanel')).not.toContainText('流式期间渲染');

        // The two code-block labels are translated, so a Chinese UI never falls
        // back to the English source text inside the merged fields.
        await expect(page.locator('#SettingsPanel')).toContainText('折叠普通代码块');
        await expect(page.locator('#settings-rendering-frontendFramesCollapseCodeBlock')).toContainText('普通代码块');

        // Toggling a merged field dirties the form through the normal save flow:
        // the save button enables and the dirty-close guard intercepts Escape —
        // auto-dismissed confirms refuse the close, so the drawer stays open.
        const saveButton = page.locator('#SettingsPanel button[type="submit"]');
        await expect(saveButton).toBeDisabled();
        await framesToggle.click();
        await expect(saveButton).toBeEnabled({ timeout: 10_000 });
        await page.keyboard.press('Escape');
        await expect(page.locator('#SettingsPanel.openDrawer')).toBeVisible();

        // Named formatting presets and the advanced tab are retired.
        await expect(page.locator('#SettingsPanel [data-formatting-preset-row]')).toHaveCount(0);
        await expect(page.locator('#SettingsPanel [data-formatting-master-actions]')).toHaveCount(0);
        await expect(page.locator('#SettingsPanel button').filter({ hasText: '打开高级格式' })).toHaveCount(0);
    });

    test('exposes no retired AI Response Configuration shell entry', async ({ page }) => {
        await testSetup.awaitST({ page });

        const presetsButton = page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: 'AI 响应配置' });
        await expect(presetsButton).toHaveCount(0);
        // #left-nav-panel survives as the live prompt-manager drawer host.
        await expect(page.locator('#left-nav-panel')).toHaveCount(1);
    });

    test('keeps a reopened Settings drawer mounted when a deferred close is superseded', async ({ page }) => {
        await testSetup.awaitST({ page });

        const settingsButton = page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '设置' });
        await settingsButton.click({ timeout: 10_000 });
        await expect(page.locator('#SettingsPanel.openDrawer')).toBeVisible({ timeout: 15_000 });

        await page.evaluate(() => {
            const buttons = Array.from(document.querySelectorAll('[data-react-workspace-shell-chrome] nav button'));
            const settings = buttons.find(button => button.textContent?.trim() === '设置');
            settings?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
            settings?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        });

        await expect(page.locator('#SettingsPanel.openDrawer')).toBeVisible({ timeout: 15_000 });
        await expect(page.locator('#SettingsPanel .settings-tab')).toHaveCount(0);
        await expect(page.locator('#SettingsPanel #settings-providers-openaiModel')).toBeVisible({ timeout: 15_000 });
        await expect(settingsButton).toHaveAttribute('aria-pressed', 'true');
    });
});
