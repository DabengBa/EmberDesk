// Integration test: the app-owned settings entry and helper functions are the
// single owner for settings/connection state and its guarded persistence.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const storePath = path.join(repoRoot, 'app', 'stores', 'workspace-settings-store.ts');
const backgroundPath = path.join(repoRoot, 'app', 'lib', 'settings', 'background.ts');

function runProbe(source, { includeBackground = false } = {}) {
    const backgroundImports = includeBackground ? `
        import fs from 'node:fs';
        const backgroundSource = fs.readFileSync(${JSON.stringify(backgroundPath)}, 'utf8')
            .replace("from '../../stores/workspace-settings-store'", "from '${storePath}'")
            .replace(/^export type \\{ BackgroundSettings \\}.*$/m, '');
        const { createBackgroundSettingsController } = await import('data:text/javascript,' + encodeURIComponent(backgroundSource));
    ` : '';
    const script = `
        ${backgroundImports}
        import { createWorkspaceSettingsOwner, DEFAULT_BACKGROUND_SETTINGS, normalizeBackgroundSettings, resolveActiveBackgroundUrl } from ${JSON.stringify(storePath)};
        ${source}
    `;
    return JSON.parse(execFileSync(
        process.execPath,
        ['--experimental-strip-types', '--input-type=module', '--eval', script],
        { cwd: repoRoot, encoding: 'utf8' },
    ));
}

test('owns settings, connection state, abort controller and ready flag without duplicate state', () => {
    const result = runProbe(`
        const owner = createWorkspaceSettingsOwner();
        const initialAbort = owner.getAbortStatusCheck();
        const changed = [];
        owner.subscribe(() => changed.push(owner.getState().onlineStatus));
        const document = { main_api: 'legacy-openai' };
        owner.setSettings(document);

        owner.setOnlineStatus('connected');
        owner.setSettingsReady(true);
        owner.replaceStatusCheck('test cancel');
        owner.setOnlineStatus('no_connection');
        console.log(JSON.stringify({
            initialAbortIsController: initialAbort instanceof AbortController,
            settings: owner.getSettings(),
            ready: owner.isSettingsReady(),

            onlineStatus: owner.getOnlineStatus(),
            controllerReplaced: owner.getAbortStatusCheck() !== initialAbort,
            aborted: initialAbort.signal.aborted,
            changes: [...new Set(changed)],
        }));
    `);
    expect(result).toEqual({
        initialAbortIsController: true,
        settings: { main_api: 'legacy-openai' },
        ready: true,

        onlineStatus: 'no_connection',
        controllerReplaced: true,
        aborted: true,
        changes: expect.arrayContaining(['connected', 'no_connection']),
    });
});

test('normalizes and resolves active backgrounds with legacy transparency remapping', () => {
    expect(runProbe(`
        console.log(JSON.stringify({
            defaults: DEFAULT_BACKGROUND_SETTINGS,
            invalid: normalizeBackgroundSettings({ name: 'old.jpg' }),
            valid: normalizeBackgroundSettings({ name: '__transparent.png', url: 'url("backgrounds/__transparent.png")', fitting: 'cover', animation: true, sortOrder: 'ignored' }),
            customTransparent: resolveActiveBackgroundUrl({ custom_background: 'url("backgrounds/__transparent.png")' }, 'url("bg.jpg")'),
            global: resolveActiveBackgroundUrl({}, 'url("bg.jpg")'),
        }));
    `)).toEqual({
        defaults: { name: '__transparent.png', url: 'url("img/__transparent.png")', fitting: 'classic', animation: false },
        invalid: { name: '__transparent.png', url: 'url("img/__transparent.png")', fitting: 'classic', animation: false },
        valid: { name: '__transparent.png', url: 'url("img/__transparent.png")', fitting: 'cover', animation: true },
        customTransparent: 'url("img/__transparent.png")',
        global: 'url("bg.jpg")',
    });
});

test('background controller publishes fitting state and active image', () => {
    const source = fs.readFileSync(backgroundPath, 'utf8');
    expect(source).toContain('element.dataset.backgroundFitting = fitting');
    expect(source).toContain('style.backgroundImage');
});
