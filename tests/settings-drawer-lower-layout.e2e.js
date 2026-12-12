import { expect, test } from '@playwright/test';
import { testSetup } from './frontend/frontent-test-utils.js';

test.setTimeout(90_000);

async function openSettingsDrawer(page) {
    await testSetup.awaitST({ page });
    const settingsButton = page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: /设置|Settings/ });
    if (await settingsButton.getAttribute('aria-pressed') !== 'true') {
        await settingsButton.click({ timeout: 10_000 });
    }
    await expect.poll(async () => page.evaluate(() => {
        const panel = document.querySelector('#SettingsPanel');
        return { open: panel?.classList.contains('openDrawer') ?? false, surface: Boolean(panel?.querySelector('[data-settings-surface="drawer"]')) };
    }), { timeout: 15_000 }).toEqual({ open: true, surface: true });
    const surface = page.locator('#SettingsPanel [data-settings-surface="drawer"]');
    await expect(surface).toBeVisible({ timeout: 15_000 });
    return surface;
}

async function gridTracks(locator) {
    return locator.evaluate(element => {
        let node = element;
        while (node && node !== document.body) {
            const style = getComputedStyle(node);
            if (style.display === 'grid') {
                return style.gridTemplateColumns.split(/\s+/).filter(Boolean).map(parseFloat);
            }
            node = node.parentElement;
        }
        return [];
    });
}

async function boxes(locator) {
    return locator.evaluateAll(elements => elements.map(element => {
        const rect = element.getBoundingClientRect();
        return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    }));
}

test('chat memory lower controls use three short columns and two equal textarea columns', async ({ page }) => {
    const surface = await openSettingsDrawer(page);
    const keepTurns = surface.locator('#settings-memory-keepTurns');
    const maxTokens = surface.locator('#settings-memory-maxTokens');
    const role = surface.locator('#settings-memory-role');
    const prompt = surface.locator('#settings-memory-prompt');
    const wrap = surface.locator('#settings-memory-wrap');

    await expect(keepTurns).toBeVisible();
    await expect(maxTokens).toBeVisible();
    await expect(role).toBeVisible();
    await expect(prompt).toBeVisible();
    await expect(wrap).toBeVisible();
    await expect(maxTokens).toHaveValue('400');

    const shortFields = await boxes(page.locator('#settings-memory-keepTurns, #settings-memory-maxTokens, #settings-memory-role'));
    const shortOrder = await page.locator('#settings-memory-keepTurns, #settings-memory-maxTokens, #settings-memory-role')
        .evaluateAll(elements => elements.map(element => element.id));
    expect(shortOrder).toEqual([
        'settings-memory-keepTurns',
        'settings-memory-maxTokens',
        'settings-memory-role',
    ]);
    expect(Math.max(...shortFields.map(box => box.top)) - Math.min(...shortFields.map(box => box.top))).toBeLessThan(2);
    expect(shortFields[0].left).toBeLessThan(shortFields[1].left);
    expect(shortFields[1].left).toBeLessThan(shortFields[2].left);
    const shortTracks = await gridTracks(keepTurns);
    expect(shortTracks).toHaveLength(3);
    expect(Math.max(...shortTracks) - Math.min(...shortTracks)).toBeLessThan(2);

    const textareaBoxes = await boxes(page.locator('#settings-memory-prompt, #settings-memory-wrap'));
    expect(Math.max(...textareaBoxes.map(box => box.top)) - Math.min(...textareaBoxes.map(box => box.top))).toBeLessThan(2);
    expect(textareaBoxes[0].top).toBeGreaterThan(shortFields[0].top);
    expect(Math.abs(textareaBoxes[0].width - textareaBoxes[1].width)).toBeLessThan(2);
    expect(Math.abs(textareaBoxes[0].height - textareaBoxes[1].height)).toBeLessThan(2);
    const textareaTracks = await gridTracks(prompt);
    expect(textareaTracks).toHaveLength(2);
    expect(Math.abs(textareaTracks[0] - textareaTracks[1])).toBeLessThan(2);

    const placeholder = await wrap.getAttribute('placeholder');
    expect(placeholder).toContain('\n');
    expect(placeholder).not.toContain('&#10;');

    const wrapLabel = wrap.locator('xpath=ancestor::label[1]');
    const labelText = (await wrapLabel.textContent()) ?? '';
    expect(labelText).toContain('{{summary}}');
    expect(labelText).not.toMatch(/placeholder|占位符/);
    const badge = await wrapLabel.evaluate(label => {
        const spans = [...label.querySelectorAll('span')];
        const badgeSpan = spans.find(span => span.textContent.trim() === '{{summary}}');
        const labelSpan = spans.find(span => span !== badgeSpan && span.textContent.trim());
        if (!badgeSpan || !labelSpan) return null;
        return {
            badgeColor: getComputedStyle(badgeSpan).color,
            labelColor: getComputedStyle(labelSpan).color,
            sameRow: Math.abs(badgeSpan.getBoundingClientRect().top - labelSpan.getBoundingClientRect().top) < 8,
        };
    });
    expect(badge).not.toBeNull();
    expect(badge.sameRow).toBe(true);
    expect(badge.badgeColor).not.toBe(badge.labelColor);

    await prompt.fill(Array.from({ length: 9 }, (_, index) => `Line ${index + 1}`).join('\n'));
    await expect.poll(async () => {
        const [left, right] = await boxes(page.locator('#settings-memory-prompt, #settings-memory-wrap'));
        return Math.abs(left.height - right.height);
    }).toBeLessThan(2);
});

