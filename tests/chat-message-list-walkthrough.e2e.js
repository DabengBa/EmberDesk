import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createIsolatedServerTest, expect } from './helpers/isolated-e2e-server.js';
const test = createIsolatedServerTest({ scope: 'test', seedProfile: 'small' });

import { testSetup } from './frontend/frontent-test-utils.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const baseUrl = () => process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:8000';
const userHandle = process.env.PLAYWRIGHT_USER ?? 'playwright-e2e';
const characterName = 'Dev Character 001';
const chatFolder = 'dev-character-001';
const seededChatName = 'Dev Character 001 Session 01';
const alternateChatName = 'Dev Character 001 Session 02';
const longChatName = 'Dev Character 001 Long Walkthrough Proof';
const reasoningChatName = 'Dev Character 001 Reasoning Walkthrough';
const reactMainChatMessageListEnabled = true;
const seededChatPath = () => path.join(path.resolve(repoRoot, process.env.PLAYWRIGHT_DATA_ROOT ?? '.tmp/playwright-e2e-data'), userHandle, 'chats', chatFolder, `${seededChatName}.jsonl`);
const fixedChatTruncation = 100;
// Must exceed truncation + 3 load-more steps so the mobile loop's repeated
// load-more clicks keep the button reachable instead of exhausting history.
const longChatMessageCount = 450;
const mobileViewports = [
    { name: 'narrow phone', width: 390, height: 844 },
    { name: 'wide mobile', width: 768, height: 1024 },
];

function readChatJsonl(filePath) {
    return fs.readFileSync(filePath, 'utf8')
        .split(/\r?\n/)
        .filter(Boolean)
        .map(line => JSON.parse(line));
}

function getChatMessages(filePath) {
    return readChatJsonl(filePath).slice(1);
}

function buildLongChatFixture(sourceFilePath, messageCount = 130) {
    const [header] = readChatJsonl(sourceFilePath);
    const startedAt = Date.UTC(2026, 5, 6, 8, 0, 0);
    const messages = [];

    for (let index = 0; index < messageCount; index++) {
        const isUser = index % 2 === 0;
        messages.push({
            name: isUser ? 'User' : characterName,
            is_user: isUser,
            is_system: false,
            mes: `Long walkthrough message ${String(index + 1).padStart(3, '0')} from ${isUser ? 'user' : characterName}.`,
            send_date: new Date(startedAt + index * 30000).toISOString(),
        });
    }

    return [header, ...messages];
}

function buildReasoningChatFixture(sourceFilePath) {
    const [header] = readChatJsonl(sourceFilePath);
    const startedAt = Date.UTC(2026, 5, 7, 9, 0, 0);
    const messages = [
        {
            name: 'User',
            is_user: true,
            is_system: false,
            mes: 'Walk me through your analysis before answering.',
            send_date: new Date(startedAt).toISOString(),
        },
        {
            name: characterName,
            is_user: false,
            is_system: false,
            mes: 'Visible answer after the first reasoning block.',
            send_date: new Date(startedAt + 30000).toISOString(),
            gen_started: new Date(startedAt + 25000).toISOString(),
            gen_finished: new Date(startedAt + 30000).toISOString(),
            extra: {
                reasoning: 'First reasoning block.\nCheck the visible answer boundary before finalizing.',
                reasoning_duration: 4200,
                reasoning_type: 'model',
            },
        },
        {
            name: 'User',
            is_user: true,
            is_system: false,
            mes: 'Do it again and keep the rationale editable.',
            send_date: new Date(startedAt + 60000).toISOString(),
        },
        {
            name: characterName,
            is_user: false,
            is_system: false,
            mes: 'Second visible answer with a separate reasoning block.',
            send_date: new Date(startedAt + 90000).toISOString(),
            gen_started: new Date(startedAt + 85000).toISOString(),
            gen_finished: new Date(startedAt + 90000).toISOString(),
            extra: {
                reasoning: 'Second reasoning block.\nThis one proves collapse-all and cancel-edit behavior.',
                reasoning_duration: 3900,
                reasoning_type: 'model',
            },
        },
    ];

    return [header, ...messages];
}

