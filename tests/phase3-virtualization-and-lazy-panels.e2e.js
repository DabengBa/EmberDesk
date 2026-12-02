import { test, expect } from '@playwright/test';
import { testSetup } from './frontend/frontent-test-utils.js';

const characterName = 'Dev Character 001';
const avatarUrl = 'dev-character-001.png';

const EARLY_CARD_HTML = [
    '```html',
    '<!DOCTYPE html><html><body style="margin:0">',
    '<div id="early-card-content" style="height:120px">EARLY REGEX HTML CARD</div>',
    '<script>',
    'window.requestAnimationFrame = cb => setTimeout(cb, 0);',
    'setTimeout(() => { document.querySelector("#early-card-content").style.height = "900px"; }, 120);',
    '</script>',
    '</body></html>',
    '```',
].join('\n');

const LATE_CARD_HTML = [
    '```html',
    '<!DOCTYPE html><html><body style="margin:0">',
    '<div id="late-card-content" style="height:160px">LATE REGEX HTML CARD</div>',
    '</body></html>',
    '```',
].join('\n');

function buildLongRegexChat() {
    const header = {
        chat_metadata: { integrity: 'phase3-virtualization-proof' },
        user_name: 'unused',
        character_name: 'unused',
    };
    const rows = [
        { name: characterName, is_user: false, is_system: false, mes: 'Greeting before long chat.' },
    ];
    for (let i = 1; i <= 58; i += 1) {
        if (i === 4) {
            rows.push({ name: characterName, is_user: false, is_system: false, mes: 'EARLY_DYNAMIC_CARD' });
        } else if (i === 58) {
            rows.push({ name: characterName, is_user: false, is_system: false, mes: 'LATE_STATIC_CARD' });
        } else {
            rows.push({
                name: i % 2 === 1 ? 'User' : characterName,
                is_user: i % 2 === 1,
                is_system: false,
                mes: `Long conversation message #${i}\n\nParagraph for realistic layout height in virtual scrolling.`,
            });
        }
    }
    return [
        header,
        ...rows.map((row, idx) => ({
            send_date: new Date(Date.UTC(2026, 5, 7, 10, idx)).toISOString(),
            ...row,
        })),
    ];
}

