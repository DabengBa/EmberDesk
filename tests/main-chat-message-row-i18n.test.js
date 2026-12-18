import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

const indexHtml = fs.readFileSync(path.join(repoRoot, 'app/components/workspace/WorkspaceHostTemplates.tsx'), 'utf8');
const rowSource = fs.readFileSync(path.join(repoRoot, 'app/components/main-chat/MainChatMessageRow.tsx'), 'utf8');

function extractTemplateRegion(source, startMarker, endMarker) {
    const start = source.indexOf(startMarker);
    const end = source.indexOf(endMarker, start);
    if (start === -1 || end === -1) {
        throw new Error(`Template region not found: ${startMarker} .. ${endMarker}`);
    }
    return source.slice(start, end);
}

describe('main chat message row i18n parity', () => {
    const template = extractTemplateRegion(indexHtml, 'id="message_template"', 'id="bogus_folder_template"');
    const templateSpecs = [...template.matchAll(/data-i18n="([^"]+)"/g)].map(m => m[1]);

    test('message template exposes data-i18n specs', () => {
        expect(templateSpecs).toEqual(expect.arrayContaining([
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
        ]));
    });

    test.each(templateSpecs.map(spec => [spec]))('React row preserves spec: %s', (spec) => {
        // JSX writes multi-line attribute values with real newlines instead of &#10; entities.
        const jsxSpec = spec.replace(/&#10;/g, '\\n');
        // React-owned text resolves through translate() at render time so the
        // live locale drives it; attribute specs still resolve through the
        // legacy observer.
        const found = rowSource.includes(`data-i18n="${spec}"`)
            || rowSource.includes(`data-i18n="${jsxSpec}"`)
            || rowSource.includes(`data-i18n={'${jsxSpec}'}`)
            || rowSource.includes('translate(\'' + spec.replace(/'/g, '\\\'') + '\')')
            || rowSource.includes('translate("' + spec + '")');
        expect(found).toBe(true);
    });

    test('React row preserves template title attributes verbatim', () => {
        const templateTitles = [...new Set([...template.matchAll(/title="([^"]+)"/g)].map(m => m[1]))];
        for (const title of templateTitles) {
            expect(rowSource).toContain(`title="${title}"`);
        }
    });

    test('React row uses the shared i18n bridge for programmatic strings', () => {
        expect(rowSource).toContain('from \'../../lib/i18n/index.ts\'');
        expect(rowSource).toContain('translate(\'Translate message\')');
        expect(rowSource).not.toContain('翻译消息');
    });
});
