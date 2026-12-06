import fs from 'node:fs';

const read = path => fs.readFileSync(`../${path}`, 'utf8');

test('right navigation header presentation is owned by its React StyleX nodes', () => {
    const css = read('app/styles/workspace-effects.css');
    const panel = read('app/components/right-nav/RightNavPanel.tsx');
    const styles = read('app/styles/character-contract.styles.ts');
    for (const selector of ['#right-nav-panel-tabs', '#rm_PinAndTabs', '#rm_button_selected_ch']) {
        expect(css).not.toContain(selector);
    }
    for (const name of ['headerTabs', 'pinAndTabs', 'selectedCharacter', 'selectedCharacterHeading']) {
        expect(panel).toContain(`characterShellStyles.${name}`);
        expect(styles).toContain(`${name}:`);
    }
    expect(panel).toContain('interactable ${stylex.props(characterShellStyles.selectedCharacterHeading)');
});
