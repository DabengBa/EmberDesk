import fs from 'node:fs';

const read = path => fs.readFileSync(`../${path}`, 'utf8');

test('right navigation header presentation is owned by its React StyleX nodes', () => {
    const css = read('app/styles/workspace-effects.css');
    const panel = read('app/components/right-nav/RightNavPanel.tsx');
    const styles = [
        read('app/styles/character-contract.styles.ts'),
        read('app/styles/character-contract.character-shell-styles.styles.ts'),
    ].join('\n');
    for (const selector of ['#right-nav-panel-tabs', '#rm_PinAndTabs', '#rm_button_selected_ch']) {
        for (const line of css.split('\n').filter(line => line.includes(selector))) {
            expect(line).toMatch(/^#right-nav-panel\[data-menu-type='character_edit'\] /);
        }
    }
    for (const name of ['headerTabs', 'pinAndTabs', 'selectedCharacter', 'selectedCharacterHeading']) {
        expect(panel).toContain(`characterShellStyles.${name}`);
        expect(styles).toContain(`${name}:`);
    }
    expect(panel).toContain('<Heading level={2} id="selected_character_heading" {...stylex.props(characterShellStyles.selectedCharacterHeading)}');
    expect(panel).toContain('stylex.props(characterShellStyles.selectedCharacterAction)');
});
