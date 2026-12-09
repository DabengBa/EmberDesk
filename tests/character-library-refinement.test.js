import fs from 'node:fs';

const read = path => fs.readFileSync(`../${path}`, 'utf8');

test('library count sits beside search and favorite does not masquerade as current', () => {
    const toolbar = read('app/components/character-library/CharacterLibraryToolbar.tsx');
    const row = read('app/components/character-library/CharacterLibraryCharacterRow.tsx');
    expect(toolbar).toContain('state.resultCount');
    expect(toolbar).not.toContain('rm_print_characters_pagination');
    expect(row).toContain('aria-current={model.isActive ?');
    expect(row).not.toContain('model.isFav && characterListStyles.rowFavorite,');
});