test('render depth is a horizontal row with a left hint and an 80px control', async ({ page }) => {
    const surface = await openSettingsDrawer(page);
    const input = surface.locator('#settings-rendering-frontendFramesDepth');
    await expect(input).toBeVisible();
    await expect(input).toHaveValue('0');

    const row = input.locator('xpath=ancestor::label[1]');
    const geometry = await row.evaluate(label => {
        const control = label.querySelector('#settings-rendering-frontendFramesDepth');
        const rowStyle = getComputedStyle(label);
        const labelBox = label.getBoundingClientRect();
        const controlBox = control.getBoundingClientRect();
        return {
            display: rowStyle.display,
            flexDirection: rowStyle.flexDirection,
            labelText: label.textContent ?? '',
            labelRight: labelBox.right,
            controlRight: controlBox.right,
            controlWidth: controlBox.width,
        };
    });
    expect(geometry.display).toBe('flex');
    expect(geometry.flexDirection).toBe('row');
    expect(geometry.labelText).toMatch(/0 = (all|全部)/);
    expect(geometry.labelRight - geometry.controlRight).toBeLessThan(14);
    expect(geometry.controlWidth).toBeCloseTo(80, 0);
});

test('lower sections stack on a narrow viewport', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 780 });
    const surface = await openSettingsDrawer(page);
    const keepTurns = surface.locator('#settings-memory-keepTurns');
    const maxTokens = surface.locator('#settings-memory-maxTokens');
    const role = surface.locator('#settings-memory-role');
    const prompt = surface.locator('#settings-memory-prompt');
    const wrap = surface.locator('#settings-memory-wrap');
    for (const locator of [keepTurns, maxTokens, role, prompt, wrap]) {
        await locator.scrollIntoViewIfNeeded();
        await expect(locator).toBeVisible();
    }

    const shortFields = await boxes(page.locator('#settings-memory-keepTurns, #settings-memory-maxTokens, #settings-memory-role'));
    expect(new Set(shortFields.map(box => Math.round(box.left))).size).toBe(1);
    expect(shortFields[0].top).toBeLessThan(shortFields[1].top);
    expect(shortFields[1].top).toBeLessThan(shortFields[2].top);

    const textareaBoxes = await boxes(page.locator('#settings-memory-prompt, #settings-memory-wrap'));
    expect(Math.abs(textareaBoxes[0].left - textareaBoxes[1].left)).toBeLessThan(2);
    expect(textareaBoxes[0].top).toBeLessThan(textareaBoxes[1].top);

    const depth = surface.locator('#settings-rendering-frontendFramesDepth');
    await depth.scrollIntoViewIfNeeded();
    const depthRow = depth.locator('xpath=ancestor::label[1]');
    const stacked = await depthRow.evaluate(label => {
        const control = label.querySelector('#settings-rendering-frontendFramesDepth');
        const labelBox = label.getBoundingClientRect();
        const controlBox = control.getBoundingClientRect();
        return {
            flexDirection: getComputedStyle(label).flexDirection,
            controlTop: controlBox.top,
            labelTop: labelBox.top,
        };
    });
    expect(stacked.flexDirection).toBe('row');
    expect(stacked.controlTop).toBeGreaterThan(stacked.labelTop);
});

test('the drawer links to each group and separates service actions from saving changes', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const surface = await openSettingsDrawer(page);
    const nav = surface.getByRole('navigation');
    await expect(nav.getByRole('link')).toHaveCount(4);
    await expect(page.locator('#SettingsPanel .wpc-title')).toHaveCount(0);
    const pristine = surface.getByRole('button', { name: /修改后可保存|Save after changes/ });
    await expect(pristine).toBeDisabled();
    await expect(pristine).toHaveCSS('opacity', '0.4');
    const secret = surface.getByLabel('API Key');
    await expect(secret).toHaveAttribute('placeholder', 'sk-...');
    await expect(surface.getByRole('button', { name: /清除 Key|Clear key/ })).toHaveCount(0);
    await expect(surface.getByText('sk-...', { exact: true })).toHaveCount(0);
    const endpoint = surface.locator('#settings-providers-customUrl');
    const service = surface.locator('#settings-section-service');
    await expect(service.locator('header')).toContainText(/未连接|Not connected/);
    const width = await endpoint.evaluate(node => node.getBoundingClientRect().width / node.closest('section').getBoundingClientRect().width);
    expect(width).toBeGreaterThan(0.9);
    await endpoint.fill('https://example.invalid/v1');
    const save = surface.getByRole('button', { name: /保存更改|Save changes/ });
    await expect(save).toBeEnabled();
    expect(await save.evaluate(node => getComputedStyle(node).backgroundColor)).not.toBe(await surface.locator('#provider-connect-button').evaluate(node => getComputedStyle(node).backgroundColor));
    const labels = [/界面|Interface/, /对话记忆|Chat memory/, /消息渲染|Message rendering/, /服务|Service/];
    for (const label of labels) {
        const link = nav.getByRole('link', { name: label });
        const target = surface.locator(await link.getAttribute('href'));
        await link.click();
        await expect(target.locator('h2')).toBeInViewport();
    }
    await expect(endpoint).toHaveValue('https://example.invalid/v1');
    expect(new URL(page.url()).hash).toBe('');
    const language = surface.locator('#settings-ui-language');
    const summaryRole = surface.locator('#settings-memory-role');
    await expect(language).toHaveCSS('background-color', await summaryRole.evaluate(node => getComputedStyle(node).backgroundColor));
    await expect(language).toHaveCSS('border-color', await summaryRole.evaluate(node => getComputedStyle(node).borderColor));
});
