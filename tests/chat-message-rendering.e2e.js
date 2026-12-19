import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createIsolatedServerTest, expect } from './helpers/isolated-e2e-server.js';
const test = createIsolatedServerTest({ scope: 'worker', seedProfile: 'small' });

import { testSetup } from './frontend/frontent-test-utils.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const baseUrl = () => process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:8000';
const userHandle = process.env.PLAYWRIGHT_USER ?? 'playwright-e2e';
const characterName = 'Dev Character 001';
const chatFolder = 'dev-character-001';
const seededChatName = 'Dev Character 001 Session 01';
const longChatName = 'Dev Character 001 Long Rendering Proof';
const mobileLongChatName = 'Dev Character 001 Mobile Long Rendering Proof';
const reactMainChatMessageListEnabled = true;
const seededChatPath = () => path.join(path.resolve(repoRoot, process.env.PLAYWRIGHT_DATA_ROOT ?? '.tmp/playwright-e2e-data'), userHandle, 'chats', chatFolder, `${seededChatName}.jsonl`);
const fixedChatTruncation = 100;
const mobileViewports = [
    { name: 'narrow phone', width: 390, height: 844 },
    { name: 'wide mobile', width: 768, height: 1024 },
];

test('chat emphasis inherits the default text font and bundled fonts render', async ({ page }) => {
    await testSetup.awaitST({ page });
    const typography = await page.evaluate(async () => {
        const fixture = document.createElement('div');
        fixture.innerHTML = '<div class="mes_text">正文 <em>中文强调</em></div><div class="mes_reasoning">推理 <em>中文强调</em></div><button class="fa-solid fa-user"></button><button class="fa-brands fa-github"></button>';
        document.body.append(fixture);
        try {
            const emphasis = [...fixture.querySelectorAll('em')].map(node => ({
                inherits: getComputedStyle(node).fontFamily === getComputedStyle(node.parentElement).fontFamily,
                style: getComputedStyle(node).fontStyle,
            }));
            const faces = await Promise.all([
                document.fonts.load('700 16px "Noto Sans"', 'Text'),
                document.fonts.load('italic 400 16px "Noto Sans"', 'Text'),
                document.fonts.load('600 16px "Noto Sans"', 'नमस्ते'),
                document.fonts.load('600 16px "Noto Sans Mono"', 'Code'),
                ...Array.from(fixture.querySelectorAll('button'), (button, index) => {
                    const { fontFamily, fontWeight } = getComputedStyle(button, '::before');
                    return document.fonts.load(`${fontWeight} 16px ${fontFamily}`, ['\uf007', '\uf09b'][index]);
                }),
            ]);
            return { emphasis, fontsLoaded: faces.every(matches => matches.some(face => face.status === 'loaded')) };
        } finally {
            fixture.remove();
        }
    });
    expect(typography).toEqual({
        emphasis: [{ inherits: true, style: 'italic' }, { inherits: true, style: 'italic' }],
        fontsLoaded: true,
    });
});

function normalizeMessageText(value) {
    // Rendered text drops emphasis markers (*...* -> <em>) while seeded raw
    // text still contains them. Strip pairs on both sides so the comparison
    // covers the message content itself.
    return String(value ?? '')
        .replace(/([*_]{1,2})([^*_]+?)\1/g, '$2')
        .replace(/\s+/g, ' ')
        .trim();
}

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
            mes: `Long rendering proof message ${String(index + 1).padStart(3, '0')} from ${isUser ? 'user' : characterName}.`,
            send_date: new Date(startedAt + index * 30000).toISOString(),
        });
    }

    return [header, ...messages];
}

async function seedLongChatFixture(page, fileName, chat) {
    await testSetup.saveCharacterChat({
        page,
        characterName,
        avatarUrl: `${chatFolder}.png`,
        fileName,
        chat,
    });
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
        // production installs; seeded fixtures surface a 404, not an app error.
        const isSeedTransparentBackground404 = error.text.includes('Failed to load resource')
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

        return !isSeedPersonaThumbnail404 && !isSeedTransparentBackground404 && !isSettingsSaveConflict && !isExternalResourceFailure;
    });
}

async function openCharacterLibrary(page) {
    const panelButton = page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '角色库' }).first();
    await expect(panelButton).toBeVisible({ timeout: 10_000 });
    await panelButton.click({ timeout: 10_000 });
    await expect(panelButton).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
    await expect(page.locator('#right-nav-panel.openDrawer #rm_characters_block')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#rm_print_characters_block .character_select[data-chid]').first()).toBeVisible({ timeout: 10_000 });
}

async function closeCharacterAuthoringAfterSelection(page) {
    const authoringPanel = page.locator('[data-react-authoring-owner="characterAuthoring"]');
    if (!await authoringPanel.isVisible()) {
        return;
    }

    await page.evaluate(async () => {
        const { closeWorkspaceChildSlotHost } = await window.__emberDeskTest.load('main-chat-runtime');
        closeWorkspaceChildSlotHost('right-nav-panel', { force: true });
    });
    await expect(authoringPanel).toBeHidden();
}

async function selectCharacterByName(page, name) {
    // Fast path: once the character list is loaded, select directly instead
    // of driving the library drawer; fall back to the drawer only if the
    // list has not arrived.
    try {
        await page.waitForFunction(async (characterNameToSelect) => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            return getContext().characters.some(character => character?.name === characterNameToSelect);
        }, name, { timeout: 10_000 });
    } catch {
        await openCharacterLibrary(page);
    }
    const selectedName = await page.evaluate(async (characterNameToSelect) => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const context = getContext();
        const characterId = context.characters.findIndex(character => character?.name === characterNameToSelect);

        if (characterId < 0) {
            throw new Error(`Seeded character not found: ${characterNameToSelect}`);
        }

        await context.selectCharacterById(characterId);
        return context.characters[characterId].name;
    }, name);

    expect(selectedName).toBe(name);
    await page.waitForFunction(async (characterNameToSelect) => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const context = getContext();
        const character = context.characters[context.characterId];
        return character?.name === characterNameToSelect;
    }, name);
    await closeCharacterAuthoringAfterSelection(page);
}

async function openChatAndMeasureFirstMessage(page, chatName, expectedFirstMessageText) {
    const startedAt = await page.evaluate(() => performance.now());

    await page.evaluate(async (chatToOpen) => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const context = getContext();
        await context.openCharacterChat(chatToOpen);
    }, chatName);

    await page.waitForFunction(async ({ expectedChatName, expectedText }) => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const normalize = value => String(value ?? '').replace(/\s+/g, ' ').trim();
        const context = getContext();
        const selectedChatName = context.characters[context.characterId]?.chat;
        const firstMessageText = document.querySelector('#chat .mes[mesid="0"] .mes_text')?.textContent ?? '';

        return selectedChatName === expectedChatName
            && firstMessageText.trim().length > 0
            && normalize(firstMessageText) === normalize(expectedText);
    }, { expectedChatName: chatName, expectedText: expectedFirstMessageText }, { timeout: 30_000 });

    return page.evaluate(start => performance.now() - start, startedAt);
}