function createConsoleErrorCollector(page) {
    const errors = [];

    page.on('console', (message) => {
        if (message.type() !== 'error') {
            return;
        }

        errors.push({
            text: message.text(),
            location: message.location(),
        });
    });

    return errors;
}

function getUnexpectedConsoleErrors(errors) {
    const localOrigin = new URL(baseUrl()).origin;
    return errors.filter((error) => {
        const url = error.location?.url ?? '';
        const isSeedPersonaThumbnail404 = error.text.includes('Failed to load resource')
            && url.includes('img/user-default.png');
        // __transparent.png is a built-in background option whose asset only exists in
        // provisioned user data dirs; fresh e2e data roots do not seed it.
        const isTransparentBackgroundSeed404 = error.text.includes('Failed to load resource')
            && url.includes('/backgrounds/__transparent.png');
        // Settings saves race across parallel workers sharing one document; the
        // client retries with the adopted revision, so a transient 409 is noise.
        const isSettingsSaveConflict = error.text.includes('Failed to load resource')
            && url.includes('/api/settings/save')
            && error.text.includes('409');
        // External CDN requests (e.g. fonts) surface as resource/fetch failures
        // in offline sandboxes, not as app errors.
        const isExternalResourceFailure = error.text.includes('Failed to load resource')
            && url !== '' && !url.startsWith(localOrigin);

        return !isSeedPersonaThumbnail404 && !isTransparentBackgroundSeed404 && !isSettingsSaveConflict && !isExternalResourceFailure;
    });
}

async function openCharacterManagement(page) {
    const characterList = page.locator('#rm_characters_block');

    if (await characterList.isVisible()) {
        return;
    }

    const panelButton = page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '角色库' }).first();
    await expect(panelButton).toBeVisible({ timeout: 10_000 });
    await panelButton.click({ timeout: 10_000 });
    await expect(panelButton).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
    await expect(page.locator('#right-nav-panel.openDrawer #rm_characters_block')).toBeVisible({ timeout: 10_000 });
}

async function closeCharacterAuthoringAfterSelection(page) {
    const authoringPanel = page.locator('[data-react-authoring-owner="characterAuthoring"]');
    if (await authoringPanel.isVisible()) {
        await page.evaluate(async () => {
            const { closeWorkspaceChildSlotHost } = await import('/react/login/workspace/main-chat-runtime.js');
            closeWorkspaceChildSlotHost('right-nav-panel', { force: true });
        });
    }
    await expect(authoringPanel).toBeHidden();
}

async function selectCharacterFromVisibleList(page, name) {
    await openCharacterManagement(page);
    const characterCard = page.locator('#rm_print_characters_block .character_select').filter({ hasText: name }).first();
    await expect(characterCard).toBeVisible();
    await characterCard.click();
    await expect.poll(async () => page.evaluate(async (characterName) => {
        const { getContext } = await import('/scripts/st-context.js');
        const context = getContext();
        return context.characters[context.characterId]?.name === characterName;
    }, name)).toBe(true);
    await closeCharacterAuthoringAfterSelection(page);
    // The desktop seed may leave the prompt drawer pinned over chat controls.
    await page.evaluate(async () => {
        const { closeWorkspaceChildSlotHost } = await import('/react/login/workspace/main-chat-runtime.js');
        closeWorkspaceChildSlotHost('left-nav-panel', { force: true });
    });
    await expect(page.locator('#left-nav-panel')).toBeHidden();
    await expect(page.locator('#options_button')).toBeVisible();
}

async function openPastChatsPopup(page) {
    await page.locator('#options_button').click();
    await expect(page.locator('#option_select_chat')).toBeVisible();
    await page.locator('#option_select_chat').click();
    await expect(page.locator('#shadow_select_chat_popup')).toBeVisible();
    await expect(page.locator('#select_chat_popup')).toBeVisible();
    await expect(page.locator('#select_chat_search')).toBeVisible();
}

async function closePastChatsPopup(page) {
    await page.locator('#select_chat_cross').click();
    await expect(page.locator('#shadow_select_chat_popup')).toBeHidden();
}

async function selectPastChatByVisibleName(page, chatName) {
    const search = page.locator('#select_chat_search');
    await search.fill(chatName);
    const chatRow = page.locator('#select_chat_div .select_chat_block').filter({ hasText: chatName }).first();
    await expect(chatRow).toBeVisible();
    await chatRow.locator('button.select_chat_open').filter({ hasText: chatName }).click();
    await expect(page.locator('#shadow_select_chat_popup')).toBeHidden();
}

