import fs from 'node:fs';

test('composer layout is owned by its React StyleX surface', () => {
    const css = fs.readFileSync('../app/styles/workspace-effects.css', 'utf8');
    const component = fs.readFileSync('../app/components/composer/ChatComposerFields.tsx', 'utf8');
    const styles = fs.readFileSync('../app/styles/composer.styles.ts', 'utf8');
    for (const name of ['formItems', 'textareaWrap', 'leftControls', 'rightControls']) {
        expect(component).toContain(`composerStyles.${name}`);
        expect(styles).toContain(`${name}:`);
    }
    for (const selector of ['#nonQRFormItems {', '#leftSendForm,\n#rightSendForm {', '#leftSendForm {', '#rightSendForm {', '.send_textarea_wrap {']) {
        expect(css).not.toContain(selector);
    }
});
