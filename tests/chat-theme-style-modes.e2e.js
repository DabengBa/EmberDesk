import { expect, test } from '@playwright/test';

import { testSetup } from './frontend/frontent-test-utils.js';

const characterName = 'Dev Character 001';
const chatFolder = 'dev-character-001';
const chatName = 'Dev Character 001 Session 01';

function buildThemeChat() {
    const header = {
        chat_metadata: { integrity: 'chat-theme-style-modes' },
        user_name: 'unused',
        character_name: 'unused',
    };
    return [header, {
        name: 'User',
        is_user: true,
        is_system: false,
        mes: 'User bubble style proof.',
        send_date: '2026-07-08T10:00:00.000Z',
    }, {
        name: characterName,
        is_user: false,
        is_system: false,
        mes: 'Assistant bubble and document style proof.',
        send_date: '2026-07-08T10:00:30.000Z',
    }];
}

test('message theme styles follow body chat display classes', async ({ page }) => {
    await testSetup.awaitST({ page });
    await testSetup.saveCharacterChat({
        page,
        characterName,
        avatarUrl: `${chatFolder}.png`,
        fileName: chatName,
        chat: buildThemeChat(),
    });

    await page.evaluate(async ({ character, chat }) => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const context = getContext();
        const index = context.characters.findIndex(entry => entry?.name === character);
        if (index < 0) throw new Error(`Seeded character not found: ${character}`);
        await context.selectCharacterById(index);
        await context.openCharacterChat(chat);
    }, { character: characterName, chat: chatName });

    const rows = page.locator('#chat .mes[data-main-chat-message-row-owner="react"]');
    await expect(page.locator('#chat')).toHaveAttribute('data-react-main-chat-owner', 'react');
    const assistant = rows.filter({ hasText: 'Assistant bubble and document style proof.' }).first();
    const user = rows.filter({ hasText: 'User bubble style proof.' }).first();
    await expect(assistant).toBeVisible({ timeout: 15_000 });
    await expect(user).toBeVisible({ timeout: 15_000 });

    const setMode = async mode => {
        await page.evaluate(nextMode => {
            document.body.classList.remove('bubblechat', 'documentstyle');
            if (nextMode) document.body.classList.add(nextMode);
        }, mode);
    };
    const styleOf = (locator, property) => locator.evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property);
    const overridesThemeVariable = (locator, property, variable, value) => locator.evaluate((element, { name, cssProperty, nextValue }) => {
        const before = getComputedStyle(element).getPropertyValue(cssProperty).trim();
        const probe = document.createElement('span');
        element.append(probe);
        probe.style.setProperty(cssProperty, 'initial');
        probe.style.setProperty(cssProperty, `var(${name})`);
        probe.style.setProperty(name, nextValue);
        const after = getComputedStyle(probe).getPropertyValue(cssProperty).trim();
        probe.remove();
        return { before, after, matches: after === nextValue };
    }, { name: variable, cssProperty: property, nextValue: value });

    await setMode();
    await expect.poll(() => styleOf(assistant, 'padding-top')).not.toBe('10px');
    expect(await styleOf(assistant.locator('.mes_text'), 'margin-left')).not.toBe('20px');

    await setMode('bubblechat');
    await expect.poll(() => styleOf(assistant, 'padding-top')).toBe('10px');
    expect(await styleOf(assistant, 'padding-right')).toBe('10px');
    expect(await styleOf(assistant, 'border-radius')).toBe('10px');
    expect(await styleOf(assistant, 'margin-bottom')).toBe('5px');
    expect(await styleOf(assistant, 'border-top-width')).toBe('1px');
    expect(await styleOf(assistant, 'border-top-style')).toBe('solid');
    expect(await overridesThemeVariable(assistant, 'background-color', '--SmartThemeBotMesBlurTintColor', 'rgb(11, 22, 33)')).toMatchObject({ after: 'rgb(11, 22, 33)' });
    expect(await overridesThemeVariable(user, 'background-color', '--SmartThemeUserMesBlurTintColor', 'rgb(44, 55, 66)')).toMatchObject({ after: 'rgb(44, 55, 66)' });
    expect(await overridesThemeVariable(assistant, 'border-top-color', '--SmartThemeBorderColor', 'rgb(77, 88, 99)')).toMatchObject({ after: 'rgb(77, 88, 99)' });

    await setMode('documentstyle');
    await expect.poll(() => styleOf(assistant.locator('.mesAvatarWrapper'), 'display')).toBe('none');
    expect(await styleOf(assistant.locator('.name_text'), 'display')).toBe('none');
    expect(await styleOf(assistant.locator('.timestamp'), 'display')).toBe('none');

    expect(await styleOf(assistant, 'padding-top')).toBe('0px');
    expect(await styleOf(assistant.locator('.mes_block'), 'margin-right')).toBe('30px');
    expect(await styleOf(assistant.locator('.ch_name'), 'min-height')).toBe('0px');
    expect(await styleOf(assistant.locator('.mes_text'), 'padding-top')).toBe('0px');
    expect(await styleOf(assistant.locator('.mes_text'), 'padding-left')).toBe('0px');
    expect(await styleOf(assistant.locator('.mes_text'), 'margin-left')).toBe('20px');
    expect(await styleOf(assistant.locator('.mes_text'), 'min-height')).toBe('70px');

    expect(await styleOf(user, 'padding')).toBe('5px 10px 0px');
    expect(await styleOf(user, 'padding-top')).toBe('5px');

    await page.getByRole('button', { name: /Chat options|聊天选项/ }).click();
    await page.getByRole('button', { name: /删除消息|Delete messages/ }).click();
    await expect(assistant.locator('.del_checkbox')).toBeVisible();
    expect(await styleOf(assistant.locator('.del_checkbox'), 'display')).toBe('grid');
    await assistant.evaluate(element => element.click());
    await expect(assistant).toHaveClass(/selected/);
    await expect.poll(() => styleOf(assistant.locator('.mes_text'), 'margin-left')).toBe('0px');
});
