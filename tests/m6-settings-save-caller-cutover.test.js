import { expect, test } from '@jest/globals';
import { readFileSync } from 'node:fs';

const REPO_ROOT = new URL('../', import.meta.url);
const CALLERS = [
    'public/scripts/variables.js',
    'public/scripts/power-user.js',
    'public/scripts/util/AccountStorage.js',
    'public/scripts/RossAscends-mods.js',
    'public/scripts/extensions/regex/regex-settings-migration.js',
    'public/scripts/extensions/regex/engine.js',
    'public/scripts/tool-bindings.js',
    'public/scripts/samplerSelect.js',
];

test('native settings-save callers import only the lifecycle-owned settings entry', () => {
    for (const path of CALLERS) {
        const source = readFileSync(new URL(path, REPO_ROOT), 'utf8');
        expect(source).toContain('from \'/react/login/workspace/settings.js\'');
        expect(source).not.toMatch(/requestWorkspaceSettingsSave/);
        expect(source).toMatch(/requestSettingsSave(\(|\s*,)/);
    }
});
