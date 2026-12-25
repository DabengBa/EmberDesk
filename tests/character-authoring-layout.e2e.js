import { createIsolatedServerTest, expect } from './helpers/isolated-e2e-server.js';
const test = createIsolatedServerTest({ seedProfile: 'small' });
import { testSetup } from './frontend/frontent-test-utils.js';
import { selectCharacterFromLibrary } from './helpers/character-selection.js';

async function importLayoutCharacter(page, fields = {}) {
    const name = `Layout ${crypto.randomUUID()}`;
    const card = {
        spec: 'chara_card_v2', spec_version: '2.0',
        data: {
            name, description: '', personality: '', scenario: '', first_mes: '', mes_example: '',
            creator_notes: '', system_prompt: '', post_history_instructions: '', alternate_greetings: [],
            tags: [], creator: '', character_version: '', extensions: {}, ...fields,
        },
    };
    await page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '角色库' }).click();
    await page.locator('#character_import_file').setInputFiles({
        name: 'layout.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(card)),
    });
    await expect(page.locator('.toast-success').filter({ hasText: name })).toBeVisible();
    await selectCharacterFromLibrary(page, name);
    return name;
}

test('character library actions center the icon and label on the same row', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await testSetup.awaitST({ page });
    await importLayoutCharacter(page);

    async function checkAlignment(button) {
        await expect(button).toBeVisible();
        const { centerDifference, glyphDisplay } = await button.evaluate(element => {
            const icon = element.querySelector('i');
            const label = document.createRange();
            label.selectNodeContents(element.querySelector('span') ?? element);
            const iconRect = icon.getBoundingClientRect();
            const labelRect = label.getBoundingClientRect();
            return {
                centerDifference: Math.abs((iconRect.top + iconRect.bottom - labelRect.top - labelRect.bottom) / 2),
                glyphDisplay: getComputedStyle(icon, '::before').display,
            };
        });
        // Keep the Font Awesome glyph out of inline baseline alignment.
        expect.soft(glyphDisplay).toBe('block');
        expect.soft(centerDifference).toBeLessThanOrEqual(1);
    }

    const back = page.locator('#right-nav-panel .character-detail-back');
    await checkAlignment(back);
    await back.click();
    await checkAlignment(page.locator('#right-nav-panel .character-list-action').filter({ has: page.locator('.fa-plus') }));
    const compact = page.locator('#right-nav-panel .character-list-action[data-compact]').first();
    await expect(compact).toBeVisible();
    await expect.poll(() => compact.evaluate(button => {
        const icon = button.querySelector('i').getBoundingClientRect();
        const rect = button.getBoundingClientRect();
        return Math.abs((icon.top + icon.bottom - rect.top - rect.bottom) / 2);
    })).toBeLessThanOrEqual(1);
});

