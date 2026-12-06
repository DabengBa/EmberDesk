import { expect, test } from '@playwright/test';

import { testSetup } from './frontend/frontent-test-utils.js';

const characterName = 'Dev Character 001';
const chatFolder = 'dev-character-001';

function buildModeChat() {
    const header = {
        chat_metadata: { integrity: 'chat-mode-metadata-styles' },
        user_name: 'unused',
        character_name: 'unused',
    };
    return [header, {
        name: 'User',
        is_user: true,
        is_system: false,
        mes: 'Metadata style proof seed.',
        send_date: '2026-07-08T10:00:00.000Z',
    }, {
        name: characterName,
        is_user: false,
        is_system: false,
        mes: 'This reply checks action, timestamp and bubble ownership.',
        send_date: '2026-07-08T10:00:30.000Z',
    }, {
        name: 'System',
        is_user: false,
        is_system: true,
        mes: 'System messages never show the TTS narrate action.',
        send_date: '2026-07-08T10:00:45.000Z',
    }];
}

async function openActionMenu(page, row) {
    await row.locator('.extraMesButtonsHint').click();
    await expect(row.locator('.extraMesButtons')).toBeVisible();
}

test('message action and timestamp styles follow live body modes', async ({ page }) => {
    await testSetup.awaitST({ page });
    await testSetup.saveCharacterChat({
        page,
        characterName,
        avatarUrl: `${chatFolder}.png`,
        fileName: `Chat Mode Styles ${test.info().title.replace(/\W+/g, ' ')}`,
        chat: buildModeChat(),
    });

    await page.evaluate(async name => {
        const { getContext } = await import('/scripts/st-context.js');
        const context = getContext();
        const index = context.characters.findIndex(character => character?.name === name);
        if (index < 0) throw new Error(`Seeded character not found: ${name}`);
        await context.selectCharacterById(index);
    }, characterName);

    const assistant = page.locator('#chat .mes[data-main-chat-message-row-owner="react"][is_user="false"]').last();
    await expect(assistant).toBeVisible({ timeout: 15_000 });
    await openActionMenu(page, assistant);

    const group = assistant.locator('.mes_menu_group_ext');
    const button = selector => assistant.locator(selector);
    const display = locator => locator.evaluate(element => getComputedStyle(element).display);

    const timestamp = assistant.locator('.timestamp');


    const setModes = async (...classes) => {
        await page.evaluate(modes => {
            document.body.classList.remove('sd', 'translate', 'tts', 'no-timestamps');
            document.body.classList.add(...modes);
        }, classes);
    };

    await setModes();
    expect(await display(group)).toBe('none');
    expect(await display(button('.mes_translate'))).toBe('inline-flex');

    await setModes('translate');
    expect(await display(group)).toBe('flex');
    expect(await display(button('.mes_translate'))).toBe('block');

    await setModes('sd');
    expect(await display(group)).toBe('flex');
    expect(await display(button('.sd_message_gen'))).toBe('block');

    await setModes('tts');
    expect(await display(group)).toBe('flex');
    expect(await display(button('.mes_narrate'))).toBe('block');

    const system = page.locator('#chat .mes[data-main-chat-message-row-owner="react"][is_system="true"]').last();
    await page.evaluate(() => {
        const assistant = document.querySelector('#chat .mes[data-main-chat-message-row-owner="react"][is_user="false"]');
        assistant?.setAttribute('is_system', 'true');
    });
    await expect(system).toHaveCount(1);
    await openActionMenu(page, system);
    expect(await display(system.locator('.mes_narrate'))).toBe('none');

    await setModes('no-timestamps');
    expect(await display(timestamp)).toBe('none');
    await setModes();
    expect(await display(timestamp)).not.toBe('none');

});