async function expectMessageTextMatches(page, messageIndex, expectedText) {
    const messageRow = page.locator(`#chat .mes[mesid="${messageIndex}"]`);
    const messageText = messageRow.locator('.mes_text');

    await expect(messageRow).toBeVisible();
    await expect(messageText).toBeVisible();

    const renderedText = await messageText.textContent();
    expect(normalizeMessageText(renderedText)).toBe(normalizeMessageText(expectedText));
}

async function expectMainChatMessageListHostState(page, expectedMessageCount) {
    if (!reactMainChatMessageListEnabled) {
        await expect(page.locator('#chat > [data-main-chat-message-row-owner="react"]')).toHaveCount(0);
        return;
    }

    await expect(page.locator('#chat')).toHaveAttribute('data-react-main-chat-owner', 'react');
    await expect(page.locator('#chat > #emberdesk-react-main-chat-message-list-host')).toHaveCount(0);
    await expect.poll(async () => page.evaluate(async () => {
        const { getMainChatSnapshot } = await window.__emberDeskTest.load('chat-state');
        return getMainChatSnapshot().window.visibleMessageIds.length;
    })).toBe(expectedMessageCount);
    await expect(page.locator('#chat .mes[mesid]')).toHaveCount(expectedMessageCount);
    await expect(page.locator('#chat [data-virtual-spacer]')).toHaveCount(0);
}

async function expectReactMessageActionState(page, messageId, expectations = {}) {
    if (!reactMainChatMessageListEnabled) {
        await expect(page.locator(`#chat .mes[mesid="${messageId}"]`)).not.toHaveAttribute('data-main-chat-message-row-owner', 'react');
        return;
    }

    const actionOwner = page.locator(`#chat .mes[mesid="${messageId}"] .mes_buttons`);
    await expect(actionOwner).toHaveCount(1);
    await expect(page.locator(`#chat .mes[mesid="${messageId}"]`)).toHaveAttribute('data-main-chat-message-row-owner', 'react');
    if (expectations.expanded !== undefined) {
        const copyButton = actionOwner.locator('.mes_copy');
        if (expectations.expanded) {
            await expect(copyButton).toBeVisible();
        } else {
            await expect(copyButton).toHaveCount(1);
        }
    }

    const classExpectations = [
        ...(expectations.availableIncludes ?? []),
        ...(expectations.highFrequencyIncludes ?? []),
        ...(expectations.secondaryIncludes ?? []),
        ...(expectations.dangerIncludes ?? []),
    ];

    for (const expectedClass of classExpectations) {
        await expect(actionOwner.locator(`.${expectedClass}`)).toHaveCount(1);
    }
}

async function expectReactRichBodyState(page, messageId) {
    if (!reactMainChatMessageListEnabled) {
        await expect(page.locator(`#chat .mes[mesid="${messageId}"]`)).not.toHaveAttribute('data-main-chat-message-row-owner', 'react');
        return;
    }

    const row = page.locator(`#chat .mes[mesid="${messageId}"]`);
    await expect(row).toHaveAttribute('data-main-chat-message-row-owner', 'react');
    await expect(row.locator('.mes_text')).toHaveCount(1);
}

async function expectReactMessageRowState(page, messageId, expectedOwned) {
    const row = page.locator(`#chat .mes[mesid="${messageId}"]`);
    await expect(row).toHaveCount(1);

    if (!reactMainChatMessageListEnabled || !expectedOwned) {
        await expect(row).not.toHaveAttribute('data-main-chat-message-row-owner', 'react');
        return;
    }

    await expect(row).toHaveAttribute('data-main-chat-message-row-owner', 'react');
    await expect(row).toHaveAttribute('data-main-chat-message-row', String(messageId));
}

async function readDeleteModeRowState(page, messageId) {
    return page.evaluate((targetMessageId) => {
        const row = document.querySelector(`#chat .mes[mesid="${targetMessageId}"]`);
        const checkbox = row?.querySelector('.del_checkbox');
        const checkboxShell = row?.querySelector('.for_checkbox');

        return {
            rowPresent: Boolean(row),
            selected: row?.classList.contains('selected') ?? false,
            checkboxVisible: checkbox instanceof HTMLElement ? getComputedStyle(checkbox).display !== 'none' : false,
            checkboxChecked: checkbox instanceof HTMLInputElement ? checkbox.checked : false,
            checkboxShellVisible: checkboxShell instanceof HTMLElement ? getComputedStyle(checkboxShell).display !== 'none' : false,
        };
    }, String(messageId));
}

async function openCharacterChat(page, chatName) {
    await page.evaluate(async (nextChatName) => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const context = getContext();
        await context.openCharacterChat(nextChatName);
    }, chatName);
}

async function disableChatMemory(page) {
    await page.evaluate(async () => { const { getContext } = await window.__emberDeskTest.load('st-context'); getContext().chatCompletionSettings.chat_memory_enabled = false; });
}

async function setConfirmMessageDelete(page) {
    await page.evaluate(async () => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        getContext().powerUserSettings.confirm_message_delete = true;
    });
}

// Shared per-test boot: app-ready wait, optional in-memory settings patches,
// optional fixture seeding, character selection, then chat open. Each test
// keeps its own assertions; this only removes the repeated setup chain.
async function prepareChat(page, { chatName = null, seed = null, disableMemory = false, online = false, measureFirst = null } = {}) {
    await testSetup.awaitST({ page });
    if (disableMemory) {
        await disableChatMemory(page);
    }
    if (online) {
        await page.evaluate(async () => (await window.__emberDeskTest.load('settings-runtime')).setOnlineStatus('Valid'));
    }
    for (const entry of seed ? [].concat(seed) : []) {
        await seedLongChatFixture(page, entry.name, entry.chat);
    }
    await selectCharacterByName(page, characterName);
    if (measureFirst !== null) {
        return openChatAndMeasureFirstMessage(page, chatName, measureFirst);
    }
    if (chatName !== null) {
        await openCharacterChat(page, chatName);
    }
}

async function reopenPreparedChat(page, chatName) {
    await testSetup.awaitST({ page });
    await selectCharacterByName(page, characterName);
    await openCharacterChat(page, chatName);
}

async function expectChatScrollTopAfterFrames(page, expected = 0) {
    // Concrete readiness instead of an elapsed wait: asynchronous deletion
    // work has settled once two animation frames have run.
    await expect.poll(async () => {
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        return page.locator('#chat').evaluate(element => element.scrollTop);
    }).toBe(expected);
}

