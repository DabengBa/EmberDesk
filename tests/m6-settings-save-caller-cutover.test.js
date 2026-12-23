import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';

const REPO_ROOT = new URL('../', import.meta.url);
const CALLERS = [
    'app/lib/generation/variables.js',
    'app/lib/settings/power-user.ts',
    'app/lib/dom/RossAscends-mods.ts',
    'app/lib/regex/regex-settings-migration.ts',
    'app/lib/regex/engine.ts',
    'app/lib/generation/tools/tool-bindings.js',
    'app/lib/generation/presets/samplerSelect.js',
];

test('native settings-save callers import only the lifecycle-owned settings entry', () => {
    for (const path of CALLERS) {
        const source = readFileSync(new URL(path, REPO_ROOT), 'utf8');
        expect(source).toMatch(/from '(?:\.\.?\/)+(?:settings\/)?(?:save-entry|workspace-settings)\.ts'/);
        expect(source).not.toMatch(/requestWorkspaceSettingsSave/);
        expect(source).toMatch(/requestSettingsSave(\(|\s*,)/);
    }
});
