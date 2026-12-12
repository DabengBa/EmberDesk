import { isolatedWorkerServerTest as test, expect } from './helpers/isolated-e2e-server.js';
import { testSetup } from './frontend/frontent-test-utils.js';

test.describe('Midnight Studio chat and composer', () => {
    const rgba = value => value.replace(/\s+/g, '');
    const channels = async (targetPage, value) => targetPage.evaluate(color => {
        const probe = document.createElement('span');
        probe.style.color = color;
        document.body.append(probe);
        const computed = getComputedStyle(probe).color;
        probe.remove();
        const match = computed.match(/rgba?\(([^)]+)\)/);
        if (match) return match[1].split(',').slice(0, 3).map(channel => Number(channel.trim())).join(',');
        const srgb = computed.match(/color\(srgb\s+([^/)]+)/);
        if (srgb) return srgb[1].trim().split(/\s+/).map(channel => Math.round(Number(channel) * 255)).join(',');
        return color;
    }, value);

    async function openSeededChat(page, viewport) {
        await page.setViewportSize(viewport);
        await testSetup.awaitST({ page });
        await page.evaluate(() => document.body.classList.remove('no-blur'));
        await page.evaluate(async () => {
            const { getContext } = await import('/scripts/st-context.js');
            const context = getContext();
            context.chatCompletionSettings.chat_memory_enabled = false;
            await context.selectCharacterById(context.characters.findIndex(character => character.name === 'Dev Character 001'));
            await context.openCharacterChat('Dev Character 001 Session 01');
        });
        await expect(page.locator('#chat')).toHaveAttribute('data-react-main-chat-owner', 'react');
        await page.evaluate(async () => (await import('/react/login/workspace/settings-runtime.js')).setOnlineStatus('Valid'));
    }

    test('composer chrome uses warm glass with the required edge and focus tokens', async ({ page }) => {
        await openSeededChat(page, { width: 1440, height: 900 });
        // The newly connected composer can still receive a pending focus request.
        const textarea = page.locator('#send_textarea');
        await expect(textarea).toBeVisible();
        await textarea.blur();
        await page.waitForFunction(() => {
            const element = document.querySelector('#send_form');
            return element && !element.matches(':has(#send_textarea:focus-visible)');
        });
        const form = page.locator('#send_form');
        await expect(form).toHaveCSS('border-top-color', 'rgba(255, 244, 230, 0.07)');
        const shell = await form.evaluate(element => {
            const style = getComputedStyle(element);
            return {
                background: style.backgroundColor,
                backdrop: style.backdropFilter,
                border: style.borderTopColor,
                borderWidth: style.borderTopWidth,
                radius: style.borderTopLeftRadius,
                shadow: style.boxShadow,
            };
        });
        expect(rgba(shell.background)).toBe('rgba(20,19,18,0.78)');
        expect(shell.backdrop).toBe('blur(12px) saturate(1.15)');
        expect(rgba(shell.border)).toBe('rgba(255,244,230,0.07)');
        expect(shell.borderWidth).toBe('1px');
        expect(shell.radius).toBe('10px');
        expect(rgba(shell.shadow)).toBe(
            'rgba(255,245,232,0.09)0px1px0px0pxinset,rgba(0,0,0,0.4)0px1px2px0pxinset,rgba(0,0,0,0.18)0px8px24px0px',
        );

        await page.locator('#send_textarea').focus();
        const focus = await form.evaluate(element => {
            const style = getComputedStyle(element);
            return { outline: style.outlineColor, outlineWidth: style.outlineWidth, shadow: style.boxShadow };
        });
        expect(rgba(focus.outline)).toBe('rgb(200,138,59)');
        expect(focus.outlineWidth).toBe('1px');
        expect(rgba(focus.shadow)).toContain('rgba(200,138,59,0.16)0px0px0px2px');
    });

    test('chat scroll masking is conditional and never hides edge text or actions', async ({ page }) => {
        await openSeededChat(page, { width: 1440, height: 900 });
        const row = page.locator('#chat .mes[mesid]').first();
        await row.scrollIntoViewIfNeeded();

        const atTop = await page.locator('#chat').evaluate(element => {
            const style = getComputedStyle(element);
            return {
                maskImage: style.maskImage,
                maskBorder: CSS.supports('mask-border-source', 'linear-gradient(black, black)'),
                timeline: CSS.supports('animation-timeline', 'scroll()'),
                supportsScrollMask: CSS.supports('mask-image', 'linear-gradient(black, black)')
                    && CSS.supports('animation-timeline', 'scroll()'),
                fallbackOpacity: style.opacity,
                scrollbarGutter: style.scrollbarGutter,
            };
        });
        const reveal = await row.evaluate(element => {
            const rect = element.getBoundingClientRect();
            const maskPx = parseFloat(getComputedStyle(document.querySelector('#chat')).getPropertyValue('--chat-edge-mask'))
                || parseFloat(getComputedStyle(document.querySelector('#chat')).getPropertyValue('--chatEdgeMask'))
                || 20;
            const text = element.querySelector('.mes_text');
            const textStyle = getComputedStyle(text);
            return {
                rectTop: rect.top,
                rectBottom: rect.bottom,
                maskPx,
                hasText: Boolean(text.textContent.trim()),
                opacity: textStyle.opacity,
                color: textStyle.color,
                customProperties: [...element.closest('#chat').style],
            };
        });
        expect(reveal.hasText).toBe(true);
        expect(reveal.opacity).toBe('1');
        expect(await channels(page, reveal.color)).not.toBe('0,0,0');
        expect(reveal.rectTop).toBeGreaterThanOrEqual(reveal.maskPx);
        expect(atTop.fallbackOpacity).toBe('1');
        expect(atTop.scrollbarGutter).toBe('stable');
        expect(atTop.timeline).toBe(atTop.supportsScrollMask);
        expect(atTop.maskImage.includes('linear-gradient')).toBe(atTop.supportsScrollMask);

        if (atTop.supportsScrollMask) {
            const chat = page.locator('#chat');
            const maskAt = async fraction => {
                await chat.evaluate((element, fraction) => {
                    element.scrollTop = (element.scrollHeight - element.clientHeight) * fraction;
                }, fraction);
                return () => chat.evaluate(element => getComputedStyle(element).maskImage
                    .replaceAll('rgb(0, 0, 0)', 'black').replaceAll('rgba(0, 0, 0, 0)', 'transparent'));
            };
            await expect.poll(await maskAt(0)).toBe('linear-gradient(black, black calc(100% - 20px), transparent)');
            await expect.poll(await maskAt(0.5)).toMatch(/^linear-gradient\(transparent, black 20px,? (?:black )?calc\(100% - 20px\), transparent\)$/);
            await expect.poll(await maskAt(1)).toBe('linear-gradient(transparent, black 20px, black)');
            await row.scrollIntoViewIfNeeded();
        }

        const hint = row.locator('.extraMesButtonsHint');
        await row.hover();
        await hint.focus();
        const edge = await hint.evaluate(element => {
            const rect = element.getBoundingClientRect();
            const style = getComputedStyle(element);
            return {
                top: rect.top,
                bottom: rect.bottom,
                left: rect.left,
                right: rect.right,
                opacity: style.opacity,
                zIndex: style.zIndex,
            };
        });
        expect(edge.opacity).toBe('0.68');
        expect(edge.zIndex).toBe('1');
        const chatBox = await page.locator('#chat').boundingBox();
        expect(edge.right).toBeLessThan(chatBox.x + chatBox.width);
    });

    test('composer keeps warm blur while no-blur remains available', async ({ page }) => {
        await openSeededChat(page, { width: 390, height: 844 });
        const mobileForm = await page.locator('#send_form').evaluate(element => {
            element.style.setProperty('--SmartThemeBlurStrength', '3px');
            const style = getComputedStyle(element);
            return {
                background: style.backgroundColor,
                backdrop: style.backdropFilter,
                maxWidth: style.maxWidth,
                blurSupported: CSS.supports('backdrop-filter', 'blur(6px)'),
            };
        });
        expect(rgba(mobileForm.background)).toBe('rgba(20,19,18,0.78)');
        expect(mobileForm.maxWidth).toBe('390px');
        for (const [width, chatWidth, formWidth] of [[390, 390, 378], [412, 412, 400], [768, 768, 728], [1440, 720, 680]]) {
            await page.setViewportSize({ width, height: 844 });
            await expect(page.locator('#chat')).toHaveCSS('width', `${chatWidth}px`);
            await expect(page.locator('#send_form')).toHaveCSS('width', `${formWidth}px`);
        }
        await page.setViewportSize({ width: 390, height: 844 });
        expect(mobileForm.blurSupported).toBe(true);
        expect(mobileForm.backdrop).toBe('blur(6px)');

        await page.evaluate(() => document.body.classList.add('no-blur'));
        const noBlur = await page.locator('#send_form').evaluate(element => ({
            backdrop: getComputedStyle(element).backdropFilter,
            background: getComputedStyle(element).backgroundColor,
        }));
        expect(noBlur.backdrop).toBe('none');
        expect(rgba(noBlur.background)).toBe('rgb(23,23,23)');
    });

    test('disconnected state and narrow control reachability remain intact', async ({ page }) => {
        await openSeededChat(page, { width: 390, height: 844 });
        const form = page.locator('#send_form');
        const textarea = page.locator('#send_textarea');
        await expect(textarea).toBeVisible();
        await expect(page.locator('#options_button')).toBeVisible();
        await expect(page.locator('#send_but')).toHaveCount(1);
        await page.evaluate(async () => (await import('/react/login/workspace/settings-runtime.js')).setOnlineStatus('no_connection'));
        await expect(textarea).toBeHidden();
        await expect(page.locator('#send_textarea_hint')).toBeVisible();
        const connectLink = page.locator('#composer_connect_link');
        await expect(connectLink).toBeVisible();
        const link = await connectLink.evaluate(element => {
            const style = getComputedStyle(element);
            return { radius: style.borderTopLeftRadius, outline: style.outlineColor };
        });
        expect(link.radius).toBe('5px');
        await connectLink.focus();
        expect(rgba(await connectLink.evaluate(element => getComputedStyle(element).outlineColor))).toBe('rgb(200,138,59)');
        const disconnected = await form.evaluate(element => {
            const style = getComputedStyle(element);
            return { borderColor: style.borderTopColor, scrollWidth: document.documentElement.scrollWidth };
        });
        expect(disconnected.scrollWidth).toBeLessThanOrEqual(390);
        expect(disconnected.borderColor).not.toBe('rgba(0, 0, 0, 0)');
    });

    test('chat metadata, timestamps and scrollbar follow the warm Midnight Studio ladder', async ({ page }) => {
        await openSeededChat(page, { width: 1440, height: 900 });
        const row = page.locator('#chat .mes[mesid]').first();
        await row.scrollIntoViewIfNeeded();
        const styles = await row.evaluate(element => {
            const probe = document.createElement('span');
            probe.style.color = '#EAE4DC';
            element.append(probe);
            const ivory = getComputedStyle(probe).color;
            probe.remove();
            const name = getComputedStyle(element.querySelector('.ch_name .name_text'));
            const timestamp = getComputedStyle(element.querySelector('.timestamp'));
            const chat = getComputedStyle(document.querySelector('#chat'));
            return {
                ivory,
                nameColor: name.color,
                nameAlpha: name.opacity,
                timestampNumeric: timestamp.fontVariantNumeric,
                timestampAlpha: timestamp.opacity,
                scrollbarWidth: chat.scrollbarWidth,
                webkitScrollbar: CSS.supports('selector(::-webkit-scrollbar-thumb)'),
            };
        });
        expect(await channels(page, styles.nameColor)).toBe(await channels(page, styles.ivory));
        expect(styles.nameAlpha).toBe('0.9');
        expect(styles.timestampNumeric).toBe('tabular-nums');
        expect(styles.timestampAlpha).toBe('0.6');
        expect(styles.scrollbarWidth).toBe(styles.webkitScrollbar ? 'auto' : 'thin');

        const chat = page.locator('#chat');
        const thumb = () => chat.evaluate(element => getComputedStyle(element, '::-webkit-scrollbar-thumb').backgroundColor);
        if (styles.webkitScrollbar) {
            expect(await chat.evaluate(element => {
                const track = getComputedStyle(element, '::-webkit-scrollbar');
                const grip = getComputedStyle(element, '::-webkit-scrollbar-thumb');
                return parseFloat(track.width) - parseFloat(grip.borderLeftWidth) - parseFloat(grip.borderRightWidth);
            })).toBe(5);
            expect(await thumb()).toBe('rgba(0, 0, 0, 0)');
        }
        await row.hover();
        await row.locator('.extraMesButtonsHint').focus();
        const action = await row.locator('.extraMesButtonsHint').evaluate(element => {
            const style = getComputedStyle(element);
            return { color: style.color, opacity: style.opacity };
        });
        expect(await channels(page, action.color)).toBe(await channels(page, styles.ivory));
        expect(action.opacity).toBe('0.68');
        if (styles.webkitScrollbar) expect(rgba(await thumb())).toMatch(/^rgba\(234,228,220,0\.14\d*\)$/);
    });
});