test('character authoring keeps compact tools in reach and aligns the world book controls', async ({ page }, testInfo) => {
    await testSetup.awaitST({ page });
    const name = await importLayoutCharacter(page);
    const panel = page.locator('[data-react-authoring-owner="characterAuthoring"]');
    await expect(panel).toBeVisible();

    const drawer = page.locator('#right-nav-panel');
    const scroll = drawer.locator('.scrollableInner');
    const tabs = page.locator('#right-nav-panel-tabs');
    const topBar = tabs.getByRole('group', { name: /^(角色操作|Character actions)$/ });
    const back = tabs.getByRole('button', { name: /^(返回角色库|Back to character library|角色库|Characters|Select\/Create Characters)$/ });
    const tools = [
        back,
        topBar.locator('[data-character-export-trigger]'),
        topBar.getByRole('button', { name: /^(查找替换|Find and replace)$/ }),
        topBar.locator('button[aria-haspopup="menu"]'),
    ];
    const more = tools.at(-1);
    await expect.soft(panel.getByRole('button', { name: /^(删除|Delete)$/ })).toHaveCount(0);
    await expect.soft(tabs.getByRole('button', { name: /^(删除|Delete)$/ })).toHaveCount(0);
    const advanced = panel.getByRole('button', { name: /^(高级|Advanced)$/ });
    const permission = panel.getByRole('checkbox', { name: /允许此角色的消息 CSS 加载外部资源|Allow external CSS resources/ });
    await expect.soft(permission).toHaveCount(0);
    await expect.soft(panel.getByText(/^(角色卡内容|Card content)$/)).toHaveCount(0);
    await expect.soft(panel.getByText(/^(暂无标签|No tags)$/)).toHaveCount(0);

    for (const width of [522, 320]) {
        await page.setViewportSize({ width, height: 640 });
        await scroll.evaluate(element => { element.scrollTop = 0; });
        await expect.poll(async () => (await drawer.boundingBox()).width).toBe(width);
        for (const button of tools) await expect(button).toHaveCount(1);
        const buttons = await Promise.all(tools.map(button => button.boundingBox()));
        const nameBox = await panel.locator('[data-react-authoring-field="name"] input').boundingBox();
        const panelBox = await panel.boundingBox();
        const tabBox = await tabs.boundingBox();
        const drawerBox = await drawer.boundingBox();
        expect.soft(Math.max(...buttons.map(box => box.y + box.height)), `top bar above identity at ${width}px`).toBeLessThanOrEqual(nameBox.y);
        expect.soft(buttons.every(box => box.x >= tabBox.x - 1 && box.x + box.width <= tabBox.x + tabBox.width + 1), `top bar controls inside tabs at ${width}px`).toBe(true);
        expect.soft(tabBox.x >= drawerBox.x - 1 && tabBox.x + tabBox.width <= drawerBox.x + drawerBox.width + 1, `top bar within drawer at ${width}px`).toBe(true);
        const centers = buttons.map(box => box.y + box.height / 2);
        expect.soft(Math.max(...centers) - Math.min(...centers)).toBeLessThan(3);

        const layout = await panel.evaluate(element => {
            const nameInput = element.querySelector('[data-react-authoring-field="name"] input');
            const statusAfterName = element.querySelector('[aria-live="polite"]');
            const tags = element.querySelector('button[data-react-authoring-field="tags"]');
            const star = element.querySelector('[data-react-authoring-field="favorite"]');
            const nameField = nameInput.closest('[data-react-authoring-field="name"]');
            const label = nameField.querySelector('label');
            const metaRow = nameField.nextElementSibling;
            const world = element.querySelector('[data-react-authoring-field="characterWorld"]');
            const primary = world.querySelector('select');
            const auxiliary = world.querySelector('select[aria-label*="auxiliary" i], select[aria-label*="附属书"]');
            const openBook = world.querySelector('[data-react-authoring-action="openBoundWorldInfo"]');
            const hasOpenBook = Boolean(openBook);
            const box = node => node.getBoundingClientRect();
            return {
                hasOpenBook,
                statusAfterName: box(statusAfterName).top < box(label).bottom
                    && box(statusAfterName).bottom > box(label).top
                    && box(statusAfterName).left >= box(label).right - 1,
                statusReadOnly: !statusAfterName.matches('input, textarea, [contenteditable="true"]'),
                tagsBelowName: box(tags).top >= box(nameInput).bottom - 1,
                starBelowName: Boolean(star) && box(star).top >= box(nameInput).bottom - 1,
                tagsInMetaRow: Boolean(metaRow && metaRow.contains(tags) && metaRow.contains(star)),
                worldSameHeight: Math.abs(box(primary).height - box(auxiliary).height),
                openSameRow: Math.abs(box(primary).top - box(openBook).top),
                worldFits: [primary, auxiliary, openBook].every(node => {
                    const control = box(node);
                    const container = box(world);
                    return control.left >= container.left - 1 && control.right <= container.right + 1;
                }),
                overflow: element.scrollWidth > element.clientWidth,
            };
        });
        expect.soft(layout.hasOpenBook, `bound world book entry at ${width}px`).toBe(true);
        expect.soft(layout.statusAfterName, `read-only save status on name row at ${width}px`).toBe(true);
        expect.soft(layout.statusReadOnly, `save status is read-only at ${width}px`).toBe(true);
        expect.soft(layout.tagsBelowName, `tags below name at ${width}px`).toBe(true);
        expect.soft(layout.starBelowName, `star below name at ${width}px`).toBe(true);
        expect.soft(layout.tagsInMetaRow, `star and tags in lower row at ${width}px`).toBe(true);
        expect.soft(layout.worldSameHeight).toBeLessThan(3);
        expect.soft(layout.worldFits, `world controls fit at ${width}px`).toBe(true);
        expect.soft(layout.openSameRow).toBeLessThan(3);
        expect.soft(layout.overflow).toBe(false);
        const screenshot = testInfo.outputPath(`authoring-${width}px.png`);
        await page.screenshot({ path: screenshot });
        await testInfo.attach(`authoring-${width}px`, { path: screenshot, contentType: 'image/png' });

        await advanced.click();
        await expect(panel.locator('#character-authoring-advanced-body').getByRole('checkbox', { name: /允许此角色的消息 CSS 加载外部资源|Allow external CSS resources/ })).toBeVisible();

        await expect.soft(back, `back action control at ${width}px`).toBeVisible();
        await expect.poll(() => scroll.evaluate(element => {
            element.scrollTop = element.scrollHeight;
            return element.scrollTop;
        })).toBeGreaterThan(100);
        const scrollBox = await scroll.boundingBox();
        await expect(more).toBeInViewport();
        await more.press('Enter');
        const menu = tabs.getByRole('menu');
        await expect(menu.getByRole('menuitem').first()).toBeFocused();
        const menuItems = await menu.getByRole('menuitem').allTextContents();
        expect(menuItems.at(-1).trim()).toMatch(/^(删除|Delete)$/);
        const menuBox = await menu.boundingBox();
        const trigger = await more.boundingBox();
        expect.soft(menuBox.y).toBeGreaterThanOrEqual(trigger.y + trigger.height);
        expect.soft(menuBox.y + menuBox.height).toBeLessThanOrEqual(Math.min(640, scrollBox.y + scrollBox.height));
        expect.soft(menuBox.x).toBeGreaterThanOrEqual(panelBox.x);
        await page.keyboard.press('Escape');
        await expect(menu).toHaveCount(0);
        await expect(more).toBeFocused();
        await advanced.click();
    }

    await back.click();
    await expect(page.locator('#rm_print_characters_block')).toBeVisible();
    await expect(panel).toBeHidden();
    await selectCharacterFromLibrary(page, name);

    const binding = panel.locator('[data-react-authoring-field="characterWorld"] select').first();
    const saved = page.waitForResponse(response => new URL(response.url()).pathname === '/api/characters/edit' && response.ok());
    await binding.selectOption('Dev World 01');
    await saved;
    await more.click();
    await tabs.getByRole('menuitem', { name: /^(删除|Delete)$/ }).click();
    const dialog = page.locator('dialog[open]').filter({ has: page.locator('#del_char_checkbox') });
    await expect(dialog.locator('#del_char_checkbox')).toBeChecked();
    const worldCheckbox = dialog.locator('.world-cascade-checkbox');
    await expect(worldCheckbox).toHaveCount(1);
    await expect(worldCheckbox).not.toBeChecked();
    await dialog.locator('.popup-button-cancel').click();
    await expect(dialog).toHaveCount(0);
    await expect(panel.locator('[data-react-authoring-field="name"] input')).toHaveValue(name);
});

