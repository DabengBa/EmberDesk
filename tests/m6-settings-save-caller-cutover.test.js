import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';

const REPO_ROOT = new URL('../', import.meta.url);
const CALLERS = [
    'app/lib/generation/variables.js',
    'public/scripts/power-user.js',
    'public/scripts/RossAscends-mods.js',
    'app/lib/regex/regex-settings-migration.js',
    'app/lib/regex/engine.js',
    'app/lib/generation/tools/tool-bindings.js',
    'app/lib/generation/presets/samplerSelect.js',
];

test('native settings-save callers import only the lifecycle-owned settings entry', () => {
    for (const path of CALLERS) {
        const source = readFileSync(new URL(path, REPO_ROOT), 'utf8');
        const expected = path.startsWith('app/') ? 'from \'../settings/save-entry.ts\'' : 'from \'/react/login/workspace/settings.js\'';
        expect(source).toContain(expected);
        expect(source).not.toMatch(/requestWorkspaceSettingsSave/);
        expect(source).toMatch(/requestSettingsSave(\(|\s*,)/);
    }
});