async function openPastChat(page, chatName) {
    await openPastChatsPopup(page);
    await selectPastChatByVisibleName(page, chatName);
    await expect(page.locator('#chat .mes[mesid] .mes_text').first()).toBeVisible();
}

async function openPastChatSearchThenClose(page, searchText) {
    await openPastChatsPopup(page);
    await page.locator('#select_chat_search').fill(searchText);
    await expect(page.locator('#select_chat_div .select_chat_block').first()).toBeVisible();
    await closePastChatsPopup(page);
}

async function openMessageActions(page, messageId) {
    const row = page.locator(`#chat .mes[mesid="${messageId}"]`);
    await expect(row).toBeVisible();
    await row.hover();
    const hint = row.getByRole('button', { name: '消息操作' });
    await expect(hint).toBeVisible();
    await hint.click();
    await expect(row.getByRole('button', { name: '复制' })).toBeVisible();
    return row;
}

async function grantClipboardPermissions(page) {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseUrl() });
}

function normalizeMessageText(value) {
    // Rendered text drops emphasis markers (*...* -> <em>) while seeded raw
    // text still contains them. Strip pairs so comparisons cover content.
    return String(value ?? '')
        .replace(/([*_]{1,2})([^*_]+?)\1/g, '$2')
        .replace(/\s+/g, ' ')
        .trim();
}

function normalizeMultilineText(value) {
    return String(value)
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map(line => line.trim())
        .filter(Boolean)
        .join('\n')
        .trim();
}

async function expectClipboardText(page, expectedText) {
    await expect.poll(async () => {
        const clipboardText = await page.evaluate(() => navigator.clipboard.readText());
        return normalizeMultilineText(clipboardText);
    }).toBe(normalizeMultilineText(expectedText));
}

async function getRelativeRowTop(page, messageId) {
    return page.evaluate((targetMessageId) => {
        const chatContainer = document.getElementById('chat');
        const row = document.querySelector(`#chat .mes[mesid="${targetMessageId}"]`);
        if (!(chatContainer instanceof HTMLElement) || !(row instanceof HTMLElement)) {
            return null;
        }

        const chatRect = chatContainer.getBoundingClientRect();
        const rowRect = row.getBoundingClientRect();
        return rowRect.top - chatRect.top;
    }, String(messageId));
}

async function wheelRowNearViewportTop(page, messageId, targetTop = 140) {
    const chat = page.locator('#chat');
    await expect(chat).toBeVisible();
    const chatBox = await chat.boundingBox();
    if (!chatBox) {
        throw new Error('Chat container bounding box is unavailable.');
    }

    await page.mouse.move(chatBox.x + Math.min(chatBox.width / 2, 80), chatBox.y + Math.min(chatBox.height / 2, 120));

    for (let attempt = 0; attempt < 60; attempt++) {
        const relativeTop = await getRelativeRowTop(page, messageId);
        if (relativeTop === null) {
            throw new Error(`Unable to measure row ${messageId} during wheel positioning.`);
        }

        const delta = relativeTop - targetTop;
        if (Math.abs(delta) <= 12) {
            return relativeTop;
        }

        const wheelDelta = Math.max(Math.min(delta, 360), -360);
        await page.mouse.wheel(0, wheelDelta);
        await page.waitForTimeout(60);
    }

    throw new Error(`Unable to move row ${messageId} near ${targetTop}px from the top of the chat viewport.`);
}

async function expectMainChatHostPresent(page, expectedMessageCount) {
    if (!reactMainChatMessageListEnabled) {
        await expect(page.locator('#chat > [data-main-chat-message-row-owner="react"]')).toHaveCount(0);
        return;
    }

    await expect(page.locator('#chat')).toHaveAttribute('data-react-main-chat-owner', 'react');
    await expect(page.locator('#chat > #emberdesk-react-main-chat-message-list-host')).toHaveCount(0);
    if (expectedMessageCount !== undefined) {
        await expect(page.locator('#chat .mes[mesid]')).toHaveCount(expectedMessageCount);
    }
}

