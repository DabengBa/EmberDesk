import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

const hostTemplates = fs.readFileSync(path.join(repoRoot, 'app/components/workspace/WorkspaceHostTemplates.tsx'), 'utf8');
const rowSource = fs.readFileSync(path.join(repoRoot, 'app/components/main-chat/MainChatMessageRow.tsx'), 'utf8');

const expectedMessageRowSpecs = [
    '[title]Message Actions;[aria-label]Message Actions',
    '[title]Translate message;[aria-label]Translate message',
    '[title]Generate Image;[aria-label]Generate Image',
    '[title]Narrate;[aria-label]Narrate',
    '[title]Create Branch;[aria-label]Create branch',
    '[title]Copy;[aria-label]Copy',
    '[title]Edit;[aria-label]Edit',
    '[title]Confirm;[aria-label]Confirm',
    '[title]Copy this message;[aria-label]Copy this message',
    '[title]Add a reasoning block;[aria-label]Add a reasoning block',
    '[title]Delete this message;[aria-label]Delete this message',
    '[title]Move message up;[aria-label]Move message up',
    '[title]Move message down;[aria-label]Move message down',
    '[title]Cancel;[aria-label]Cancel',
    'Thought for some time',
    '[title]Confirm Edit;[aria-label]Confirm Edit',
    '[title]Remove reasoning;[aria-label]Remove reasoning',
    '[title]Cancel edit;[aria-label]Cancel edit',
    '[title]Collapse all reasoning blocks;[aria-label]Collapse all reasoning blocks',
    '[title]Copy reasoning;[aria-label]Copy reasoning',
    '[title]Edit reasoning;[aria-label]Edit reasoning',
];

const expectedMessageRowTitles = [
    'Message Actions',
    'Translate message',
    'Generate Image',
    'Narrate',
    'Create branch',
    'Copy',
    'Edit',
    'Confirm',
    'Copy this message',
    'Add a reasoning block',
    'Delete this message',
    'Move message up',
    'Move message down',
    'Cancel',
    'Remove reasoning',
    'Cancel edit',
    'Collapse all reasoning blocks',
    'Copy reasoning',
    'Edit reasoning',
];

describe('main chat message row i18n parity', () => {
    test('legacy message_template is removed from WorkspaceHostTemplates', () => {
        expect(hostTemplates).not.toContain('id="message_template"');
    });

    test.each(expectedMessageRowSpecs.map(spec => [spec]))('React row preserves spec: %s', (spec) => {
        const jsxSpec = spec.replace(/&#10;/g, '\\n');
        const found = rowSource.includes(`data-i18n="${spec}"`)
            || rowSource.includes(`data-i18n="${jsxSpec}"`)
            || rowSource.includes(`data-i18n={'${jsxSpec}'}`)
            || rowSource.includes('translate(\'' + spec.replace(/'/g, '\\\'') + '\')')
            || rowSource.includes('translate("' + spec + '")');
        expect(found).toBe(true);
    });

    test('React row preserves message action title attributes verbatim', () => {
        for (const title of expectedMessageRowTitles) {
            expect(rowSource).toContain(`title="${title}"`);
        }
    });

    test('React row uses the shared i18n bridge for programmatic strings', () => {
        expect(rowSource).toContain('from \'../../lib/i18n/index.ts\'');
        expect(rowSource).toContain('translate(\'Translate message\')');
        expect(rowSource).not.toContain('翻译消息');
    });
});