test('create keeps its submit action separate from the upper character tools', async ({ page }) => {
    await testSetup.awaitST({ page });
    await page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '角色库' }).click();
    await page.getByRole('button', { name: '新建角色', exact: true }).click();
    const panel = page.locator('[data-react-authoring-owner="characterAuthoring"][data-react-authoring-mode="create"]');
    const toolbar = panel.getByRole('group', { name: /^(角色操作|Character actions)$/ });
    await expect(toolbar.getByRole('button', { name: /^(世界书|World Info)$/ })).toBeVisible();
    await expect(toolbar.locator('button[aria-haspopup="menu"]')).toBeVisible();
    await expect(panel.getByRole('button', { name: /^(删除|Delete|导出|Export|查找替换|Find and replace)$/ })).toHaveCount(0);
    const create = panel.getByRole('button', { name: /^(创建|Create)$/ });
    await expect(toolbar.getByRole('button', { name: /^(创建|Create)$/ })).toHaveCount(0);
    const png = Buffer.from(await page.evaluate(() => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 64;
        canvas.getContext('2d').fillRect(0, 0, 64, 64);
        return canvas.toDataURL().split(',')[1];
    }), 'base64');
    const fileInput = panel.locator('#authoring-avatar-file');
    const crop = page.locator('dialog[data-react-popup]');
    await fileInput.setInputFiles({ name: 'confirmed.png', mimeType: 'image/png', buffer: png });
    await expect(crop.locator('.popup-button-ok')).toBeEnabled();
    await crop.locator('.popup-button-ok').click();
    const preview = panel.locator('label:has(#authoring-avatar-file) img');
    await expect(preview).toHaveAttribute('src', /^data:image\//);
    const confirmedPreview = await preview.getAttribute('src');
    await fileInput.setInputFiles({ name: 'cancelled.png', mimeType: 'image/png', buffer: png });
    await expect(crop.locator('.popup-button-ok')).toBeEnabled();
    await page.keyboard.press('Escape');
    await expect(crop).toHaveCount(0);
    await expect(preview).toHaveAttribute('src', confirmedPreview);
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-react-authoring-owner="characterAuthoring"][data-react-authoring-mode="create"]')).toBeVisible();
    await expect(panel.locator('[data-react-authoring-field="name"] input')).toHaveValue('');
    const name = `Created ${crypto.randomUUID()}`;
    await panel.locator('[data-react-authoring-field="name"] input').fill(name);
    await page.evaluate(() => {
        const nativeFetch = window.fetch;
        window.fetch = function (url, options) {
            if (String(url).startsWith('/api/characters/create?') && options?.body instanceof FormData) {
                window.createdAvatarFile = options.body.get('avatar')?.name;
            }
            return nativeFetch.call(this, url, options);
        };
    });
    const saved = page.waitForResponse(response => new URL(response.url()).pathname === '/api/characters/create' && response.ok());
    await create.click();
    const response = await saved;
    expect(JSON.parse(new URL(response.url()).searchParams.get('crop'))).toMatchObject({ width: expect.any(Number) });
    expect(await page.evaluate(() => window.createdAvatarFile)).toBe('confirmed.png');
    await expect(page.locator('[data-react-authoring-mode="edit"] [data-react-authoring-field="name"] input')).toHaveValue(name);
});

