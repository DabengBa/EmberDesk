import fs from 'node:fs';

const read = relativePath => fs.readFileSync(`../${relativePath}`, 'utf8');

describe('M5 hotswap avatar strip ownership', () => {
    test('inline avatar strip rules are owned by the existing character StyleX module', () => {
        const css = read('app/styles/workspace-effects.css');
        const styles = [
            read('app/styles/character-contract.styles.ts'),
            read('app/styles/character-contract.character-list-styles.styles.ts'),
        ].join('\n');
        const host = [
            read('app/components/workspace/WorkspaceHost.tsx'),
            read('app/components/workspace/WorkspaceHostTemplates.tsx'),
        ].join('\n');
        const bulk = [
            read('app/components/tags/BulkTagEditor.tsx'),
            read('app/components/tags/BulkTagEditorParts.tsx'),
        ].join('\n');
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
