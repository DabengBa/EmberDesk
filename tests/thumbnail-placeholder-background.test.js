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

describe('thumbnail placeholder background', () => {
    test('avatar image owners include the theme placeholder background', () => {
        const styles = read('app/styles/character-contract.character-list-styles.styles.ts');
        const rightNav = read('app/components/right-nav/RightNavPanel.tsx');
        expect(styles).toMatch(/inlineAvatarImage:\s*\{[^}]*backgroundColor: 'var\(--SmartThemeBlurTintColor\)'/);
        expect(rightNav).toMatch(/avatarImage:\s*\{[^}]*backgroundColor: 'var\(--SmartThemeBlurTintColor\)'/);
    });
});