test('short character drawers scroll without overlapping authoring fields', async ({ page }) => {
    await page.setViewportSize({ width: 460, height: 399 });
    await testSetup.awaitST({ page });
    await page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '角色库' }).click();
    await page.getByRole('button', { name: '新建角色', exact: true }).click();
    const panel = page.locator('[data-react-authoring-owner="characterAuthoring"]');
    const scroll = page.locator('#right-nav-panel .scrollableInner');

    async function checkFields() {
        const boxes = await panel.evaluate(element => {
            const rect = node => node.getBoundingClientRect();
            return ['description', 'firstMessage'].map(field => {
                const label = element.querySelector(`[data-react-authoring-field="${field}"]`);
                const heading = rect(label.firstElementChild);
                const textarea = rect(label.querySelector('textarea'));
                return { headingTop: heading.top, headingBottom: heading.bottom, top: textarea.top, bottom: textarea.bottom, height: textarea.height };
            });
        });
        for (const box of boxes) {
            expect.soft(box.height).toBeGreaterThanOrEqual(72);
            expect.soft(box.headingBottom).toBeLessThanOrEqual(box.top);
        }
        expect.soft(boxes[0].bottom).toBeLessThanOrEqual(boxes[1].headingTop);
        const firstMessage = panel.locator('#authoring-first-message');
        await firstMessage.click();
        await expect(firstMessage).toBeFocused();
        expect(await scroll.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
    }

    await expect(panel).toHaveAttribute('data-react-authoring-mode', 'create');
    await checkFields();
    await panel.locator('#authoring-character-name').click();
    await expect(panel.locator('#authoring-character-name')).toBeFocused();
    await panel.locator('#authoring-character-name').fill(`Compact ${crypto.randomUUID()}`);
    await panel.getByRole('button', { name: /^(创建|Create)$/ }).click();
    await expect(panel).toHaveAttribute('data-react-authoring-mode', 'edit');
    await checkFields();
});

