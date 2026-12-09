import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtimeSource = fs.readFileSync(path.join(root, 'app/lib/settings/runtime.js'), 'utf8');
const lifecycleSource = fs.readFileSync(path.join(root, 'app/lib/settings/lifecycle.ts'), 'utf8');

describe('active character tab-state ownership', () => {
    test('settings runtime keeps only a thin setActiveCharacter adapter', () => {
        const start = runtimeSource.indexOf('export function setActiveCharacter(entityOrKey) {');
        expect(start).toBeGreaterThan(-1);
        const end = runtimeSource.indexOf('\n}', start);
        expect(end).toBeGreaterThan(start);
        const adapter = runtimeSource.slice(start, end + 2);

        expect(adapter).toContain('settingsLifecycle.setActiveCharacter(entityOrKey)');
        expect(adapter).not.toContain('sessionStorage');
        expect(adapter).not.toContain('getTagKeyForEntity');
    });

    test('session key and tab-state helpers live in the settings lifecycle owner', () => {
        expect(lifecycleSource).toContain('const TAB_ACTIVE_CHARACTER_STORAGE_KEY = \'emberdesk:tab-active-character\';');
        expect(lifecycleSource).toContain('function readTabActiveCharacter()');
        expect(lifecycleSource).toContain('function writeTabActiveCharacter(value: unknown): void');
        expect(lifecycleSource).toContain('update(activeCharacter);');
        expect(lifecycleSource).toContain('const activeCharacter = hasEntity ? getTagKeyForEntity(entityOrKey) : null;');
        expect(lifecycleSource).toContain('writeTabActiveCharacter(activeCharacter);');
    });

});
