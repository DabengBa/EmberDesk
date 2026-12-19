import { createIsolatedServerTest, expect } from './helpers/isolated-e2e-server.js';
const test = createIsolatedServerTest({ seedProfile: 'small' });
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

    test('long chat keeps direct rows mounted while keeping dynamic regex HTML cards intact across scroll cycles', async ({ page }) => {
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
            const { getContext } = await window.__emberDeskTest.load('st-context');
            const { invalidateMainChatRenderProjection } = await window.__emberDeskTest.load('chat-render-model');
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

        await expect(chat.locator(':scope > .mes')).toHaveCount(59);
        await expect(chat.locator('[data-virtual-spacer]')).toHaveCount(0);
        const earlyRow = chat.locator(':scope > .mes[mesid="4"]');
        await expect(earlyRow.locator('iframe')).toHaveCount(0);
        await earlyRow.locator('button[data-html-toggle]').click();
        const earlyFrame = earlyRow.locator('iframe.ed-frontend-frame__iframe');
        await expect(earlyFrame.contentFrame().locator('#early-card-content')).toHaveText('EARLY REGEX HTML CARD', { timeout: 15_000 });
        await expect.poll(() => earlyFrame.evaluate(el => el.offsetHeight), { timeout: 10_000 }).toBeGreaterThanOrEqual(850);
        await earlyFrame.contentFrame().locator('body').evaluate(body => { body.dataset.state = 'kept'; });
        await chat.evaluate(el => { el.scrollTop = el.scrollHeight; });
        await expect(earlyRow).toBeAttached();
        await expect(lateFrame.contentFrame().locator('#late-card-content')).toHaveText('LATE REGEX HTML CARD');
        await chat.evaluate(el => { el.scrollTop = 0; });
        await expect(earlyFrame.contentFrame().locator('body')).toHaveAttribute('data-state', 'kept');
        await expect(earlyFrame).toBeVisible({ timeout: 10_000 });
        expect(await earlyFrame.evaluate(el => el.offsetHeight)).toBeGreaterThanOrEqual(850);
        await expect(earlyFrame.contentFrame().locator('#early-card-content')).toHaveText('EARLY REGEX HTML CARD', { timeout: 15_000 });
        expect(errors).toEqual([]);
    });

    test('scrolling up through unmeasured HTML cards keeps the visible message in place', async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 900 });
        const chatName = `Phase3 Tall Cards ${Date.now()}`;
        const card = `<table>${Array.from({ length: 32 }, (_, i) => `<tr><td>Observation ${i + 1}</td><td>Details recorded</td></tr>`).join('')}</table>`;
        const messages = Array.from({ length: 80 }, (_, i) => ({
            name: i % 2 === 0 ? 'User' : characterName,
            is_user: i % 2 === 0,
            send_date: new Date(Date.UTC(2026, 5, 7, 10, i)).toISOString(),
            mes: i % 2 === 0 ? `Observation request ${i}` : card,
        }));
        await testSetup.awaitST({ page });
        await testSetup.saveCharacterChat({
            page, characterName, avatarUrl, fileName: chatName,
            chat: [{ chat_metadata: { integrity: 'phase3-tall-card-scroll' } }, ...messages],
        });
        await page.goto(`/c/${avatarUrl}/${encodeURIComponent(chatName)}`);
        const chat = page.locator('#chat');
        await expect(chat.locator(':scope > .mes[mesid="79"] table')).toBeVisible({ timeout: 15_000 });
        await chat.evaluate(el => { el.scrollTop = el.scrollHeight; });
        await expect(chat.locator('[data-virtual-spacer]')).toHaveCount(0);

        const result = await chat.evaluate(async el => {
            const rows = () => Array.from(el.querySelectorAll(':scope > .mes[mesid]'));
            const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))));
            const sampleY = el.getBoundingClientRect().top + el.clientHeight / 2;
            await settle();
            const initiallyMounted = rows();
            const newCards = new Set();
            let worst = { drift: 0, id: null };
            // Move in small steps, sampling the same row across animation frames.
            for (let i = 0; i < 240 && newCards.size < 8; i++) {
                const anchor = rows().find(row => {
                    const rect = row.getBoundingClientRect();
                    return rect.top <= sampleY && rect.bottom > sampleY;
                });
                if (!anchor) throw new Error('No message at the viewport center');
                const before = anchor.getBoundingClientRect().top;
                const requestedStep = Math.min(64, el.scrollTop);
                el.scrollTop -= requestedStep;
                await settle();
                if (!anchor.isConnected) throw new Error(`Small scroll unmounted message ${anchor.getAttribute('mesid')}; first=${rows()[0]?.getAttribute('mesid')}, top=${el.scrollTop}, step=${i}`);
                const drift = anchor.getBoundingClientRect().top - before - requestedStep;
                if (Math.abs(drift) > Math.abs(worst.drift)) worst = { drift, id: anchor.getAttribute('mesid') };
                for (const row of rows()) {
                    const id = row.getAttribute('mesid');
                    if (!initiallyMounted.includes(row)) throw new Error('Replaced a message while scrolling');
                    if (row === anchor && row.querySelector('table')) newCards.add(id);
                }
            }
            return { ...worst, measuredCards: newCards.size };
        });
        expect(result.measuredCards).toBeGreaterThanOrEqual(6);
        expect(Math.abs(result.drift), `unexpected movement on message ${result.id}`).toBeLessThanOrEqual(3);
        await page.setViewportSize({ width: 390, height: 844 });
        await page.evaluate(async () => {
            const { setWorkspaceDrawer } = await window.__emberDeskTest.load('drawer-state');
            for (const id of ['left-nav-panel', 'right-nav-panel']) setWorkspaceDrawer(id, { open: false, pinned: false });
        });
        await expect.poll(() => chat.evaluate(el => {
            const rect = el.getBoundingClientRect();
            return el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 4));
        })).toBe(true);
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
        const bounds = await chat.boundingBox();
        const x = Math.round(bounds.x + bounds.width / 2);
        const y = Math.round(bounds.y + bounds.height / 4);
        const touchBefore = await chat.evaluate(async el => {
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            return el.scrollTop;
        });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
        for (const delta of [60, 120, 180, 240, 300]) {
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + delta }] });
        }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await expect.poll(() => chat.evaluate(el => el.scrollTop)).toBeLessThan(touchBefore);
        await expect(chat.locator(':scope > .mes[mesid="79"]')).toHaveCount(1);
    });

    test('paging up over two tall HTML frames per reply stays anchored above collapsed history', async ({ page, context }) => {
        const chatName = `Mixed history ${Date.now()}`;

        const card = ['```html', '<html><body style="margin:0"><div style="height:2400px">Long section</div></body></html>', '```'].join('\n');
        const messages = Array.from({ length: 64 }, (_, i) => ({
            name: i % 2 ? characterName : 'User', is_user: i % 2 === 0,
            extra: { id: `mixed-${i}` },
            send_date: new Date(Date.UTC(2026, 5, 7, 10, i)).toISOString(),
            mes: i % 2 ? (i < 40 ? `Past reply ${i}` : `${card}\n\nSecond section\n\n${card}`) : `Request ${i}`,
        }));
        await testSetup.awaitST({ page });
        const summaries = await page.evaluate(async chat => {
            const { partitionChatTurns, computeTurnHash } = await window.__emberDeskTest.load('chat-memory-core');
            return partitionChatTurns(chat).turns.slice(0, 20).map((turn, i) => ({
                id: `summary-${i}`, turnKey: turn.key, turnIndex: i, messageIds: turn.messageIds,
                contentHash: computeTurnHash(chat, turn), status: 'active', text: `Summary ${i}`,
            }));
        }, messages);
        const chat_metadata = { integrity: 'mixed-history', chat_memory: { disabled: false, keepTurns: 12, summaries } };
        await testSetup.saveCharacterChat({ page, characterName, avatarUrl, fileName: chatName, chat: [{ chat_metadata }, ...messages] });
        await page.goto(`/c/${avatarUrl}/${encodeURIComponent(chatName)}`);
        const chat = page.locator('#chat');
        await expect(chat.locator('[mesid="63"] iframe')).toHaveCount(2);
        await expect(chat.locator('iframe')).toHaveCount(10);
        await expect(chat.locator('[mesid="53"] button[data-html-toggle]')).toHaveCount(2);
        await expect.poll(() => chat.locator('iframe').evaluateAll(nodes => nodes.every(node => node.offsetHeight >= 2400))).toBe(true);
        await expect.poll(() => page.evaluate(async () => (await window.__emberDeskTest.load('chat-state')).getMainChatSnapshot().turnSummaries.length)).toBe(20);
        await chat.evaluate(el => { el.scrollTop = el.scrollHeight; });
        await expect(chat.locator('[data-virtual-spacer]')).toHaveCount(0);
        const bounds = await chat.boundingBox();
        // Wheel over the chat gutter so this tests the outer scroller, not a card's own scroll area.
        await page.mouse.move(bounds.x + 8, bounds.y + bounds.height / 2);
        const step = Math.floor(bounds.height * 0.72);
        await chat.evaluate(el => {
            const originalNodes = [...el.querySelectorAll(':scope > .mes, :scope > [data-turn-summary], iframe')];
            window.chatReadingSample = () => ({ top: el.scrollTop, stable: originalNodes.every(node => node.isConnected) });
        });
        const reader = await context.newPage();
        await reader.goto(page.url());
        await expect(reader.locator('#chat iframe')).toHaveCount(10);
        const session = await context.newCDPSession(reader);
        await session.send('Page.setWebLifecycleState', { state: 'frozen' });
        await page.bringToFront();
        await expect.poll(() => page.evaluate(() => window.chatReadingSample().stable)).toBe(true);
        await session.send('Page.setWebLifecycleState', { state: 'active' });
        await expect(reader.locator('#chat iframe')).toHaveCount(10);
        await reader.close();
        const boundary = chat.locator(`[data-turn-summary="${summaries.at(-1).turnKey}"]`);
        for (let i = 0; i < 80; i++) {
            if (await boundary.evaluate(row => row.getBoundingClientRect().bottom > row.parentElement.getBoundingClientRect().top)) break;
            const samples = page.evaluate(async () => {
                const result = [window.chatReadingSample()];
                for (let i = 0; i < 7; i++) {
                    await new Promise(requestAnimationFrame);
                    result.push(window.chatReadingSample());
                }
                return result;
            });
            await page.mouse.wheel(0, -step);
            const positions = await samples;
            expect(positions.every(sample => sample.stable)).toBe(true);
            for (const [j, sample] of positions.entries()) {
                if (j) expect(sample.top).toBeLessThanOrEqual(positions[j - 1].top + 1);
            }
            expect(positions[0].top - positions.at(-1).top).toBeLessThanOrEqual(step + 2);
        }
        await expect(boundary).toBeInViewport();
        await page.mouse.wheel(0, step);
        await expect.poll(() => page.evaluate(() => window.chatReadingSample().stable)).toBe(true);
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
