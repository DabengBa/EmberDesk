import { createIsolatedServerTest, expect } from './helpers/isolated-e2e-server.js';
const test = createIsolatedServerTest({ seedProfile: 'small' });
import { testSetup } from './frontend/frontent-test-utils.js';

test.describe('chat message layout', () => {
    async function openSeededChat(page, chatName = 'Dev Character 001 Session 01') {
        await testSetup.awaitST({ page });
        await page.evaluate(async name => {
            const { getContext } = await import('/scripts/st-context.js');
            const context = getContext();
            context.chatCompletionSettings.chat_memory_enabled = false;
            await context.selectCharacterById(context.characters.findIndex(character => character.name === 'Dev Character 001'));
            await context.openCharacterChat(name);
        }, chatName);
        await expect(page.locator('#chat')).toHaveAttribute('data-react-main-chat-owner', 'react');
    }

    test('React message mobile geometry follows the native last-message class', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await openSeededChat(page);
        const row = page.locator('#chat .mes[mesid]').first();
        const avatar = row.locator('.mesAvatarWrapper');
        const sizes = await avatar.evaluate(element => {
            const row = element.closest('.mes');
            const root = getComputedStyle(element);
            const probe = document.createElement('div');
            probe.style.width = 'calc(var(--avatar-base-width) * 0.82)';
            probe.style.height = 'calc(var(--avatar-base-height) * 0.5)';
            element.append(probe);
            const result = { basis: getComputedStyle(probe).width, lastPadding: getComputedStyle(probe).height, actualBasis: root.flexBasis };
            probe.remove();
            row.classList.add('last_mes');
            result.actualPadding = getComputedStyle(element).paddingBottom;
            return result;
        });
        expect(sizes.actualBasis).toBe(sizes.basis);
        expect(sizes.actualPadding).toBe(sizes.lastPadding);
        await expect(row.locator('.mes_block')).toHaveCSS('padding-left', '5px');
        await expect(row.locator('.mes_text').first()).toHaveCSS('padding-right', '10px');
        await page.setViewportSize({ width: 1200, height: 900 });
        await expect(row.locator('.mes_block')).toHaveCSS('padding-left', '10px');
    });

    test('shipped action presentation works on mobile', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await openSeededChat(page);
        const row = page.locator('#chat .mes[mesid]').first();
        const hint = row.locator('.extraMesButtonsHint');
        await hint.scrollIntoViewIfNeeded();
        await hint.focus();
        await expect(row.locator('.mes_buttons')).toHaveCSS('opacity', '1');
        await expect(hint).toHaveCSS('z-index', '1');
        await expect(hint).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
        await hint.click();
        const copy = row.locator('.extraMesButtons .mes_copy');
        await expect(copy).toBeVisible();
        expect((await copy.boundingBox()).height).toBeGreaterThanOrEqual(36);
        await copy.hover();
        await expect(copy).toHaveCSS('opacity', '1');
    });

    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
        test(`message menu, inline editor and Chinese quotes stay readable at ${viewport.width}px`, async ({ page }) => {
            await page.setViewportSize(viewport);
            await testSetup.awaitST({ page });
            const chatName = `Message layout ${viewport.width}`;
            await testSetup.saveCharacterChat({
                page,
                characterName: 'Dev Character 001',
                avatarUrl: 'dev-character-001.png',
                fileName: chatName,
                chat: [
                    { chat_metadata: {} },
                    { name: 'User', is_user: true, is_system: false, mes: 'Original message.', send_date: Date.now() },
                ],
            });
            await openSeededChat(page, chatName);
            const row = page.locator('#chat .mes[is_user="true"][mesid]').first();
            await row.evaluate(element => element.style.setProperty('--SmartThemeBlurTintColor', 'rgb(24 22 20 / 60%)'));
            await row.locator('.extraMesButtonsHint').click();
            const menu = row.locator('.extraMesButtons.visible');
            await expect(menu.locator('.mes_media_gallery, .mes_media_list, .mes_embed, .mes_hide, .mes_unhide, .mes_pin')).toHaveCount(0);
            await expect(menu.locator('.mes_edit_delete')).toBeVisible();
            const copy = menu.locator('.mes_copy');
            const label = copy.locator('.mes_menu_label');
            await expect(label).toHaveText(/^(Copy|复制)$/);
            const [menuBox, copyBox, labelBox] = await Promise.all([menu.boundingBox(), copy.boundingBox(), label.boundingBox()]);
            expect.soft(copyBox.width).toBeGreaterThan(menuBox.width - 20);
            expect.soft(labelBox.width).toBeGreaterThan(16);
            await expect.soft(copy).toHaveCSS('border-top-width', '0px');
            const branchLabel = await menu.locator('.mes_create_branch .mes_menu_label').boundingBox();
            const labelIndent = labelBox.x - copyBox.x;
            expect.soft(Math.abs(branchLabel.x - labelBox.x)).toBeLessThan(1);
            expect.soft(labelIndent).toBeGreaterThan(20);
            expect.soft(labelIndent).toBeLessThan(36);
            expect.soft(copyBox.height).toBeGreaterThanOrEqual(30);
            const backgroundAlpha = await menu.evaluate(element => {
                const canvas = document.createElement('canvas');
                const context = canvas.getContext('2d');
                context.fillStyle = getComputedStyle(element).backgroundColor;
                context.fillRect(0, 0, 1, 1);
                return context.getImageData(0, 0, 1, 1).data[3];
            });
            expect.soft(backgroundAlpha).toBe(255);
            await page.keyboard.press('Escape');
            await expect(menu).toHaveCount(0);

            const message = '被“你家那位”四个字问得心头一跳。';
            await row.locator('.mes_edit').click();
            const editor = row.locator('#curEditTextarea');
            const original = await editor.inputValue();
            await editor.fill(message);
            await expect.soft(editor).toHaveCSS('font-family', await row.evaluate(element => getComputedStyle(element).fontFamily));
            const [editorBox, blockBox] = await Promise.all([editor.boundingBox(), row.locator('.mes_block').boundingBox()]);
            expect.soft(editorBox.width).toBeGreaterThan(blockBox.width - 25);
            const save = row.locator('.mes_edit_done');
            await expect.soft(save).toHaveCSS('border-top-width', '0px');
            await save.click();
            const quote = row.locator('.mes_text q');
            await expect(quote).toHaveText('“你家那位”');
            expect.soft(await quote.evaluate(element => getComputedStyle(element, '::before').content)).toBe('none');
            expect.soft(await quote.evaluate(element => getComputedStyle(element, '::after').content)).toBe('none');
            await row.locator('.mes_edit').click();
            await expect(editor).toHaveValue(message);
            await editor.fill(original);
            await row.locator('.mes_edit_cancel').click();
            await expect(quote).toHaveText('“你家那位”');
        });
    }

    test('live workspace composer preserves mobile and compact control layouts', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await openSeededChat(page);
        await page.evaluate(async () => (await import('/react/login/workspace/settings-runtime.js')).setOnlineStatus('Valid'));
        const form = page.locator('#send_form');
        const input = page.locator('#send_textarea');
        await expect(input).toBeVisible();
        await input.fill('Mobile workspace draft');
        await expect(input).toHaveValue('Mobile workspace draft');
        const composerSurface = await input.evaluate(element => {
            const form = element.closest('#send_form');
            const inputRect = element.getBoundingClientRect();
            const formRect = form.getBoundingClientRect();
            return {
                height: inputRect.height,
                background: getComputedStyle(element).backgroundColor,
                withinForm: inputRect.left >= formRect.left && inputRect.right <= formRect.right,
                scrollWidth: document.documentElement.scrollWidth,
            };
        });
        expect(composerSurface.height).toBeGreaterThanOrEqual(50);
        expect(composerSurface.background).toBe('rgba(0, 0, 0, 0)');
        expect(composerSurface.withinForm).toBe(true);
        expect(composerSurface.scrollWidth).toBeLessThanOrEqual(390);
        const controls = page.locator('#leftSendForm, #rightSendForm');
        await form.evaluate(element => element.classList.remove('compact'));
        for (const control of await controls.all()) {
            await expect(control).toHaveCSS('flex-wrap', 'nowrap');
        }
        const mobileForm = await form.evaluate(element => {
            document.body.classList.remove('no-blur');
            element.style.setProperty('--SmartThemeBlurStrength', '3px');
            return {
                maxWidth: getComputedStyle(element).maxWidth,
                backdrop: getComputedStyle(element).backdropFilter,
            };
        });
        expect(mobileForm.maxWidth).toBe('390px');
        expect(mobileForm.backdrop).toBe('blur(6px)');
        await form.evaluate(element => element.classList.add('compact'));
        for (const control of await controls.all()) {
            await expect.poll(() => control.evaluate(element => getComputedStyle(element).flexWrap)).toBe('nowrap');
        }
        await page.setViewportSize({ width: 768, height: 1024 });
        for (const control of await controls.all()) {
            await expect.poll(() => control.evaluate(element => getComputedStyle(element).flexWrap)).toBe('nowrap');
        }
        await page.setViewportSize({ width: 1200, height: 900 });
        for (const control of await controls.all()) {
            await expect(control).toHaveCSS('flex-wrap', 'nowrap');
        }
    });

    for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
        test(`keeps the composer as one spacious surface at ${viewport.width}px`, async ({ page }) => {
            await page.setViewportSize(viewport);
            await openSeededChat(page);
            await page.evaluate(async () => (await import('/react/login/workspace/settings-runtime.js')).setOnlineStatus('Valid'));
            const input = page.locator('#send_textarea');
            await expect(input).toBeVisible();
            const layout = await input.evaluate(element => {
                const form = element.closest('#send_form');
                const inputRect = element.getBoundingClientRect();
                const formRect = form.getBoundingClientRect();
                const send = form.querySelector('#send_but').getBoundingClientRect();
                const style = getComputedStyle(element);
                return {
                    height: inputRect.height,
                    background: getComputedStyle(element).backgroundColor,
                    withinForm: inputRect.left >= formRect.left && inputRect.right <= formRect.right,
                    scrollWidth: document.documentElement.scrollWidth,
                    inputWidth: inputRect.width,
                    availableWidth: formRect.width,
                    sendInset: formRect.right - send.right,
                    sendSize: [send.width, send.height],
                    border: style.borderTopWidth,
                    resize: style.resize,

                };
            });
            expect(layout.height).toBeGreaterThanOrEqual(50);
            expect(layout.inputWidth).toBeGreaterThan(layout.availableWidth * 0.4);
            expect(layout.sendInset).toBeLessThan(18);
            expect(layout.sendSize).toEqual([32, 32]);
            expect(layout.border).toBe('0px');
            expect(layout.resize).toBe('none');
            await expect(input).toHaveAttribute('placeholder', '输入消息...');
            await expect(page.locator('#leftSendForm #attachFile')).toBeVisible();
            const send = page.locator('#send_but');
            const idleColor = await send.evaluate(element => getComputedStyle(element).color);
            expect(layout.withinForm).toBe(true);
            expect(layout.scrollWidth).toBeLessThanOrEqual(viewport.width);
            const draft = 'First line\nSecond line\nThird line\nFourth line';
            await input.fill(draft);
            await expect(input).toHaveValue(draft);
            await expect.poll(async () => (await input.boundingBox()).height).toBeGreaterThan(layout.height);
            await expect.poll(() => send.evaluate(element => getComputedStyle(element).color)).not.toBe(idleColor);

            // Disconnected: the textarea gives way to one status row that keeps the surface width.
            await page.evaluate(async () => (await import('/react/login/workspace/settings-runtime.js')).setOnlineStatus('no_connection'));
            await expect(input).toBeHidden();
            await expect(page.locator('#send_textarea_hint')).toBeVisible();
            await expect(page.locator('#composer_connect_link')).toBeVisible();
            const disconnected = await page.locator('#composer_disconnected_menu').evaluate(element => {
                const formRect = element.closest('#send_form').getBoundingClientRect();
                const menuRect = element.getBoundingClientRect();
                return {
                    withinForm: menuRect.left >= formRect.left && menuRect.right <= formRect.right,
                    scrollWidth: document.documentElement.scrollWidth,
                };
            });
            expect(disconnected.withinForm).toBe(true);
            expect(disconnected.scrollWidth).toBeLessThanOrEqual(viewport.width);
        });
    }

    test('centers message boxes without centering message text', async ({ page }) => {
        await openSeededChat(page);

        const row = page.locator('#chat .mes[mesid]').first();
        await row.scrollIntoViewIfNeeded();
        const messageBlock = row.locator('.mes_block');

        await expect(messageBlock).toBeVisible();

        const geometry = await page.evaluate(() => {
            const chatEl = document.querySelector('#chat');
            const blockEl = document.querySelector('#chat .mes[mesid] .mes_block');

            if (!chatEl || !blockEl) {
                return null;
            }

            const chatRect = chatEl.getBoundingClientRect();
            const blockRect = blockEl.getBoundingClientRect();

            return {
                chatWidth: Math.round(chatRect.width),
                blockWidth: Math.round(blockRect.width),
                chatCenter: Math.round(chatRect.left + (chatRect.width / 2)),
                blockCenter: Math.round(blockRect.left + (blockRect.width / 2)),
                textAlign: getComputedStyle(blockEl).textAlign,

            };
        });


        expect(geometry).not.toBeNull();
        expect(geometry.blockWidth).toBeLessThan(geometry.chatWidth * 0.9);
        expect(Math.abs(geometry.blockCenter - geometry.chatCenter)).toBeLessThan(24);
        expect(geometry.textAlign).not.toBe('center');

        const messageActions = row.locator('.extraMesButtonsHint');
        await expect(messageActions).toBeVisible();
        await messageActions.evaluate(element => element.click());
        await expect(row.locator('.extraMesButtons')).toHaveClass(/visible/);
        await expect(row.locator('.mes_buttons')).toHaveCSS('overflow', 'visible');
        await expect(row.locator('.mes_buttons')).toHaveCSS('opacity', '1');
        await expect(row.locator('.mes_block')).toHaveCSS('overflow', 'visible');
        await expect(row).toHaveCSS('z-index', '2');
        await expect(row.locator('.mes_copy')).toBeVisible();
        await expect(row.locator('.mes_edit')).toBeVisible();
        await expect(row.locator('.mes_create_branch')).toBeVisible();
    });

    for (const viewport of [
        { name: 'narrow phone', width: 390, height: 844 },
        { name: 'wide mobile', width: 768, height: 1024 },
    ]) {
        test(`keeps core chat controls reachable on a ${viewport.name} viewport`, async ({ page }) => {
            await page.setViewportSize({ width: viewport.width, height: viewport.height });
            await openSeededChat(page);
            await page.evaluate(async () => (await import('/react/login/workspace/settings-runtime.js')).setOnlineStatus('Valid'));

            const input = page.getByRole('textbox', { name: /Message|消息/ });
            const send = page.locator('#send_but');
            await expect(input).toBeVisible();
            await expect(send).toHaveCount(1);
            await expect(page.locator('#options_button')).toBeVisible();

            const row = page.locator('#chat .mes[mesid]').first();
            await row.scrollIntoViewIfNeeded();
            const messageActions = row.locator('.extraMesButtonsHint');
            const buttons = row.locator('.mes_buttons');
            await expect(messageActions).toBeVisible();

            await messageActions.evaluate(element => element.click());
            await expect(row.locator('.extraMesButtons')).toHaveClass(/visible/);
            await expect(row.locator('.mes_copy')).toBeVisible();
            await expect(row.locator('.mes_edit')).toBeVisible();
            await expect(row.locator('.mes_create_branch')).toBeVisible();

            const chatLayout = await page.locator('#chat').evaluate((node) => {
                const styles = getComputedStyle(node);
                const probe = document.createElement('div');
                probe.style.borderColor = 'var(--chat-workspace-border)';
                node.append(probe);
                const chatWorkspaceBorderColor = getComputedStyle(probe).borderTopColor;
                probe.remove();
                return {
                    borderTopWidth: styles.borderTopWidth,
                    borderRightWidth: styles.borderRightWidth,
                    borderBottomWidth: styles.borderBottomWidth,
                    borderLeftWidth: styles.borderLeftWidth,
                    borderTopColor: styles.borderTopColor,
                    borderRightColor: styles.borderRightColor,
                    borderBottomColor: styles.borderBottomColor,
                    borderLeftColor: styles.borderLeftColor,
                    chatWorkspaceBorderColor,
                    alignItems: styles.alignItems,
                    alignContent: styles.alignContent,
                    overflowX: styles.overflowX,
                    overflowY: styles.overflowY,
                };
            });
            expect(chatLayout.borderTopWidth).toBe('1px');
            expect(chatLayout.borderRightWidth).toBe('1px');
            expect(chatLayout.borderBottomWidth).toBe('0px');
            expect(chatLayout.borderLeftWidth).toBe('1px');
            expect(chatLayout.borderTopColor).toBe(chatLayout.chatWorkspaceBorderColor);
            expect(chatLayout.borderRightColor).toBe(chatLayout.chatWorkspaceBorderColor);
            expect(chatLayout.borderLeftColor).toBe(chatLayout.chatWorkspaceBorderColor);
            expect(chatLayout.alignItems).toBe('start');
            expect(chatLayout.alignContent).toBe('start');
            expect(chatLayout.overflowX).toBe('hidden');
            expect(chatLayout.overflowY).toBe('scroll');

            const expectedButtonFontSize = await buttons.evaluate((node) => {
                const probe = document.createElement('div');
                probe.style.fontSize = 'var(--mainFontSize)';
                node.append(probe);
                const mainFontSize = parseFloat(getComputedStyle(probe).fontSize);
                probe.remove();
                return `${mainFontSize * 1.2}px`;
            });
            await expect.poll(() => buttons.evaluate((node) => getComputedStyle(node).fontSize))
                .toBe(expectedButtonFontSize);

            const geometry = await page.evaluate(() => {
                const text = document.querySelector('#chat .mes[mesid] .mes_text');
                const buttons = document.querySelector('#chat .mes[mesid] .mes_buttons');
                const form = document.querySelector('#send_form');

                if (!text || !buttons || !form) {
                    return null;
                }

                const textRect = text.getBoundingClientRect();
                const buttonsRect = buttons.getBoundingClientRect();
                const formRect = form.getBoundingClientRect();
                const overlapsText = buttonsRect.left < textRect.right
                    && buttonsRect.right > textRect.left
                    && buttonsRect.top < textRect.bottom
                    && buttonsRect.bottom > textRect.top;

                return {
                    bodyScrollWidth: document.documentElement.scrollWidth,
                    viewportWidth: window.innerWidth,
                    frameCount: document.querySelectorAll('#chat iframe').length,
                    overlapsText,
                    textBottom: textRect.bottom,
                    formTop: formRect.top,
                };
            });

            expect(geometry).not.toBeNull();
            expect(geometry.bodyScrollWidth).toBeLessThanOrEqual(geometry.viewportWidth + 1);
            expect(geometry.overlapsText).toBe(false);
            expect(geometry.textBottom).toBeLessThan(geometry.formTop);
            // HTML frame isolation is covered by chat-message-frontend-frames.e2e.js;
            // this seeded conversation intentionally has no frame cards.
        });
    }

    test('keeps desktop chat layout outside the mobile rules', async ({ page }) => {
        await page.setViewportSize({ width: 1200, height: 900 });
        await openSeededChat(page);
        const probe = await page.evaluate(() => {
            const chat = document.querySelector('#chat');
            const buttons = document.querySelector('#chat .mes[mesid] .mes_buttons');
            const chatStyle = getComputedStyle(chat);
            const buttonStyle = getComputedStyle(buttons);
            const fontSizeProbe = document.createElement('div');
            fontSizeProbe.style.fontSize = 'var(--mainFontSize)';
            buttons.append(fontSizeProbe);
            const mainFontSize = getComputedStyle(fontSizeProbe).fontSize;
            fontSizeProbe.remove();
            return {
                alignItems: chatStyle.alignItems,
                alignContent: chatStyle.alignContent,
                fontSize: buttonStyle.fontSize,
                mainFontSize,
            };
        });
        expect(probe.alignItems).toBe('normal');
        expect(probe.alignContent).toBe('normal');
        expect(probe.fontSize).toBe(probe.mainFontSize);
    });

    test('keeps failure notice and recovery composer usable on a narrow phone', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await openSeededChat(page);
        await page.evaluate(async () => {
            const script1 = await import('/react/login/workspace/chat-session-runtime.js');
            const script2 = await import('/react/login/workspace/foundation.js');
            await script1.doNewChat({ deleteCurrentChat: false });
            await script2.eventSource.emit(script2.event_types.CHAT_LOADED, { detail: { source: 'e2e-fresh-chat' } });
        });
        await page.getByTestId('main-chat-greeting-picker').getByRole('button', { name: '取消并关闭' }).click();
        await page.evaluate(async () => {
            const { getContext } = await import('/scripts/st-context.js');
            const settings = getContext().chatCompletionSettings;
            Object.assign(settings, { chat_completion_source: 'openai', openai_model: 'gpt-4o-mini', stream_openai: true, fallback_provider_model: '', n: 1, send_if_empty: '' });
            const script1 = await import('/react/login/workspace/settings-runtime.js');
            const script2 = await import('/react/login/workspace/generation-runtime.js');
            script1.changeMainAPI('openai');
            script1.setOnlineStatus('Valid');
            script2.activateSendButtons();
            const originalFetch = window.fetch.bind(window);
            window.fetch = (input, init) => String(typeof input === 'string' ? input : input.url).endsWith('/api/backends/chat-completions/generate')
                ? Promise.resolve(new Response(new ReadableStream({ start(controller) {
                    controller.enqueue(new TextEncoder().encode('data: {"choices":[{"index":0,"delta":{"content":"Partial"},"finish_reason":null}]}\n\n'));
                    setTimeout(() => controller.error(new Error('Deterministic provider failure')), 35);
                } }), { headers: { 'Content-Type': 'text/event-stream' } }))
                : originalFetch(input, init);
        });
        const input = page.locator('#send_textarea');
        await input.fill('Trigger a provider failure');
        await page.evaluate(async () => {
            const { getContext } = await import('/scripts/st-context.js');
            void getContext().generate('normal', { automatic_trigger: false }).catch(() => {});
        });
        const notice = page.locator('#chat .generation_failure_notice').last();
        await expect(notice).toBeVisible({ timeout: 30000 });
        await expect(notice).toContainText(/Generation failed|生成失败/);
        await expect(page.locator('#send_but')).toBeVisible();
        await input.fill('Follow-up after failure');
        await expect(input).toHaveValue('Follow-up after failure');
        const geometry = await input.evaluate(element => {
            const rect = element.getBoundingClientRect();
            const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
            return { hitInput: hit === element, right: rect.right, viewport: innerWidth };
        });
        expect(geometry.hitInput).toBe(true);
        expect(geometry.right).toBeLessThanOrEqual(geometry.viewport);
    });

    test('keeps the batch-selection highlight and the card corners visible on a selected turn row', async ({ page }) => {
        await openSeededChat(page);
        const startRow = page.locator('#chat .mes[mesid="0"]');
        const selectedRow = page.locator('#chat .mes[mesid="1"]');
        await expect(startRow).toBeVisible();
        await expect(selectedRow).toBeVisible();
        await expect(selectedRow).toHaveAttribute('data-main-chat-message-row-owner', 'react');
        await expect(selectedRow).toHaveAttribute('data-turn-card-position', 'end');
        await selectedRow.scrollIntoViewIfNeeded();

        await page.evaluate(async () => {
            const { loadWorkspacePanelsModule } = await import('/scripts/workspace-panels-react-bridge.js');
            (await loadWorkspacePanelsModule()).getWorkspaceBulkDeleteController().open('Select messages');
        });

        await expect(selectedRow.locator('.del_checkbox')).toBeVisible();
        await selectedRow.evaluate(element => element.click());
        await expect(selectedRow).toHaveClass(/selected/);
        await expect(selectedRow.locator('.del_checkbox')).toBeChecked();

        await expect.poll(() => selectedRow.evaluate(element => getComputedStyle(element).backgroundColor)).toMatch(/\/ 0\.2\)$/);

        const styles = await page.evaluate(() => {
            const read = (selector) => {
                const element = document.querySelector(selector);
                const computed = getComputedStyle(element);
                return {
                    background: computed.backgroundColor,
                    topLeft: computed.borderTopLeftRadius,
                    bottomLeft: computed.borderBottomLeftRadius,
                };
            };
            return {
                start: read('#chat .mes[mesid="0"]'),
                selected: read('#chat .mes[mesid="1"]'),
            };
        });

        // The selected range must stay visibly distinct from the unselected
        // turn-card surface instead of falling back to a transparent row.
        expect(styles.selected.background).not.toBe(styles.start.background);
        expect(styles.selected.background).toMatch(/\/ 0\.2\)$/);

        // A selected row keeps its card-slot corners: the turn's start row is
        // rounded only at the top, and the selected end row only at the bottom.
        expect(styles.start.topLeft).toBe('8px');
        expect(styles.start.bottomLeft).toBe('0px');
        expect(styles.selected.topLeft).toBe('0px');
        expect(styles.selected.bottomLeft).toBe('8px');

        // Hover must not permanently replace the selection highlight.
        await selectedRow.hover();
        await expect.poll(() => selectedRow.evaluate(element => getComputedStyle(element).backgroundColor))
            .toBe(styles.selected.background);
    });
});