test.describe('phase 3 virtualization and lazy panels', () => {
    test.describe.configure({ mode: 'serial' });

    test('long chat virtualizes direct rows while keeping dynamic regex HTML cards intact across scroll cycles', async ({ page }) => {
        const chatName = `Phase3 Virtual ${Date.now()}`;
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));

        await testSetup.awaitST({ page });
        await testSetup.saveCharacterChat({
            page,
            characterName,
            avatarUrl,
            fileName: chatName,
            chat: buildLongRegexChat(),
        });

        await page.evaluate(async ([earlyHtml, lateHtml, targetName, targetChat]) => {
            const { getContext } = await import('/scripts/st-context.js');
            const { invalidateMainChatRenderProjection } = await import('/react/login/workspace/chat-render-model.js');
            const ctx = getContext();
            ctx.featureSettings.regex = [
                {
                    id: 'p3-early',
                    scriptName: 'p3-early',
                    findRegex: '/^EARLY_DYNAMIC_CARD$/',
                    replaceString: earlyHtml,
                    trimStrings: [],
                    placement: [2],
                    markdownOnly: true,
                    promptOnly: false,
                    disabled: false,
                    substituteRegex: 0,
                    minDepth: null,
                    maxDepth: null,
                },
                {
                    id: 'p3-late',
                    scriptName: 'p3-late',
                    findRegex: '/^LATE_STATIC_CARD$/',
                    replaceString: lateHtml,
                    trimStrings: [],
                    placement: [2],
                    markdownOnly: true,
                    promptOnly: false,
                    disabled: false,
                    substituteRegex: 0,
                    minDepth: null,
                    maxDepth: null,
                },
            ];
            invalidateMainChatRenderProjection();
            const chid = ctx.characters.findIndex(c => c?.name === targetName);
            await ctx.selectCharacterById(chid);
            await ctx.openCharacterChat(targetChat);
        }, [EARLY_CARD_HTML, LATE_CARD_HTML, characterName, chatName]);

        const closeGreeting = page.getByRole('button', { name: '取消并关闭' });
        if (await closeGreeting.isVisible().catch(() => false)) {
            await closeGreeting.click();
        }

        const chat = page.locator('#chat');
        const lateRow = chat.locator(':scope > .mes[mesid="58"]');
        const lateFrame = lateRow.locator('iframe.ed-frontend-frame__iframe');
        await expect(lateFrame.contentFrame().locator('#late-card-content')).toHaveText('LATE REGEX HTML CARD', { timeout: 15_000 });

        // Scroll explicitly to bottom first so virtualization mounts only the tail slice + top spacer.
        await chat.evaluate(el => { el.scrollTop = el.scrollHeight; });
        await expect.poll(() => chat.locator(':scope > .mes').count()).toBeLessThan(59);
        await expect(chat.locator('[data-virtual-spacer="top"]')).toBeVisible();

        // Scroll up to the early dynamic regex HTML card (#4) and verify it mounts & grows cleanly.
        await chat.evaluate(el => { el.scrollTop = 0; });
        const earlyRow = chat.locator(':scope > .mes[mesid="4"]');
        const earlyFrame = earlyRow.locator('iframe.ed-frontend-frame__iframe');
        await expect(earlyFrame.contentFrame().locator('#early-card-content')).toHaveText('EARLY REGEX HTML CARD', { timeout: 15_000 });
        await expect.poll(() => earlyFrame.evaluate(el => el.offsetHeight), { timeout: 10_000 }).toBeGreaterThanOrEqual(850);
        // Tail safety zone remains mounted via middle spacer while scrolled to the top.
        await expect(lateRow).toBeAttached();
        await expect(chat.locator('[data-virtual-spacer="middle"]')).toBeAttached();

        // Scroll back to bottom (unmounting earlyRow #4), verify lateRow still intact.
        await chat.evaluate(el => { el.scrollTop = el.scrollHeight; });
        await expect(earlyRow).toHaveCount(0);
        await expect(lateFrame.contentFrame().locator('#late-card-content')).toHaveText('LATE REGEX HTML CARD');

        // Scroll back to top: cached height applies immediately on remount without collapse!
        await chat.evaluate(el => { el.scrollTop = 0; });
        await expect(earlyFrame).toBeVisible({ timeout: 10_000 });
        expect(await earlyFrame.evaluate(el => el.offsetHeight)).toBeGreaterThanOrEqual(850);
        await expect(earlyFrame.contentFrame().locator('#early-card-content')).toHaveText('EARLY REGEX HTML CARD', { timeout: 15_000 });
        expect(errors).toEqual([]);
    });

    test('lazy-loaded panels open and render cleanly on demand', async ({ page }) => {
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));

        await testSetup.awaitST({ page });

        // Open World Book drawer (lazy WorldInfoWorkbenchPanel)
        await page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '世界书' }).first().click();
        await expect(page.getByRole('combobox', { name: '选择要编辑的世界书' })).toBeVisible({ timeout: 10_000 });

        // Open Settings drawer (lazy SettingsSurface)
        await page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '设置' }).first().click();
        await expect(page.locator('#SettingsPanel button[type="submit"]')).toBeVisible({ timeout: 10_000 });

        // Open Character Library and select character to mount lazy AuthoringWorkspacePanel
        await page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '角色库' }).first().click();
        await expect(page.locator('#rm_print_characters_block .character_select').first()).toBeVisible({ timeout: 10_000 });
        await page.locator('#rm_print_characters_block .character_select').first().click();
        await expect(page.locator('[data-react-authoring-owner="characterAuthoring"]')).toBeVisible({ timeout: 10_000 });

        expect(errors).toEqual([]);
    });
});
