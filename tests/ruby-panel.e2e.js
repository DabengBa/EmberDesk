import { createIsolatedServerTest, expect } from './helpers/isolated-e2e-server.js';
import { testSetup } from './frontend/frontent-test-utils.js';

const test = createIsolatedServerTest({ scope: 'test', seedProfile: 'small' });

for (const [label, viewport] of [['desktop', { width: 1280, height: 800 }], ['mobile', { width: 390, height: 844 }]]) {
    test(`Ruby defaults off and uses global and character controls on ${label}`, async ({ page }) => {
        test.setTimeout(90_000);
        await page.setViewportSize(viewport);
        await testSetup.awaitST({ page });
        const avatar = await page.evaluate(async () => {
            const { getRequestHeaders } = await import('/react/login/workspace/foundation.js');
            const card = { spec: 'chara_card_v2', spec_version: '2.0', data: {
                name: 'Ruby UI proof', description: '', personality: '', scenario: '', first_mes: 'Hello', mes_example: '',
                creator_notes: '', system_prompt: '', post_history_instructions: '', alternate_greetings: [], tags: [], creator: '', character_version: '',
                extensions: { RubyAnalyzer: { presets: [{ id: 'main', name: 'Default', tasks: [{ id: 'report', name: 'Report', enabled: true, outputKey: 'Report' }] }] } },
            } };
            const form = new FormData();
            form.append('file_type', 'json');
            form.append('avatar', new Blob([JSON.stringify(card)], { type: 'application/json' }), 'ruby.json');
            const response = await fetch('/api/characters/import', { method: 'POST', headers: getRequestHeaders({ omitContentType: true }), body: form });
            if (!response.ok) throw new Error(`import ${response.status}`);
            return (await response.json()).file_name;
        });
        await page.evaluate(async avatar => {
            const lifecycle = await import('/react/login/workspace/character-lifecycle.js');
            const ports = await import('/react/login/workspace/character-lifecycle-ports.js');
            const state = await import('/react/login/workspace/characters.js');
            await lifecycle.getCharacters();
            const index = state.characters.findIndex(c => c.avatar === avatar || c.avatar === `${avatar}.png`);
            if (index < 0) throw new Error(`Imported avatar not found: ${avatar}`);
            await ports.selectCharacterById(index);
        }, avatar);
        const dialog = page.getByRole('dialog', { name: '剧情分析（Ruby）' });
        await expect(dialog).toBeHidden();
        const nav = page.locator('[data-react-workspace-shell-chrome] nav button');
        const settings = nav.filter({ hasText: /设置|Settings/ });
        await settings.click();
        const global = page.getByRole('checkbox', { name: '允许剧情分析（Ruby）' });
        await expect(global).not.toBeChecked();
        await global.click();
        await expect(global).toBeChecked();
        await settings.click();
        const library = nav.filter({ hasText: /角色库|Characters/ });
        await library.click();
        await page.getByRole('button', { name: /Ruby UI proof/ }).first().click();
        const card = page.getByRole('checkbox', { name: '剧情分析（Ruby）', exact: true });
        await expect(card).toBeVisible();
        await expect(card).not.toBeChecked();
        await card.click();
        await expect(card).toBeChecked();
        if (process.env.RUBY_SHOTS) await page.screenshot({ path: `${process.env.RUBY_SHOTS}/card-${label}.png` });
        await library.click();
        await page.locator('#options_button').click();
        await page.locator('#option_ruby').click();
        await expect(dialog).toBeVisible();
        await expect(dialog).toContainText('额外');
        await expect(dialog).toContainText('分析已启用');
        await expect(dialog).toContainText('Report');
        await expect(dialog.locator('details').first()).not.toHaveAttribute('open');
        if (process.env.RUBY_SHOTS) await page.screenshot({ path: `${process.env.RUBY_SHOTS}/enabled-${label}.png` });
        await dialog.getByRole('button', { name: '手动运行' }).click();
        await expect(dialog).toContainText('缺少指令');
        await dialog.getByRole('button', { name: '暂停' }).click();
        await expect(dialog).toContainText('分析已暂停');
    });
}