test('fits the character detail inside the page height on a desktop viewport', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await testSetup.awaitST({ page });
    await selectCharacterFromLibrary(page, 'Dev Character 002');
    const panel = page.locator('[data-react-authoring-owner="characterAuthoring"]');
    await expect(panel).toBeVisible();
    const inner = page.locator('#right-nav-panel .scrollableInner');
    await expect.poll(() => inner.evaluate(node => node.scrollHeight - node.clientHeight)).toBeLessThanOrEqual(1);
    await expect(panel).toHaveCSS('display', 'flex');
    await expect(page.locator('#emberdesk-react-character-authoring-panel-host > .emberdesk-react-workspace-panel')).toHaveCSS('display', 'flex');
    for (const id of ['#authoring-description', '#authoring-first-message']) {
        const box = await page.locator(id).boundingBox();
        expect(box.height, `${id} keeps a readable floor`).toBeGreaterThanOrEqual(72);
        expect(box.y + box.height, `${id} stays inside the page`).toBeLessThanOrEqual(900);
    }
    const [description, firstMessage] = await Promise.all([
        page.locator('#authoring-description').boundingBox(),
        page.locator('#authoring-first-message').boundingBox(),
    ]);
    expect(description.y + description.height, 'the two long-text fields stack without overlapping').toBeLessThanOrEqual(firstMessage.y);
    const [panelBox, advancedBox] = await Promise.all([panel.boundingBox(), page.locator('[data-react-authoring-section="advanced"]').boundingBox()]);
    expect(panelBox.height, 'the panel takes the drawer body height instead of collapsing').toBeGreaterThan(600);
    expect(advancedBox.y + advancedBox.height, 'the last section closes the panel').toBeLessThanOrEqual(panelBox.y + panelBox.height + 1);
    await expect(page.locator('[data-react-authoring-section="advanced"]')).toBeInViewport();
});

test('aligns the three workspace headers and keeps the detail token slot stable', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await testSetup.awaitST({ page });
    const sideHeaders = page.locator('#left-nav-panel .workspace-panel-header, #right-nav-panel .workspace-panel-header');
    await expect(sideHeaders).toHaveCount(2);
    await expect(sideHeaders.locator('.drag-grabber')).toHaveCount(0, { timeout: 1500 });
    await importLayoutCharacter(page, {
        description: 'Layout fixture with advanced fields', scenario: 'A room',
        creator: 'Layout fixture', character_version: '1.0', creator_notes: 'Extra information',
    });
    const panel = page.locator('[data-react-authoring-owner="characterAuthoring"]');
    await expect(panel).toBeVisible();

    const nativeCount = page.locator('#result_info_total_tokens');
    await expect(nativeCount).toHaveText(/^\d+$/);
    const count = await nativeCount.textContent();
    const tokenSlot = panel.locator('[data-character-token-count]');
    await expect(tokenSlot).toHaveText(`· ${count} tok`);
    const settled = await tokenSlot.boundingBox();
    await nativeCount.evaluate(node => { node.textContent = 'Calculating...'; });
    await expect(tokenSlot).toHaveText('· ··· tok');
    await expect(tokenSlot.getByText('···', { exact: true })).toHaveCSS('animation-name', 'none');
    expect(await tokenSlot.boundingBox()).toMatchObject({ x: settled.x, width: settled.width });
    await nativeCount.evaluate((node, value) => { node.textContent = value; }, count);
    await expect(tokenSlot).toHaveText(`· ${count} tok`);

    const bookSelectors = panel.locator('[data-react-authoring-field="characterWorld"] select');
    await expect(bookSelectors).toHaveCount(2);
    for (const control of [panel.locator('#authoring-character-name'), ...await bookSelectors.all()]) {
        await expect(control).toHaveCSS('background-color', 'rgb(20, 19, 18)');
    }
    const chips = panel.locator('[data-react-authoring-section="advanced"] button[data-react-authoring-chip]').filter({ hasText: /情景|Scenario|创作者|Creator|版本|Version|\+\d+/ });
    await expect(chips).toHaveCount(4);
    for (const chip of await chips.all()) {
        await expect(chip).toHaveCSS('color', 'rgba(234, 228, 220, 0.55)');
        await expect(chip).toHaveCSS('background-color', 'rgba(255, 244, 230, 0.05)');
    }
    const promptHeader = page.locator('#left-nav-panel .workspace-panel-header');
    if (!await promptHeader.isVisible()) {
        await page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '提示词' }).click();
    }
    for (const selector of ['#left-nav-panel .workspace-panel-header', '[data-react-workspace-shell-chrome]', '#right-nav-panel .workspace-panel-header']) {
        const header = page.locator(selector);
        await expect(header).toBeVisible();
        await expect(header).toHaveCSS('border-bottom-color', 'rgba(255, 244, 230, 0.05)');
        await expect(header).toHaveCSS('border-bottom-width', '1px');
        const { y, height } = await header.boundingBox();
        expect(y + height).toBe(42);
    }
});
