import fs from 'node:fs';

const read = relativePath => fs.readFileSync(`../${relativePath}`, 'utf8');

describe('M6 right-nav character library StyleX ownership', () => {
    test('character list presentation is owned by React StyleX nodes', () => {
        const css = read('app/styles/workspace-effects.css');
        const styles = [
            read('app/styles/character-contract.styles.ts'),
            read('app/styles/character-contract.character-shell-styles.styles.ts'),
            read('app/styles/character-contract.character-list-styles.styles.ts'),
        ].join('\n');
        const row = read('app/components/character-library/CharacterLibraryCharacterRow.tsx');
        const folder = read('app/components/character-library/CharacterLibraryFolderRow.tsx');
        const panel = read('app/components/right-nav/RightNavPanel.tsx');
        const toolbar = read('app/components/character-library/CharacterLibraryToolbar.tsx');

        for (const selector of [
            '#rm_print_characters_block .entity_block.useless',
            '#rm_characters_block:has(.emberdesk-react-character-library-toolbar)',
            '.bogus_folder_select,\n.character_select',
            '.character_select.inline_avatar,',
            '.character_name_block .ch_add_placeholder',
            '.ch_avatar_url',
            '#rm_print_characters_block .character_select_container',
            '#rm_print_characters_block .character_select .character_select_container',
            '.character_name_block .ch_name,',
            '.avatar-container .ch_additional_info,',
            '#rm_print_characters_block .character_version',
            'body:not(.hide-char-version) #rm_print_characters_block .character_version',
            '#rm_print_characters_block .character_name_block> :last-child',
            '.bogus_folder_select:hover,',
        ]) {
            expect(css).not.toContain(selector);
        }

        expect(css).not.toContain('#rm_buttons_container {');
        expect(css).not.toContain('#emberdesk-react-right-nav-host:has([data-react-authoring-owner])');
        expect(css).not.toContain('#rm_ch_create_block:has([data-react-authoring-owner])');
        expect(css).not.toContain('#right-nav-panel.openDrawer:has([data-react-authoring-owner])');
        expect(css).not.toContain('#left-nav-panel > .scrollableInner,');
        expect(css).not.toContain('#right-nav-panel #rm_print_characters_block::-webkit-scrollbar');
        expect(css).not.toContain('\n.scrollableInner {');

        for (const key of [
            'charactersBlock', 'uselessRow', 'toolbarBackground', 'rowShell', 'inlineAvatar',
            'nameBlock', 'namePlaceholder', 'avatarUrl', 'rowContent', 'rowContentGrid', 'name',
            'additionalInfo', 'versionVisible', 'nameLastChild', 'listScrollbar',
        ]) {
            expect(styles).toContain(`${key}:`);
        }
        expect(styles).toContain('backgroundColor: { default: \'transparent\', \':hover\': \'var(--white30a)\' }');
        expect(styles).toContain('opacity: { default: 0.25, \':hover\': 0.25 }');
        expect(styles).toContain('flex: \'0 100000 auto\'');

        expect(row).toContain('characterListStyles.rowShell');
        expect(row).toContain('characterListStyles.rowContent');
        expect(row).toContain('characterListStyles.rowContentGrid');
        expect(row).toContain('characterListStyles.nameBlock');
        expect(row).toContain('characterListStyles.namePlaceholder');
        expect(row).toContain('characterListStyles.name');
        expect(row).toContain('characterListStyles.additionalInfo');
        expect(row).toContain('characterListStyles.avatarUrl');
        expect(folder).toContain('characterListStyles.rowShell');
        expect(folder).toContain('characterListStyles.rowContent');
        expect(folder).toContain('characterListStyles.nameBlock');
        expect(folder).toContain('characterListStyles.uselessRow');

        expect(toolbar).toContain('id="rm_buttons_container"');
        expect(toolbar).toContain('characterShellStyles.buttonsContainer');
        expect(panel).toContain('characterShellStyles.toolbarBackground');
        expect(panel).toContain('mobileShellStyles.sidePanel');
        expect(panel).toContain('characterListStyles.listScrollbar');
        expect(panel).toContain('authoringOwnerStyles.createBlockWithDeclarativeAuthoring');
        expect(panel).toContain('authoringOwnerStyles.authoringPanelDrawerScroll');
    });
});