async function positionMessageRowNearViewportTop(page, messageId, topOffset = 120) {
    return page.evaluate(async ({ targetMessageId, viewportTopOffset }) => {
        const { getMainChatSnapshot } = await window.__emberDeskTest.load('chat-state');
        const chatContainer = document.getElementById('chat');
        if (!(chatContainer instanceof HTMLElement)) {
            throw new Error('Missing #chat container');
        }
        const visibleIds = getMainChatSnapshot().window.visibleMessageIds;
        const targetIndex = visibleIds.indexOf(String(targetMessageId));
        if (targetIndex < 0) {
            throw new Error(`Message ${targetMessageId} is not in visible window`);
        }
        if (!document.querySelector(`#chat .mes[mesid="${targetMessageId}"]`)) {
            const ratio = visibleIds.length > 1 ? targetIndex / (visibleIds.length - 1) : 0;
            chatContainer.scrollTop = Math.max(0, Math.round(ratio * (chatContainer.scrollHeight - chatContainer.clientHeight)));
            for (let attempt = 0; attempt < 20; attempt += 1) {
                await new Promise(resolve => requestAnimationFrame(resolve));
                if (document.querySelector(`#chat .mes[mesid="${targetMessageId}"]`)) break;
            }
        }
        const anchorRow = document.querySelector(`#chat .mes[mesid="${targetMessageId}"]`);
        if (!(anchorRow instanceof HTMLElement)) {
            throw new Error(`Unable to position anchor row ${targetMessageId}`);
        }

        chatContainer.scrollTop = Math.max(anchorRow.offsetTop - viewportTopOffset, 0);
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return anchorRow.getBoundingClientRect().top;
    }, { targetMessageId: String(messageId), viewportTopOffset: topOffset });
}

async function grantClipboardPermissions(page) {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseUrl() });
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

async function clickControlAtCenter(page, locator) {
    await locator.scrollIntoViewIfNeeded();
    await expect(locator).toBeVisible();

    const hitTarget = await locator.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        const x = rect.left + (rect.width / 2);
        const y = rect.top + (rect.height / 2);
        const hit = document.elementFromPoint(x, y);

        return {
            x,
            y,
            label: hit?.getAttribute?.('aria-label') ?? '',
            className: hit?.className ?? '',
            tagName: hit?.tagName ?? '',
            text: hit?.textContent?.trim?.() ?? '',
            isSelf: hit === element || element.contains(hit),
        };
    });

    expect(hitTarget.isSelf, `Control center was covered: ${JSON.stringify(hitTarget)}`).toBe(true);
    await page.mouse.click(hitTarget.x, hitTarget.y);
}

async function closePromptDrawer(page) {
    await page.evaluate(async () => {
        const { setWorkspaceDrawer } = await window.__emberDeskTest.load('drawer-state');
        setWorkspaceDrawer('left-nav-panel', { open: false, pinned: false });
    });
    await expect(page.locator('#left-nav-panel')).toHaveClass(/closedDrawer/);
}

async function openChatOptionsForDeletion(page) {
    await closePromptDrawer(page);
    await page.locator('#left-nav-panel').evaluate(async panel => {
        await Promise.allSettled(panel.getAnimations().map(animation => animation.finished));
    });
    const trigger = page.locator('#send_form').getByRole('button', { name: /^(Chat options|聊天选项)$/ });
    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#options')).toHaveCSS('opacity', '1');
}