async function expectHistoryWindowStart(page, messageId) {
    const chat = page.locator('#chat');
    await chat.evaluate(element => { element.scrollTop = 0; });
    await expect(chat.locator('.mes[mesid]').first()).toHaveAttribute('mesid', String(messageId));
}

test.describe('main chat message list walkthrough', () => {

    test.beforeEach(async ({ page }) => {

        expect(fs.existsSync(seededChatPath())).toBe(true);
        await testSetup.awaitST({ page });
        await testSetup.saveCharacterChat({
            page,
            characterName,
            avatarUrl: `${chatFolder}.png`,
            fileName: longChatName,
            chat: buildLongChatFixture(seededChatPath(), longChatMessageCount),
        });
        await testSetup.saveCharacterChat({
            page,
            characterName,
            avatarUrl: `${chatFolder}.png`,
            fileName: reasoningChatName,
            chat: buildReasoningChatFixture(seededChatPath()),
        });
    });

    test('sprint 1 walkthrough reaches stored messages, message actions, and long-chat load more through visible UI', async ({ page }) => {
        const consoleErrors = createConsoleErrorCollector(page);
        const seededMessages = getChatMessages(seededChatPath());
        const longMessages = buildLongChatFixture(seededChatPath(), longChatMessageCount).slice(1);
        const assistantMessageIndex = seededMessages.findIndex(message => !message.is_user && !message.is_system);

        expect(assistantMessageIndex).toBeGreaterThanOrEqual(0);

        await testSetup.awaitST({ page });
        await grantClipboardPermissions(page);
        await page.evaluate(async () => (await import('/react/login/workspace/settings-runtime.js')).setOnlineStatus('Valid'));
        // Message-list navigation does not exercise model-generated memory summaries.
        await page.evaluate(async () => { const { getContext } = await import('/scripts/st-context.js'); getContext().chatCompletionSettings.chat_memory_enabled = false; });
        await selectCharacterFromVisibleList(page, characterName);

        await openPastChatSearchThenClose(page, 'Session');
        await openPastChat(page, seededChatName);

        await expect(page.locator('#chat .mes[mesid]')).toHaveCount(seededMessages.length);
        await expectMainChatHostPresent(page, seededMessages.length);
        const assistantRow = page.locator(`#chat .mes[mesid="${assistantMessageIndex}"]`);
        await expect(assistantRow.locator('.mes_block')).toHaveCount(1);
        await expect(assistantRow.locator('.mes_text')).toBeVisible();

        const actionRow = await openMessageActions(page, seededMessages.length - 1);
        await expect(actionRow.getByRole('button', { name: '编辑' })).toBeVisible();
        await actionRow.getByRole('button', { name: '复制' }).click();
        await expectClipboardText(page, seededMessages.at(-1).mes);
        await page.locator('#send_textarea').click();
        await expect(actionRow.getByRole('button', { name: '复制' })).toBeHidden();

        await openPastChat(page, longChatName);
        await expect(page.locator('#show_more_messages')).toBeVisible();
        await expectHistoryWindowStart(page, longMessages.length - fixedChatTruncation);
        await page.locator('#show_more_messages').click();
        await expectHistoryWindowStart(page, longMessages.length - fixedChatTruncation * 2);
        await expectMainChatHostPresent(page);
        await expect(page.locator('#jump_to_latest_message')).toHaveCount(0);
        await page.locator('#chat').evaluate(element => { element.scrollTop = element.scrollHeight; });
        await expect(page.locator(`#chat .mes[mesid="${longMessages.length - 1}"] .mes_text`)).toContainText(normalizeMessageText(longMessages.at(-1).mes));

        expect(getUnexpectedConsoleErrors(consoleErrors)).toEqual([]);
    });

    test('chat history search explains a zero-match result and lets the user recover', async ({ page }) => {
        const consoleErrors = createConsoleErrorCollector(page);

        await testSetup.awaitST({ page });
        // History navigation does not exercise background model summaries.
        await page.evaluate(async () => { const { getContext } = await import('/scripts/st-context.js'); getContext().chatCompletionSettings.chat_memory_enabled = false; });
        await selectCharacterFromVisibleList(page, characterName);
        await openPastChatsPopup(page);

        const search = page.locator('#select_chat_search');
        const noMatches = page.locator('#select_chat_empty');
        await search.fill('walkthrough query with no matching chat');
        await expect(page.locator('#select_chat_div .select_chat_block')).toHaveCount(0);
        await expect(noMatches).toBeVisible();
        await expect(noMatches).toContainText('没有匹配搜索条件的聊天记录。');

        const clearSearchButton = noMatches.getByRole('button', { name: '清除搜索' });
        await expect(clearSearchButton).toHaveCSS('white-space', 'nowrap');
        await clearSearchButton.click();
        await expect(search).toHaveValue('');
        await expect(page.locator('#select_chat_div .select_chat_block').first()).toBeVisible();

        expect(getUnexpectedConsoleErrors(consoleErrors)).toEqual([]);
    });

    test('chat history keeps a rename draft after the server rejects it', async ({ page }) => {
        await testSetup.awaitST({ page });
        await page.evaluate(async () => { const { getContext } = await import('/scripts/st-context.js'); getContext().chatCompletionSettings.chat_memory_enabled = false; });
        await selectCharacterFromVisibleList(page, characterName);
        await openPastChatsPopup(page);
        // The modal makes the underlying options button inert and inaccessible.
        await expect(page.locator('#options_button')).toHaveAttribute('aria-expanded', 'false');
        const row = page.locator(`.select_chat_block[file_name="${seededChatName}"]`);
        await row.getByRole('button', { name: '重命名聊天文件' }).click();
        const dialog = page.getByRole('dialog', { name: '输入聊天的新名称：' });
        const name = dialog.getByRole('textbox');
        await name.fill('Rename draft retained after failure');
        await page.route('**/api/chats/rename', route => route.fulfill({ status: 500, json: { error: 'rejected' } }));
        await dialog.getByRole('button', { name: '重命名聊天', exact: true }).click();
        await expect(dialog.getByRole('alert')).toContainText('聊天未重命名');
        await expect(name).toHaveValue('Rename draft retained after failure');
        await expect(name).toBeEnabled();
        await dialog.getByRole('button', { name: '取消', exact: true }).click();
        await expect(page.locator('#shadow_select_chat_popup')).toBeVisible();
    });

    test('sprint 2 walkthrough persists React reasoning edits and deletions through visible UI', async ({ page }) => {
        const consoleErrors = createConsoleErrorCollector(page);

        await testSetup.awaitST({ page });
        await page.evaluate(async () => { const { getContext } = await import('/scripts/st-context.js'); getContext().chatCompletionSettings.chat_memory_enabled = false; });
        await grantClipboardPermissions(page);
        await selectCharacterFromVisibleList(page, characterName);
        await openPastChat(page, reasoningChatName);

        const firstReasoningRow = page.locator('#chat .mes[mesid="1"]');
        const secondReasoningRow = page.locator('#chat .mes[mesid="3"]');
        const firstReasoningDetails = firstReasoningRow.locator('.mes_reasoning_details');
        const secondReasoningDetails = secondReasoningRow.locator('.mes_reasoning_details');

        await expect(firstReasoningRow.locator('.mes_text')).toContainText('Visible answer after the first reasoning block.');
        await expect(secondReasoningRow.locator('.mes_text')).toContainText('Second visible answer with a separate reasoning block.');
        await expect(firstReasoningRow.locator('.mes_reasoning')).toHaveText(/First reasoning block\./);
        await expect(secondReasoningRow.locator('.mes_reasoning')).toHaveText(/Second reasoning block\./);
        await expect(firstReasoningRow.locator('.mes_block .mes_text')).toHaveCount(1);

        await firstReasoningRow.locator('.mes_reasoning_header').click();
        await expect(firstReasoningDetails).toHaveAttribute('open', '');
        // Expanding must be owned by the React snapshot, not a transient legacy DOM mutation.
        await firstReasoningRow.getByRole('button', { name: '消息操作' }).click();
        await expect(firstReasoningDetails).toHaveAttribute('open', '');
        const firstActionsButton = firstReasoningRow.getByRole('button', { name: '消息操作' });
        await expect(firstActionsButton).toHaveAttribute('aria-expanded', 'true');
        await page.keyboard.press('Escape');
        await expect(firstActionsButton).toHaveAttribute('aria-expanded', 'false');
        await firstReasoningRow.locator('.mes_reasoning_copy').click();
        await expectClipboardText(page, 'First reasoning block.\nCheck the visible answer boundary before finalizing.');

        await firstReasoningRow.locator('.mes_reasoning_edit').click();
        const reasoningTextarea = firstReasoningRow.locator('.reasoning_edit_textarea');
        await expect(reasoningTextarea).toBeVisible();
        await expect(reasoningTextarea).toHaveValue(/First reasoning block\./);
        await reasoningTextarea.fill('Edited reasoning should disappear after cancel.');
        await firstReasoningRow.locator('.mes_reasoning_edit_cancel').click();
        await expect(reasoningTextarea).toHaveCount(0);
        await expect(firstReasoningRow.locator('.mes_reasoning')).toHaveText(/First reasoning block\./);

        const persistedReasoning = 'Persisted reasoning from the React command boundary.';
        await firstReasoningRow.locator('.mes_reasoning_edit').click();
        await firstReasoningRow.locator('.reasoning_edit_textarea').fill(persistedReasoning);
        await firstReasoningRow.getByRole('button', { name: '确认' }).click();
        await expect(firstReasoningRow.locator('.mes_reasoning')).toHaveText(persistedReasoning);

        await secondReasoningRow.locator('.mes_reasoning_header').click();
        await expect(secondReasoningDetails).toHaveAttribute('open', '');
        await secondReasoningRow.locator('.mes_reasoning_close_all').click();
        await expect(page.locator('.mes_reasoning_details[open]')).toHaveCount(0);

        await secondReasoningRow.locator('.mes_reasoning_header').click();
        await expect(secondReasoningDetails).toHaveAttribute('open', '');
        const removeReasoningButton = secondReasoningRow.locator('.mes_reasoning_delete');
        await secondReasoningRow.locator('.mes_reasoning_edit').click();
        await expect(secondReasoningRow.locator('.reasoning_edit_textarea')).toBeVisible();
        await expect(removeReasoningButton).toBeVisible();
        await removeReasoningButton.click();
        const removeReasoningDialog = page.locator('dialog.popup[open]').filter({ hasText: 'Remove Reasoning' });
        await expect(removeReasoningDialog).toBeVisible();
        const reasoningSaved = page.waitForResponse(response => response.url().endsWith('/api/chats/save') && response.request().method() === 'POST');
        await removeReasoningDialog.locator('.popup-button-ok').click();
        await expect(secondReasoningRow.locator('.mes_reasoning')).toHaveText('');
        expect((await reasoningSaved).ok()).toBe(true);

        await openPastChat(page, alternateChatName);
        await openPastChat(page, reasoningChatName);
        await expect(firstReasoningRow.locator('.mes_reasoning')).toHaveText(persistedReasoning);
        await expect(secondReasoningRow.locator('.mes_reasoning')).toHaveText('');

        expect(getUnexpectedConsoleErrors(consoleErrors)).toEqual([]);
    });

    test('sprint 3 walkthrough restores a reading position after a visible chat switch and keeps mobile load more reachable', async ({ page }) => {
        test.setTimeout(60_000);
        test.skip(!reactMainChatMessageListEnabled, 'scroll restore is only required behind the React main-chat flag');

        const consoleErrors = createConsoleErrorCollector(page);
        const longMessages = buildLongChatFixture(seededChatPath(), longChatMessageCount).slice(1);
        const expandedStart = longMessages.length - fixedChatTruncation * 2;
        const anchorMessageId = expandedStart + 2;

        await testSetup.awaitST({ page });
        // History navigation does not exercise background model summaries.
        await page.evaluate(async () => { const { getContext } = await import('/scripts/st-context.js'); getContext().chatCompletionSettings.chat_memory_enabled = false; });
        await page.evaluate(async () => (await import('/react/login/workspace/settings-runtime.js')).setOnlineStatus('Valid'));
        await selectCharacterFromVisibleList(page, characterName);

        await openPastChat(page, longChatName);
        await expect(page.locator('#show_more_messages')).toBeVisible();
        await expect(page.locator('#show_more_messages')).toHaveAttribute('data-main-chat-load-more-owner', 'react');
        await expectHistoryWindowStart(page, longMessages.length - fixedChatTruncation);
        await page.locator('#show_more_messages').click();
        await expectHistoryWindowStart(page, expandedStart);

        const anchorTopBeforeSwitch = await wheelRowNearViewportTop(page, anchorMessageId);
        await openPastChat(page, alternateChatName);
        await expect(page.locator('#chat .mes[mesid] .mes_text').first()).toBeVisible();

        await openPastChat(page, longChatName);
        await expect.poll(async () => {
            const anchorTopAfterSwitch = await getRelativeRowTop(page, anchorMessageId);
            if (anchorTopAfterSwitch === null) {
                return Number.POSITIVE_INFINITY;
            }

            return Math.abs(anchorTopAfterSwitch - anchorTopBeforeSwitch);
        }).toBeLessThanOrEqual(12);
        await expect(page.locator('#jump_to_latest_message')).toHaveCount(0);

        let start = expandedStart;
        for (const viewport of mobileViewports) {
            await page.setViewportSize({ width: viewport.width, height: viewport.height });
            // This walkthrough exercises chat history with side drawers dismissed.
            // A wide desktop boot can pin both independently of the React dock.
            await page.evaluate(async () => {
                const { closeWorkspaceChildSlotHost } = await import('/react/login/workspace/main-chat-runtime.js');
                for (const id of ['left-nav-panel', 'right-nav-panel']) {
                    document.getElementById(id)?.classList.remove('pinnedOpen');
                    closeWorkspaceChildSlotHost(id, { force: true });
                }
            });
            await expect(page.locator('#left-nav-panel')).toBeHidden();
            await expect(page.locator('#right-nav-panel')).toBeHidden();
            await openPastChat(page, alternateChatName);
            await closeCharacterAuthoringAfterSelection(page);
            await openPastChat(page, longChatName);
            await closeCharacterAuthoringAfterSelection(page);

            const composer = page.getByRole('textbox', { name: /^(Chat message|聊天消息)$/ });
            await expect(composer, `${viewport.name} composer`).toBeVisible();
            await expectHistoryWindowStart(page, start);
            await expect(page.locator('#show_more_messages'), `${viewport.name} load more`).toBeVisible();
            await expect(page.locator('#show_more_messages'), `${viewport.name} react load-more owner`).toHaveAttribute('data-main-chat-load-more-owner', 'react');
            // Element-owned click avoids mobile drawer/composer intercept on the hit-target.
            await page.locator('#show_more_messages').evaluate(element => element.click());
            start = Math.max(start - fixedChatTruncation, 0);
            await expectHistoryWindowStart(page, start);
            await expectMainChatHostPresent(page);
            await expect(page.locator('#jump_to_latest_message'), `${viewport.name} jump to latest removed`).toHaveCount(0);

            const loadMoreGeometry = await page.evaluate(() => {
                const loadMore = document.querySelector('#show_more_messages');
                const composerForm = document.querySelector('#send_form');

                if (!(loadMore instanceof HTMLElement) || !(composerForm instanceof HTMLElement)) {
                    return null;
                }

                const loadMoreRect = loadMore.getBoundingClientRect();
                const formRect = composerForm.getBoundingClientRect();
                const overlapsComposer = loadMoreRect.left < formRect.right
                    && loadMoreRect.right > formRect.left
                    && loadMoreRect.top < formRect.bottom
                    && loadMoreRect.bottom > formRect.top;

                return {
                    bodyScrollWidth: document.documentElement.scrollWidth,
                    viewportWidth: window.innerWidth,
                    overlapsComposer,
                    loadMoreHeight: loadMoreRect.height,
                };
            });

            expect(loadMoreGeometry, viewport.name).not.toBeNull();
            expect(loadMoreGeometry.bodyScrollWidth, `${viewport.name} horizontal overflow`).toBeLessThanOrEqual(loadMoreGeometry.viewportWidth + 1);
            expect(loadMoreGeometry.overlapsComposer, `${viewport.name} overlaps composer`).toBe(false);
            expect(loadMoreGeometry.loadMoreHeight, `${viewport.name} load more height`).toBeGreaterThanOrEqual(32);
        }

        expect(getUnexpectedConsoleErrors(consoleErrors)).toEqual([]);
    });
});
