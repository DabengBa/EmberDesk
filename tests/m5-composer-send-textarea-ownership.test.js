import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = relativePath => fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');

describe('composer send and textarea StyleX ownership', () => {
    const css = read('app/styles/workspace-effects.css');
    const styles = read('app/styles/composer.styles.ts');
    const component = read('app/components/composer/ChatComposer.tsx');
    const fields = read('app/components/composer/ChatComposerFields.tsx');
    const host = read('app/components/workspace/WorkspaceHost.tsx');

    test('shell, send controls and textarea use composer StyleX owners', () => {
        for (const key of ['shell', 'sendButton', 'stopButton', 'optionsButton', 'textarea', 'textareaFocus']) {
            expect(styles).toContain(`${key}:`);
        }
        expect(host).toContain('composerStyles.shell');
        expect(fields).toContain('composerStyles.sendButton');
        expect(fields).toContain('composerStyles.stopButton');
        expect(fields).toContain('composerStyles.optionsButton');
        expect(fields).toContain('composerStyles.textarea');
        expect(fields).toContain('composerStyles.textareaFocus');
    });

    test('legacy id and state hooks remain available to native code', () => {
        expect(host).toContain("mergeSx('no-connection', composerStyles.mobileForm, composerStyles.shell)");
        expect(fields).toMatch(/id="options_button"[\s\S]*?className="interactable"/);
        expect(fields).toMatch(/id="mes_stop"[\s\S]*?className="mes_stop"/);
        expect(fields).toMatch(/id="send_but"[\s\S]*?className="interactable" style=\{isDisconnected \? \{ display: 'none' \} : undefined\}/);
        expect(styles).toContain("':is(#send_form.no-connection)'");
        expect(styles).toContain("':is(#send_form.composer-send-blocked)'");
        expect(styles).toContain("':is(#send_form:has(#send_textarea:focus-visible))'");
        expect(styles).toContain("':is(body[data-workspace-generation-running] #send_form .mes_stop)'");
        expect(styles).toContain("':is(body[data-workspace-generation-running] #rightSendForm > #send_but)'");
        expect(styles).toContain("':is(#send_textarea):focus'");
        expect(styles).toContain("':is(#send_textarea):focus-visible'");
    });

    test('migrated composer selectors are removed from the raw stylesheet', () => {
        for (const selector of [
            '#send_form:not([hidden]) {',
            '#send_form.no-connection {',
            '@keyframes composer-send-blocked-flash {',
            '#send_form.composer-send-blocked {',
            '#rightSendForm>:is(div, button):not(.mes_stop),',
            '#rightSendForm>:is(div,button):hover,',
            '#rightSendForm>#send_but {',
            '#send_form .mes_stop {',
            'body[data-workspace-generation-running] #send_form .mes_stop {',
            'body[data-workspace-generation-running] #rightSendForm > #send_but {',
            '#options_button {',
            '#send_textarea {',
            '#send_textarea:placeholder-shown {',
            '#send_textarea:focus {',
            '#send_textarea:focus-visible {',
            '#send_form:has(#send_textarea:focus-visible) {',
            '#send_textarea::placeholder {',
        ]) {
            expect(css).not.toContain(selector);
        }
        expect(styles).toContain("':is(#send_textarea)::placeholder'");
        expect(styles).toContain("':is(#send_form:not([hidden]))'");
    });
});