test.describe('chat message rendering', () => {

    test.beforeEach(async ({ page }) => {
        // Disable background summarization before application startup, including reloads.
        // Generation is not part of these tests; never silently mock an unexpected call.
        await page.route('**/api/settings/get', async route => {
            const response = await route.fetch();
            const payload = await response.json();
            const settings = JSON.parse(payload.settings);
            settings.oai_settings.chat_memory_enabled = false;
            // The isolated seed has no canonical presets although its settings select
            // Default. Supply the actual shipped preset, not an empty regex stub.
            if (!payload.openai_setting_names.includes('Default')) {
                payload.openai_setting_names.push('Default');
                payload.openai_settings.push(fs.readFileSync(path.join(repoRoot, 'default/content/presets/openai/Default.json'), 'utf8'));
            }
            await route.fulfill({ response, json: { ...payload, settings: JSON.stringify(settings) } });
        });
        const unexpectedGeneration = [];
        await page.route('**/api/backends/chat-completions/generate', async route => {
            unexpectedGeneration.push(route.request().url());
            await route.abort();
        });
        page.__unexpectedGeneration = unexpectedGeneration;
    });

    test.afterEach(async ({ page }) => {
        expect(page.__unexpectedGeneration, 'message rendering must not invoke generation').toEqual([]);
    });

    test('renders seeded stored chat messages through the real app DOM', async ({ page }, testInfo) => {
        expect(fs.existsSync(seededChatPath())).toBe(true);
        const longChat = buildLongChatFixture(seededChatPath(), 230);

        const seededMessages = getChatMessages(seededChatPath());
        const userMessageIndex = seededMessages.findIndex(message => message.is_user);
        const characterMessageIndex = seededMessages.findIndex(message => !message.is_user && !message.is_system);

        expect(userMessageIndex).toBeGreaterThanOrEqual(0);
        expect(characterMessageIndex).toBeGreaterThanOrEqual(0);

        const consoleErrors = createConsoleErrorCollector(page);

        // Rendering stored messages does not exercise model-generated memory summaries.
        const firstMessageVisibleMs = await prepareChat(page, {
            chatName: seededChatName, measureFirst: seededMessages[0].mes, disableMemory: true,
            seed: { name: longChatName, chat: longChat },
        });
        testInfo.annotations.push({
            type: 'first-message-visible-ms',
            description: firstMessageVisibleMs.toFixed(1),
        });
        if (firstMessageVisibleMs > 1000) {
            testInfo.annotations.push({
                type: 'warning',
                description: `First stored chat message became visible after ${firstMessageVisibleMs.toFixed(1)}ms.`,
            });
        }

        const renderedMessages = page.locator('#chat .mes[mesid]');
        await expect(renderedMessages).toHaveCount(seededMessages.length);
        await expectMainChatMessageListHostState(page, seededMessages.length);
        await expect(renderedMessages.first().locator('.mes_text')).toBeVisible();
        await expect(page.locator('#chat .mes.last_mes')).toHaveCount(1);
        await expect(renderedMessages.last()).toHaveClass(/last_mes/);

        await expect(page.locator('#chat .mes[is_user="true"][mesid]').first()).toBeVisible();
        await expect(page.locator('#chat .mes[is_user="false"][is_system="false"][mesid]').first()).toBeVisible();
        await expectMessageTextMatches(page, userMessageIndex, seededMessages[userMessageIndex].mes);
        await expectMessageTextMatches(page, characterMessageIndex, seededMessages[characterMessageIndex].mes);

        const sampleRow = page.locator(`#chat .mes[mesid="${characterMessageIndex}"]`);
        await expect(sampleRow).toHaveAttribute('is_user', 'false');
        await expect(sampleRow).toHaveAttribute('is_system', 'false');
        await expect(sampleRow.locator('.mes_block')).toHaveCount(1);
        await expect(sampleRow.locator('.mes_buttons')).toHaveCount(1);
        await expect(sampleRow.locator('.mes_reasoning_details')).toHaveCount(1);
        await expect(sampleRow.locator('.mes_reasoning')).toHaveCount(1);
        await expect(sampleRow.locator('.mes_media_wrapper')).toHaveCount(1);
        await expect(sampleRow.locator('.mes_file_wrapper')).toHaveCount(1);
        await expectReactMessageRowState(page, characterMessageIndex, true);
        await expectReactRichBodyState(page, characterMessageIndex);
        const textAlign = await sampleRow.locator('.mes_text').evaluate(element => getComputedStyle(element).textAlign);
        expect(textAlign).not.toBe('center');

        const messageTextParentId = await sampleRow.locator('.mes_block .mes_text').evaluate(element => {
            return element.closest('.mes')?.getAttribute('mesid');
        });
        expect(messageTextParentId).toBe(String(characterMessageIndex));

        const actionRow = renderedMessages.last();
        await actionRow.hover();
        const messageActionsButton = actionRow.getByRole('button', { name: '消息操作' });
        await expect(messageActionsButton).toBeVisible();
        await expect(actionRow.getByRole('button', { name: '编辑' })).toBeVisible();
        // Focus+assert must be atomic: React row re-renders can replace this
        // legacy-injected button between the two calls, so re-focus each poll.
        await expect.poll(async () => messageActionsButton.evaluate(element => {
            element.focus();
            return document.activeElement === element;
        })).toBe(true);
        const actionButtonBox = await messageActionsButton.boundingBox();
        expect(actionButtonBox?.width ?? 0).toBeGreaterThanOrEqual(16);
        expect(actionButtonBox?.height ?? 0).toBeGreaterThanOrEqual(16);
        const messageTextBox = await actionRow.locator('.mes_text').boundingBox();
        expect(actionButtonBox).not.toBeNull();
        expect(messageTextBox).not.toBeNull();
        const overlapsMessageText = actionButtonBox.x < messageTextBox.x + messageTextBox.width
            && actionButtonBox.x + actionButtonBox.width > messageTextBox.x
            && actionButtonBox.y < messageTextBox.y + messageTextBox.height
            && actionButtonBox.y + actionButtonBox.height > messageTextBox.y;
        expect(overlapsMessageText).toBe(false);
        await messageActionsButton.click();
        await expect(actionRow.getByRole('button', { name: '复制' })).toBeVisible();

        const longMessages = longChat.slice(1);
        await openCharacterChat(page, longChatName);

        const showMoreMessagesButton = page.locator('#show_more_messages');
        await expect(showMoreMessagesButton).toBeVisible();
        await expectMainChatMessageListHostState(page, fixedChatTruncation);
        await expectReactMessageRowState(page, longMessages.length - 1, true);
        await expectReactRichBodyState(page, longMessages.length - 1);
        await expectMessageTextMatches(page, longMessages.length - 1, longMessages.at(-1).mes);

        const expectedFirstVisibleLongMessageId = longMessages.length - fixedChatTruncation;
        await page.locator('#chat').evaluate(el => { el.scrollTop = 0; });
        await expect(page.locator(`#chat .mes[mesid="${expectedFirstVisibleLongMessageId}"]`)).toBeVisible();
        const firstRenderedLongMessageId = await page.locator('#chat .mes[mesid]').first().getAttribute('mesid');
        expect(Number(firstRenderedLongMessageId)).toBe(expectedFirstVisibleLongMessageId);

        const firstRenderedLongMessageIndex = Number(firstRenderedLongMessageId);
        await expectMessageTextMatches(page, firstRenderedLongMessageIndex, longMessages[firstRenderedLongMessageIndex].mes);

        await showMoreMessagesButton.scrollIntoViewIfNeeded();
        await expect(showMoreMessagesButton).toBeVisible();
        const previousFirst = page.locator(`#chat .mes[mesid="${expectedFirstVisibleLongMessageId}"]`);
        const readingTop = await previousFirst.evaluate(row => row.getBoundingClientRect().top);
        const expectedFirstLoadedMessageIndex = longMessages.length - (fixedChatTruncation * 2);

        await page.evaluate(async () => {
            const script = await window.__emberDeskTest.load('main-chat-runtime');
            await script.showMoreMessages();
        });
        await expectMainChatMessageListHostState(page, fixedChatTruncation * 2);
        await expect.poll(async () => Math.abs(await previousFirst.evaluate(row => row.getBoundingClientRect().top) - readingTop)).toBeLessThanOrEqual(2);
        await page.locator('#chat').evaluate(el => { el.scrollTop = 0; });
        await expect(page.locator(`#chat .mes[mesid="${expectedFirstLoadedMessageIndex}"]`)).toBeVisible();
        await expectReactMessageRowState(page, expectedFirstLoadedMessageIndex, true);
        await expectReactRichBodyState(page, expectedFirstLoadedMessageIndex);
        await expect(page.locator('#jump_to_latest_message')).toHaveCount(0);

        const loadedMessageIds = await page.evaluate(async () => {
            const { getMainChatSnapshot } = await window.__emberDeskTest.load('chat-state');
            return getMainChatSnapshot().window.visibleMessageIds.map(Number);
        });
        const sortedLoadedMessageIds = [...loadedMessageIds].sort((left, right) => left - right);
        expect(sortedLoadedMessageIds[0]).toBe(expectedFirstLoadedMessageIndex);
        expect(sortedLoadedMessageIds.at(-1)).toBe(longMessages.length - 1);
        expect(loadedMessageIds).toContain(firstRenderedLongMessageIndex);

        await expect(showMoreMessagesButton).toBeVisible();
        await expectMessageTextMatches(page, expectedFirstLoadedMessageIndex, longMessages[expectedFirstLoadedMessageIndex].mes);

        const latestLongMessageRow = page.locator(`#chat .mes[mesid="${longMessages.length - 1}"]`);
        await expect(latestLongMessageRow).toHaveCount(1);
        await page.locator('#chat').evaluate(el => { el.scrollTop = el.scrollHeight; });
        await expect(latestLongMessageRow).toBeVisible();
        await expectMessageTextMatches(page, longMessages.length - 1, longMessages.at(-1).mes);
        await expectMainChatMessageListHostState(page, fixedChatTruncation * 2);

        await openCharacterChat(page, seededChatName);
        await expect(page.locator('#chat .mes[mesid]')).toHaveCount(seededMessages.length);
        expect(getUnexpectedConsoleErrors(consoleErrors)).toEqual([]);
    });

    test('keeps React-owned message actions and edit lifecycle visible', async ({ page }) => {
        expect(fs.existsSync(seededChatPath())).toBe(true);

        const seededMessages = getChatMessages(seededChatPath());
        const assistantMessageIndex = seededMessages.findIndex(message => !message.is_user && !message.is_system);

        expect(assistantMessageIndex).toBeGreaterThanOrEqual(0);

        const consoleErrors = createConsoleErrorCollector(page);

        await grantClipboardPermissions(page);
        await prepareChat(page, { chatName: seededChatName, measureFirst: seededMessages[0].mes });
        await setConfirmMessageDelete(page);

        const assistantRow = page.locator(`#chat .mes[mesid="${assistantMessageIndex}"]`);
        await expect(assistantRow).toBeVisible();

        await closePromptDrawer(page);
        await expectReactMessageRowState(page, assistantMessageIndex, true);
        await expectReactMessageActionState(page, assistantMessageIndex, {
            expanded: false,
            availableIncludes: ['extraMesButtonsHint', 'mes_copy', 'mes_edit', 'mes_edit_delete'],
            highFrequencyIncludes: ['extraMesButtonsHint', 'mes_copy', 'mes_edit'],
            secondaryIncludes: ['mes_translate'],
            dangerIncludes: ['mes_edit_delete'],
        });

        const messageActionsButton = assistantRow.getByRole('button', { name: '消息操作' });
        await expect(messageActionsButton).toBeVisible();
        await clickControlAtCenter(page, messageActionsButton);
        await expectReactMessageActionState(page, assistantMessageIndex, {
            expanded: true,
            availableIncludes: ['extraMesButtonsHint', 'mes_copy', 'mes_edit', 'mes_edit_delete'],
            highFrequencyIncludes: ['extraMesButtonsHint', 'mes_copy', 'mes_edit'],
            secondaryIncludes: ['mes_translate'],
            dangerIncludes: ['mes_edit_delete'],
        });

        await page.locator('#send_textarea_hint').click();
        await expect(assistantRow.locator('.extraMesButtons')).not.toHaveClass(/\bvisible\b/);
        await clickControlAtCenter(page, messageActionsButton);

        const copyButton = assistantRow.getByRole('button', { name: '复制' });
        await expect(copyButton).toBeVisible();
        await clickControlAtCenter(page, copyButton);
        await expectClipboardText(page, seededMessages[assistantMessageIndex].mes);

        const editButton = assistantRow.getByRole('button', { name: '编辑' });
        await expect(editButton).toBeVisible();
        await clickControlAtCenter(page, editButton);

        const editTextarea = assistantRow.locator('.edit_textarea');
        await expect(editTextarea).toBeVisible();
        await expect(editTextarea).toHaveValue(seededMessages[assistantMessageIndex].mes);
        // React remains sole row owner during edit with a data-owned draft.
        await expectReactMessageRowState(page, assistantMessageIndex, true);
        await expect(assistantRow).toHaveAttribute('data-main-chat-message-row-state', 'editing');

        const renderedMessageCount = await page.locator('#chat .mes[mesid]').count();
        await clickControlAtCenter(page, assistantRow.getByRole('button', { name: '删除此消息' }));
        const deleteDialog = page.getByRole('dialog').filter({ hasText: '确定删除这条消息吗？' });
        await expect(deleteDialog).toBeVisible();
        await expect(deleteDialog.getByRole('button', { name: '删除消息' })).toBeVisible();
        await expect(page.locator('#chat .mes[mesid]')).toHaveCount(renderedMessageCount);
        await deleteDialog.getByRole('button', { name: '取消' }).click();
        await expect(deleteDialog).toHaveCount(0);

        await assistantRow.locator('.mes_edit_cancel').evaluate(element => element.click());
        await expect(editTextarea).toHaveCount(0);
        await expectReactMessageRowState(page, assistantMessageIndex, true);
        await expect(assistantRow.locator('.mes_text')).toContainText(normalizeMessageText(seededMessages[assistantMessageIndex].mes));
        expect(getUnexpectedConsoleErrors(consoleErrors)).toEqual([]);
    });

    test('keeps caret position while editing text in a React-owned message row', async ({ page }) => {
        test.skip(!reactMainChatMessageListEnabled, 'caret regression only exists on React-owned rows');

        expect(fs.existsSync(seededChatPath())).toBe(true);

        const seededMessages = getChatMessages(seededChatPath());
        const assistantMessageIndex = seededMessages.findIndex(message => !message.is_user && !message.is_system);

        expect(assistantMessageIndex).toBeGreaterThanOrEqual(0);

        await prepareChat(page, { chatName: seededChatName, measureFirst: seededMessages[0].mes });

        const assistantRow = page.locator(`#chat .mes[mesid="${assistantMessageIndex}"]`);
        await expect(assistantRow).toBeVisible();

        const messageActionsButton = assistantRow.getByRole('button', { name: '消息操作' });
        await expect(messageActionsButton).toBeVisible();
        await clickControlAtCenter(page, messageActionsButton);
        const editButton = assistantRow.getByRole('button', { name: '编辑' });
        await expect(editButton).toBeVisible();
        await clickControlAtCenter(page, editButton);

        const editTextarea = assistantRow.locator('.edit_textarea');
        await expect(editTextarea).toBeVisible();

        const originalValue = await editTextarea.inputValue();
        const caretPosition = Math.min(5, originalValue.length);
        await editTextarea.evaluate((element, position) => {
            element.focus();
            element.setSelectionRange(position, position);
        }, caretPosition);

        await page.keyboard.press('Backspace');
        // Inspect the refreshed row, not the browser's synchronous edit.
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        expect(await editTextarea.evaluate(element => ({
            selectionStart: element.selectionStart,
            selectionEnd: element.selectionEnd,
            value: element.value,
            focused: document.activeElement === element,
        }))).toEqual({
            focused: true,
            value: originalValue.slice(0, caretPosition - 1) + originalValue.slice(caretPosition),
            // Caret must sit where the character was removed, not jump to the end.
            selectionStart: caretPosition - 1,
            selectionEnd: caretPosition - 1,
        });
    });

    test('keeps delete mode working on React-owned message rows', async ({ page }) => {
        test.skip(!reactMainChatMessageListEnabled, 'delete-mode regression only exists on React-owned rows');

        expect(fs.existsSync(seededChatPath())).toBe(true);

        const seededMessages = getChatMessages(seededChatPath());
        const assistantMessageIndex = seededMessages.findIndex(message => !message.is_user && !message.is_system);

        expect(assistantMessageIndex).toBeGreaterThanOrEqual(0);

        const consoleErrors = createConsoleErrorCollector(page);

        // Delete-mode selection is independent of background model summaries.
        await prepareChat(page, { chatName: seededChatName, measureFirst: seededMessages[0].mes, disableMemory: true, online: true });
        await setConfirmMessageDelete(page);

        const assistantRow = page.locator(`#chat .mes[mesid="${assistantMessageIndex}"]`);
        await expect(assistantRow).toBeVisible();
        await expectReactMessageRowState(page, assistantMessageIndex, true);

        await openChatOptionsForDeletion(page);
        await page.locator('#options').getByRole('button', { name: '删除消息' }).click();
        await expect(page.locator('#dialogue_del_mes')).toBeVisible();
        await expect(page.locator('#dialogue_del_mes_ok')).toBeDisabled();
        await expect(page.locator('#dialogue_del_mes_summary')).toContainText(/Select a message|选择一条消息/);

        const enteredDeleteModeState = await readDeleteModeRowState(page, assistantMessageIndex);
        expect(enteredDeleteModeState).toMatchObject({
            rowPresent: true,
            selected: false,
            checkboxVisible: true,
            checkboxChecked: false,
            checkboxShellVisible: false,
        });

        await assistantRow.click();
        await expect(page.locator('#dialogue_del_mes_ok')).toBeEnabled();
        await expect(page.locator('#dialogue_del_mes_summary')).toContainText(new RegExp(`Delete ${seededMessages.length - assistantMessageIndex} messages|删除 ${seededMessages.length - assistantMessageIndex} 条消息`));

        const selectedDeleteModeState = await readDeleteModeRowState(page, assistantMessageIndex);
        expect(selectedDeleteModeState).toMatchObject({
            rowPresent: true,
            selected: true,
            checkboxVisible: true,
            checkboxChecked: true,
            checkboxShellVisible: false,
        });

        await page.locator('#dialogue_del_mes_cancel').click();
        await expect(page.locator('#dialogue_del_mes')).toBeHidden();
        await expect(page.locator('#send_textarea')).toBeFocused();

        const exitedDeleteModeState = await readDeleteModeRowState(page, assistantMessageIndex);
        expect(exitedDeleteModeState).toMatchObject({
            rowPresent: true,
            selected: false,
            checkboxVisible: false,
            checkboxChecked: false,
            checkboxShellVisible: true,
        });

        await page.getByRole('button', { name: /^(Chat options|聊天选项)$/ }).click();
        await page.getByRole('button', { name: '删除消息' }).click();
        await expect(page.locator('#send_form')).toBeHidden();
        await assistantRow.click();
        await expect(page.locator('#dialogue_del_mes_ok')).toBeEnabled();
        await page.keyboard.press('Escape');
        await expect(page.locator('#dialogue_del_mes')).toBeHidden();
        await expect(page.locator('#send_textarea')).toBeFocused();
        expect(await page.evaluate(async () => (await window.__emberDeskTest.load('st-context')).getContext().chat.length)).toBe(seededMessages.length);
        expect(getUnexpectedConsoleErrors(consoleErrors)).toEqual([]);
    });

    test('stale row callbacks target the moved message while save is pending', async ({ page }) => {
        const name = 'Slow Move Message Proof';
        const errors = createConsoleErrorCollector(page);
        await prepareChat(page, { chatName: name, seed: { name, chat: buildLongChatFixture(seededChatPath(), 20) } });
        await page.evaluate(async () => { const { getContext } = await window.__emberDeskTest.load('st-context'); window.moveOriginal = getContext().chat[5]; });
        const source = page.locator('#chat .mes[mesid="5"]');
        await source.locator('.mes_edit').evaluate(element => element.click());
        await source.locator('.edit_textarea').fill('slow move draft');
        // A non-reset metadata update is still the same loaded chat session.
        await page.evaluate(async () => (await window.__emberDeskTest.load('st-context')).getContext().updateChatMetadata({ uid_test_marker: true }, false));
        let release;
        const gate = new Promise(resolve => { release = resolve; });
        let saveStarted;
        const started = new Promise(resolve => { saveStarted = resolve; });
        await page.route('**/api/chats/save', async route => { saveStarted(); await gate; await route.continue(); });
        try {
            await source.evaluate(row => {
                row.querySelector('.mes_edit_up').click();
                row.querySelector('.mes_edit_done').click();
            });
            await started;
            // Both events used the same pre-refresh row while persistence was gated.
            const result = await page.evaluate(async () => {
                const { getContext } = await window.__emberDeskTest.load('st-context');
                const chat = getContext().chat;
                return { moved: chat[4] === window.moveOriginal, movedText: chat[4].mes, neighborText: chat[5].mes };
            });
            expect(result).toEqual({ moved: true, movedText: 'slow move draft', neighborText: 'Long rendering proof message 005 from user.' });
        } finally {
            release();
            await page.unrouteAll({ behavior: 'wait' });
        }
        expect(getUnexpectedConsoleErrors(errors)).toEqual([]);
    });

    test('moving a message keeps its draft and object identity with the moved row', async ({ page }) => {
        const name = 'Move Message Draft Proof';
        const errors = createConsoleErrorCollector(page);
        const pageErrors = [];
        page.on('pageerror', error => pageErrors.push(error.message));
        await prepareChat(page, { chatName: name, seed: { name, chat: buildLongChatFixture(seededChatPath(), 20) } });
        await page.evaluate(async () => { const { getContext } = await window.__emberDeskTest.load('st-context'); window.moveOriginal = getContext().chat[5]; });
        const source = page.locator('#chat .mes[mesid="5"]');
        await source.locator('.mes_edit').evaluate(element => element.click());
        await source.locator('.edit_textarea').fill('draft follows message');
        await source.locator('.mes_edit_up').evaluate(element => element.click());
        const moved = page.locator('#chat .mes[mesid="4"]');
        await expect(moved.locator('.edit_textarea')).toHaveValue('draft follows message');
        expect(await page.evaluate(async () => (await window.__emberDeskTest.load('st-context')).getContext().chat[4] === window.moveOriginal)).toBe(true);
        await expect(page.locator('#chat .mes[mesid="5"] .mes_text')).toContainText('message 005');
        const saved = page.waitForResponse(response => response.url().includes('/api/chats/save') && response.request().method() === 'POST' && response.ok() && (response.request().postData() ?? '').includes('draft follows message'));
        await moved.locator('.mes_edit_done').evaluate(element => element.click());
        await expect(moved.locator('.mes_text')).toContainText('draft follows message');
        await saved;
        await page.reload();
        await reopenPreparedChat(page, name);
        await expect(page.locator('#chat .mes[mesid="4"] .mes_text')).toContainText('draft follows message');
        await expect(page.locator('#chat .mes[mesid="5"] .mes_text')).toContainText('message 005');
        expect(getUnexpectedConsoleErrors(errors)).toEqual([]);
        expect(pageErrors).toEqual([]);
    });

    test('deletes a message range through the React owner and persists it', async ({ page }) => {
        const chatName = 'Dev Character 001 Bulk Delete Proof';
        const fixture = buildLongChatFixture(seededChatPath(), 20);
        const errors = createConsoleErrorCollector(page);
        const pageErrors = [];
        page.on('pageerror', error => pageErrors.push(error.message));
        await prepareChat(page, { chatName, disableMemory: true, seed: { name: chatName, chat: fixture } });
        const retainedRow = page.locator('#chat .mes[mesid="3"]');
        await page.evaluate(async () => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            const context = getContext();
            window.bulkDeleteEvents = [];
            context.eventSource.on(context.eventTypes.MESSAGE_DELETED, count => {
                window.bulkDeleteEvents.push({ count });
            });
        });
        await openChatOptionsForDeletion(page);
        await page.locator('#options').getByRole('button', { name: '删除消息' }).click();
        await expect(page.locator('#chat .mes[mesid="10"] .del_checkbox')).toBeVisible();
        await retainedRow.locator('.mes_edit').evaluate(element => element.click());
        await retainedRow.locator('.edit_textarea').fill('unsaved retained draft');
        await page.locator('#chat .mes[mesid="10"]').evaluate(row => row.click());
        await page.locator('#dialogue_del_mes_ok').click();
        await expect(page.locator('#dialogue_del_mes')).toBeHidden();
        await expect(page.locator('#chat .mes[mesid="9"]')).toBeVisible();
        await expect(page.locator('#chat .mes[mesid="10"]')).toHaveCount(0);
        await expect(retainedRow.locator('.edit_textarea')).toHaveValue('unsaved retained draft');
        expect(await page.evaluate(() => window.bulkDeleteEvents)).toEqual([{ count: 10 }]);
        await expect.poll(() => page.evaluate(() => {
            const chat = document.querySelector('#chat');
            return chat.scrollHeight - chat.clientHeight - chat.scrollTop;
        })).toBeLessThanOrEqual(2);
        await page.reload();
        await reopenPreparedChat(page, chatName);
        await expect(page.locator('#chat .mes[mesid="9"]')).toBeVisible();
        await expect(page.locator('#chat .mes[mesid="10"]')).toHaveCount(0);
        expect(getUnexpectedConsoleErrors(errors)).toEqual([]);
        expect(pageErrors).toEqual([]);
    });

    test('does not refresh or scroll a new chat when deletion event switches chats', async ({ page }) => {
        const source = 'Bulk Delete Switch Source';
        const target = 'Bulk Delete Switch Target';
        const fixture = buildLongChatFixture(seededChatPath(), 30);
        await prepareChat(page, { chatName: source, disableMemory: true, seed: [{ name: source, chat: fixture }, { name: target, chat: fixture }] });
        await page.evaluate(async targetName => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            const context = getContext();
            context.eventSource.on(context.eventTypes.MESSAGE_DELETED, async () => {
                await context.openCharacterChat(targetName);
                document.querySelector('#chat .mes[mesid="3"] .mes_edit').click();
                await new Promise(resolve => setTimeout(resolve, 150));
                const editor = document.querySelector('#chat .mes[mesid="3"] .edit_textarea');
                Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(editor, 'new chat draft');
                editor.dispatchEvent(new Event('input', { bubbles: true }));
                document.querySelector('#chat').scrollTop = 0;
            });
        }, target);
        await page.getByRole('button', { name: /Chat options|聊天选项/ }).click();
        await page.getByRole('button', { name: '删除消息' }).click();
        await expect(page.locator('#chat .mes[mesid="10"] .del_checkbox')).toBeVisible();
        await page.locator('#chat .mes[mesid="10"]').evaluate(row => row.click());
        await page.locator('#dialogue_del_mes_ok').click();
        await expect(page.locator('#dialogue_del_mes')).toBeHidden();
        await expect(page.locator('#chat .mes[mesid="3"] .edit_textarea')).toHaveValue('new chat draft');
        await expectChatScrollTopAfterFrames(page);
    });

    test('bulk deletion keeps a new message draft created during the deletion event', async ({ page }) => {
        const name = 'Bulk Delete Concurrent Append';
        await prepareChat(page, { chatName: name, disableMemory: true, seed: { name, chat: buildLongChatFixture(seededChatPath(), 20) } });
        await page.evaluate(async () => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            const context = getContext();
            context.eventSource.on(context.eventTypes.MESSAGE_DELETED, async () => {
                const message = { name: 'User', is_user: true, mes: 'new message', send_date: new Date().toISOString() };
                context.chat.push(message);
                context.addOneMessage(message, { scroll: false });
                await new Promise(resolve => setTimeout(resolve, 200));
                document.querySelector('#chat .mes[mesid="10"] .mes_edit').click();
                await new Promise(resolve => setTimeout(resolve, 100));
                const editor = document.querySelector('#chat .mes[mesid="10"] .edit_textarea');
                Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(editor, 'new message draft');
                editor.dispatchEvent(new Event('input', { bubbles: true }));
                await new Promise(resolve => setTimeout(resolve, 100));
            });
        });
        await openChatOptionsForDeletion(page);
        await page.locator('#options').getByRole('button', { name: '删除消息' }).click();
        await expect(page.locator('#chat .mes[mesid="10"] .del_checkbox')).toBeVisible();
        await page.locator('#chat .mes[mesid="10"]').evaluate(row => row.click());
        await page.locator('#dialogue_del_mes_ok').click();
        await expect(page.locator('#dialogue_del_mes')).toBeHidden();
        await expect(page.locator('#chat .mes[mesid="10"] .edit_textarea')).toHaveValue('new message draft');
    });

    test('bulk deletion does not scroll a reopened instance of the same chat', async ({ page }) => {
        const source = 'Bulk Delete Reopen Source';
        const target = 'Bulk Delete Reopen Target';
        await prepareChat(page, { chatName: source, disableMemory: true, seed: [{ name: source, chat: buildLongChatFixture(seededChatPath(), 30) }, { name: target, chat: buildLongChatFixture(seededChatPath(), 30) }] });
        await page.evaluate(async ({ source, target }) => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            const context = getContext();
            context.eventSource.on(context.eventTypes.MESSAGE_DELETED, async () => {
                await context.openCharacterChat(target);
                await context.openCharacterChat(source);
                await new Promise(resolve => setTimeout(resolve, 200));
                document.querySelector('#chat').scrollTop = 0;
                window.bulkReopenComplete = true;
            });
        }, { source, target });
        await openChatOptionsForDeletion(page);
        await page.locator('#options').getByRole('button', { name: '删除消息' }).click();
        await expect(page.locator('#chat .mes[mesid="10"] .del_checkbox')).toBeVisible();
        await page.locator('#chat .mes[mesid="10"]').evaluate(row => row.click());
        await page.locator('#dialogue_del_mes_ok').click();
        await expect.poll(() => page.evaluate(() => window.bulkReopenComplete)).toBe(true);
        await expect(page.locator('#dialogue_del_mes')).toBeHidden();
        await expectChatScrollTopAfterFrames(page);
    });

    test('bulk deletion preserves an expanded long chat window and its draft', async ({ page }) => {
        test.slow(); // Mount and update all 130 message rows, including the expanded history.
        const name = 'Bulk Delete Long Window';
        await prepareChat(page, { chatName: name, disableMemory: true, seed: { name, chat: buildLongChatFixture(seededChatPath(), 130) } });
        await page.locator('#show_more_messages').evaluate(element => element.click());
        await expect(page.locator('#chat .mes[mesid="3"]')).toBeVisible();
        await expect(page.locator('#show_more_messages')).toHaveCount(0);
        await openChatOptionsForDeletion(page);
        await page.locator('#options').getByRole('button', { name: '删除消息' }).click();
        await expect(page.locator('#chat .mes[mesid="120"] .del_checkbox')).toBeVisible({ timeout: 15000 });
        await page.locator('#chat .mes[mesid="3"] .mes_edit').evaluate(element => element.click());
        await page.locator('#chat .mes[mesid="3"] .edit_textarea').fill('old message draft');
        await page.locator('#chat .mes[mesid="120"]').evaluate(row => row.click());
        await page.locator('#dialogue_del_mes_ok').click();
        await expect(page.locator('#dialogue_del_mes')).toBeHidden();
        await expect(page.locator('#chat .mes[mesid="3"] .edit_textarea')).toHaveValue('old message draft');
    });
    test('restores per-chat reading position when switching back to a long chat', async ({ page }) => {
        test.skip(!reactMainChatMessageListEnabled, 'scroll restore is only required behind the React main-chat flag');

        expect(fs.existsSync(seededChatPath())).toBe(true);
        const longChat = buildLongChatFixture(seededChatPath(), 230);

        const seededMessages = getChatMessages(seededChatPath());
        const longMessages = longChat.slice(1);
        const consoleErrors = createConsoleErrorCollector(page);
        const seededVisibleMessageCount = Math.min(seededMessages.length, fixedChatTruncation);

        await prepareChat(page, { chatName: seededChatName, seed: { name: longChatName, chat: longChat } });
        await expect(page.locator('#chat .mes[mesid]')).toHaveCount(seededVisibleMessageCount);
        await openCharacterChat(page, longChatName);

        await expectMainChatMessageListHostState(page, fixedChatTruncation);

        const anchorMessageId = longMessages.length - Math.ceil(fixedChatTruncation / 2);
        const anchorRow = page.locator(`#chat .mes[mesid="${anchorMessageId}"]`);
        const anchorTopBeforeSwitch = await positionMessageRowNearViewportTop(page, anchorMessageId);

        await openCharacterChat(page, seededChatName);
        await expect(page.locator('#chat .mes[mesid]')).toHaveCount(seededVisibleMessageCount);

        await openCharacterChat(page, longChatName);
        await expect(page.locator(`#chat .mes[mesid="${anchorMessageId}"]`)).toBeVisible();

        await expect.poll(async () => {
            const anchorTopAfterSwitch = await anchorRow.evaluate(async (element) => {
                await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
                return element.getBoundingClientRect().top;
            });

            return Math.abs(anchorTopAfterSwitch - anchorTopBeforeSwitch);
        }).toBeLessThanOrEqual(12);
        await expect(page.locator('#jump_to_latest_message')).toHaveCount(0);
        expect(getUnexpectedConsoleErrors(consoleErrors)).toEqual([]);
    });

    test('keeps long-chat load-more reachable on mobile viewports', async ({ page }) => {
        expect(fs.existsSync(seededChatPath())).toBe(true);
        const longChat = buildLongChatFixture(seededChatPath(), 330);
        const longMessages = longChat.slice(1);

        const consoleErrors = createConsoleErrorCollector(page);
        await prepareChat(page, { online: true, seed: { name: mobileLongChatName, chat: longChat } });

        for (const viewport of mobileViewports) {
            await page.setViewportSize({ width: viewport.width, height: viewport.height });
            await page.evaluate(async (chatName) => {
                const { getContext } = await window.__emberDeskTest.load('st-context');
                const context = getContext();
                await context.openCharacterChat(chatName);
            }, mobileLongChatName);

            const composer = page.getByRole('textbox', { name: /^(Chat message|聊天消息)$/ });
            await expect(composer, `${viewport.name} composer`).toBeVisible();
            await composer.focus();
            await expect(composer, `${viewport.name} composer focus`).toBeFocused();
            await expect(page.locator('#show_more_messages'), `${viewport.name} load more`).toBeVisible();

            const loadedBeforeLoadMore = await page.evaluate(async () => {
                const { getMainChatSnapshot } = await window.__emberDeskTest.load('chat-state');
                return getMainChatSnapshot().window.visibleMessageIds.length;
            });
            await page.locator('#show_more_messages').evaluate(element => element.click());
            const expectedRenderedCount = Math.min(loadedBeforeLoadMore + fixedChatTruncation, longMessages.length);
            await expectMainChatMessageListHostState(page, expectedRenderedCount);
            await expect(page.locator('#jump_to_latest_message'), `${viewport.name} jump to latest removed`).toHaveCount(0);
            await expect(page.locator('#show_more_messages'), `${viewport.name} load more remains`).toBeVisible();

            const loadMoreGeometry = await page.evaluate(() => {
                const loadMore = document.querySelector('#show_more_messages');
                const composerForm = document.querySelector('#send_form');

                if (!loadMore || !composerForm) {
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
            expect(loadMoreGeometry.bodyScrollWidth).toBeLessThanOrEqual(loadMoreGeometry.viewportWidth + 1);
            expect(loadMoreGeometry.overlapsComposer).toBe(false);
            expect(loadMoreGeometry.loadMoreHeight).toBeGreaterThanOrEqual(32);

            const latestLongMessageRow = page.locator(`#chat .mes[mesid="${longMessages.length - 1}"]`);
            await latestLongMessageRow.scrollIntoViewIfNeeded();
            await expect(latestLongMessageRow, `${viewport.name} latest row`).toBeVisible();
            await expectMessageTextMatches(page, longMessages.length - 1, longMessages.at(-1).mes);
            const messageActions = latestLongMessageRow.getByRole('button', { name: '消息操作' });
            await expect(messageActions, `${viewport.name} message actions`).toBeVisible();
            const actionButtonBox = await messageActions.boundingBox();
            const messageTextBox = await latestLongMessageRow.locator('.mes_text').boundingBox();
            expect(actionButtonBox, `${viewport.name} action button box`).not.toBeNull();
            expect(messageTextBox, `${viewport.name} message text box`).not.toBeNull();
            const overlapsMessageText = actionButtonBox.x < messageTextBox.x + messageTextBox.width
                && actionButtonBox.x + actionButtonBox.width > messageTextBox.x
                && actionButtonBox.y < messageTextBox.y + messageTextBox.height
                && actionButtonBox.y + actionButtonBox.height > messageTextBox.y;
            expect(overlapsMessageText, `${viewport.name} action overlap`).toBe(false);
            await page.evaluate(async () => {
                const { setWorkspaceDrawer } = await window.__emberDeskTest.load('drawer-state');
                for (const id of ['left-nav-panel', 'right-nav-panel']) setWorkspaceDrawer(id, { open: false, pinned: false });
            });
            await messageActions.click();
            await expect(latestLongMessageRow.getByRole('button', { name: '复制' }), `${viewport.name} copy action`).toBeVisible();
            await messageActions.press('Escape');
            await expect(latestLongMessageRow.getByRole('button', { name: '复制' })).toBeHidden();
        }

        expect(getUnexpectedConsoleErrors(consoleErrors)).toEqual([]);
    });
});
