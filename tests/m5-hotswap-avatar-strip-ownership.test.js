import fs from 'node:fs';

const read = relativePath => fs.readFileSync(`../${relativePath}`, 'utf8');

describe('M5 hotswap avatar strip ownership', () => {
    test('hotswap strip presentation is owned by its React StyleX nodes', () => {
        const css = read('app/styles/workspace-effects.css');
        const panel = read('app/components/right-nav/RightNavPanel.tsx');
        for (const selector of ['.add_avatar', '.hotswap', '#HotSwapWrapper', '.avatar.interactable', '.avatar img', '.avatars_inline', '.avatars_inline_small', '.avatars_multiline']) {
            expect(css).not.toContain(selector);
        }
        expect(css).not.toMatch(/\.bogus_folder_select\s+\.avatar/);
        expect(css).not.toContain('.bogus_folder_avatars_block');
        for (const name of ['hotSwapWrapper', 'hotSwap', 'addAvatar', 'avatarBase', 'interactableAvatar', 'avatarImage']) {
            expect(panel).toContain(`authoringOwnerStyles.${name}`);
            expect(panel).toContain(`${name}:`);
        }
        expect(panel).toContain('hotswap avatars_inline scroll-reset-container expander');
        expect(panel).toContain('no_favs=');
    });

    test('inline avatar strip rules are owned by the existing character StyleX module', () => {
        const css = read('app/styles/workspace-effects.css');
        const styles = read('app/styles/character-contract.styles.ts');
        const host = read('app/components/workspace/WorkspaceHost.tsx');
        const bulk = read('app/components/tags/BulkTagEditor.tsx');
        const folder = read('app/components/character-library/CharacterLibraryFolderRow.tsx');

        for (const name of ['inlineAvatarStrip', 'inlineAvatar', 'inlineAvatarImage', 'inlineAvatarSmall', 'bogusFolderAvatar', 'bogusFolderAvatarBlock']) {
            expect(styles).toContain(`${name}:`);
        }
        expect(styles).toMatch(/inlineAvatarStrip:[\s\S]*display: 'flex'/);
        expect(styles).toMatch(/inlineAvatarStrip:[\s\S]*gap: '5px'/);
        expect(styles).toMatch(/inlineAvatar:[\s\S]*flex: 'unset'/);
        expect(styles).toMatch(/inlineAvatarImage:[\s\S]*objectFit: 'cover'/);
        expect(styles).toMatch(/inlineAvatarImage:[\s\S]*border: '1px solid var\(--SmartThemeBorderColor\)'/);
        expect(styles).toMatch(/inlineAvatarSmall:[\s\S]*var\(--inline-avatar-small-factor\)/);
        expect(styles).toMatch(/bogusFolderAvatarBlock:[\s\S]*folder_closed/);
        expect(host).toContain('characterListStyles.inlineAvatarStrip');
        expect(bulk).toContain('characterListStyles.inlineAvatarStrip, characterListStyles.inlineAvatarSmall');
        expect(folder).toContain('characterListStyles.inlineAvatarStrip, characterListStyles.inlineAvatarSmall');
        expect(css).toContain('--avatar-base-width: 50px');
        expect(css).toContain('--inline-avatar-small-factor: 0.6');
    });
});
