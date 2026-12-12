import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from '@jest/globals';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

function read(relativePath) {
    return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

describe('unified character import confirmation dialog', () => {
    test('uses the prompt-runtime markdown renderer and preserves substitution', () => {
        const source = read('public/scripts/import-confirm-dialog.js');
        const importLine = source.split('\n').find(line => line.includes('from \'/react/login/workspace/prompt-runtime.js\''));

        expect(importLine).toContain('renderWorkspaceMarkdown');
        expect(importLine).toContain('substituteParams as substituteWorkspaceParams');
        expect(source).not.toContain('from \'/react/login/workspace/runtime.js\'');
        expect(source).toContain('renderWorkspaceMarkdown(substituteWorkspaceParams(text))');
    });

    test('Import All selects every option and submits the dialog', () => {
        const source = read('public/scripts/import-confirm-dialog.js');
        const importAllButtonStart = source.indexOf('text: t`Import All`');
        const importAllButtonEnd = source.indexOf('}],', importAllButtonStart);
        const importAllButtonSource = source.slice(importAllButtonStart, importAllButtonEnd);

        expect(importAllButtonStart).toBeGreaterThanOrEqual(0);
        expect(importAllButtonEnd).toBeGreaterThan(importAllButtonStart);
        expect(importAllButtonSource).toContain('result: POPUP_RESULT.AFFIRMATIVE');
        expect(importAllButtonSource).toContain('cb.checked = true');
        expect(importAllButtonSource).toContain('importAllChoices = {');
    });

    test('owns import confirmation styling at the compiled popup content seam', () => {
        const source = read('public/scripts/import-confirm-dialog.js');
        const runtime = read('app/components/local-dialogs/PopupRuntime.tsx');
        const styles = read('app/components/local-dialogs/import-confirm.styles.ts');

        expect(source).not.toContain('<style>');
        expect(source).toContain('class="import-confirm-dialog"');
        expect(source).toContain('class="import-opt-title"');
        expect(source).toContain('class="import-opt-char"');
        expect(source).toContain('class="import-opt-list"');
        expect(source).toContain('class="import-opt-item"');
        expect(source).toContain('class="import-opt-body"');
        expect(source).toContain('class="import-opt-label"');
        expect(source).toContain('class="import-opt-meta"');
        expect(source).toContain('class="import-opt-chip"');
        expect(source).toContain('class="import-opt-overwrite"');

        expect(runtime).toContain('styleImportConfirmContent');
        expect(runtime).toContain('.import-opt-item input[type="checkbox"]');
        expect(styles).toContain('.import-opt-item + .import-opt-item');
        expect(styles).toContain(':focus-within');
        expect(styles).toContain('color-mix(in srgb, var(--SmartThemeBorderColor) 65%, transparent)');
        expect(styles).toContain('var(--warning)');
        expect(source).toContain('document.querySelectorAll(\'.import-opt-item input[type=checkbox]\')');
        expect(source).toContain('escapeHtml(r.name)');
        expect(source).toContain('escapeHtml(tag)');
        expect(source).toContain('escapeHtml(w.worldBookName)');
        const popupStyles = read('app/components/local-dialogs/popup-layout.styles.ts');
        expect(popupStyles).toContain('\'@media (max-width: 480px)\'');
        expect(popupStyles).toContain('\':is(.popup-controls)\'');
        expect(popupStyles).toContain('flexWrap: \'wrap\'');
    });
});
