import { describe, expect, test } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const storePath = path.join(repoRoot, 'app/stores/workspace-settings-store.ts');
const backgroundPath = path.join(repoRoot, 'app/lib/settings/background.ts');

function runProbe(source) {
    return JSON.parse(execFileSync(
        process.execPath,
        ['--experimental-strip-types', '--input-type=module', '--eval', `
            import { createBackgroundSettingsController } from ${JSON.stringify(backgroundPath)};
            import { DEFAULT_BACKGROUND_SETTINGS, normalizeBackgroundSettings, resolveActiveBackgroundUrl } from ${JSON.stringify(storePath)};
            ${source}
        `],
        { cwd: repoRoot, encoding: 'utf8' },
    ));
}

describe('active background settings', () => {
    test('normalizes and round-trips only the active background settings', () => {
        const saved = {
            name: 'forest.jpg',
            url: 'url("backgrounds/forest.jpg")',
            fitting: 'contain',
            animation: true,
            sortOrder: 'z-a',
            thumbnailColumns: 8,
        };
        const result = runProbe(`
            const loaded = normalizeBackgroundSettings(${JSON.stringify(saved)});
            console.log(JSON.stringify({ loaded, normalized: normalizeBackgroundSettings(loaded) }));
        `);
        expect(result.loaded).toEqual({
            name: saved.name, url: saved.url, fitting: saved.fitting, animation: saved.animation,
        });
        expect(result.normalized).toEqual(result.loaded);
    });

    test('falls back to a transparent classic background when old settings are incomplete', () => {
        expect(runProbe('console.log(JSON.stringify(normalizeBackgroundSettings({ name: \'old.jpg\' })));')).toEqual({
            name: '__transparent.png', url: 'url("img/__transparent.png")', fitting: 'classic', animation: false,
        });
    });

    test('remaps the reserved transparent name to the bundled asset', () => {
        const result = runProbe(`
            console.log(JSON.stringify({
                stored: normalizeBackgroundSettings({ name: '__transparent.png', url: 'url("backgrounds/__transparent.png")', fitting: 'cover', animation: true }),
                custom: normalizeBackgroundSettings({ name: 'forest.jpg', url: 'url("backgrounds/forest.jpg")' }),
            }));
        `);
        expect(result.stored.url).toBe('url("img/__transparent.png")');
        expect(result.stored.fitting).toBe('cover');
        expect(result.stored.animation).toBe(true);
        expect(result.custom.url).toBe('url("backgrounds/forest.jpg")');
    });

    test('remaps a legacy per-chat transparent background', () => {
        const legacy = 'url("backgrounds/__transparent.png")';
        const result = runProbe(`
            console.log(JSON.stringify({
                custom: resolveActiveBackgroundUrl({ custom_background: '${legacy}' }, 'url("backgrounds/global.jpg")'),
                global: resolveActiveBackgroundUrl({}, '${legacy}'),
            }));
        `);
        expect(result.custom).toBe('url("img/__transparent.png")');
        expect(result.global).toBe('url("img/__transparent.png")');
    });

    test('prefers chat metadata and falls back to the global background after a lock is removed', () => {
        const metadata = { custom_background: 'url("custom/chat.jpg")', chat_backgrounds: ['custom/chat.jpg'] };
        const globalUrl = 'url("backgrounds/global.jpg")';
        const result = runProbe(`
            const bg1 = { style: { backgroundImage: '' }, dataset: {} };
            const fakeDocument = { getElementById: id => id === 'bg1' ? bg1 : null };
            const controller = createBackgroundSettingsController(fakeDocument);
            controller.load({ name: 'global.jpg', url: '${globalUrl}' });
            const metadata = ${JSON.stringify(metadata)};
            controller.apply(metadata);
            const custom = bg1.style.backgroundImage;
            delete metadata.custom_background;
            controller.apply(metadata);
            console.log(JSON.stringify({ custom, global: bg1.style.backgroundImage, metadata }));
        `);
        expect(result.custom).toBe(metadata.custom_background);
        expect(result.global).toBe(globalUrl);
        expect(result.metadata.chat_backgrounds).toEqual(['custom/chat.jpg']);
    });

    test('wires active settings into startup and the global settings payload without gallery fields', () => {
        const storeSource = fs.readFileSync(storePath, 'utf8');
        const backgroundSource = fs.readFileSync(backgroundPath, 'utf8');
        const settingsEntry = fs.readFileSync(path.join(repoRoot, 'app/lib/settings/workspace-settings.ts'), 'utf8');
        const startup = fs.readFileSync(path.join(repoRoot, 'app/lib/workspace-startup-orchestrator.ts'), 'utf8');
        const runtimeSource = fs.readFileSync(path.join(repoRoot, 'app/lib/settings/runtime.ts'), 'utf8');
        expect(storeSource).toContain('export const DEFAULT_BACKGROUND_SETTINGS = Object.freeze({');
        expect(settingsEntry).toContain('export function loadBackgroundSettings(');
        expect(runtimeSource).toContain('background: getBackgroundSettings,');
        expect(startup).toContain('eventSource.on(event_types.CHAT_CHANGED, refreshWorkspaceBackground);');
        expect(backgroundSource).toContain('style.backgroundImage = resolveActiveBackgroundUrl(chatMetadata, background.url)');
        expect(storeSource).not.toContain('sortOrder:');
        expect(storeSource).not.toContain('thumbnailColumns:');
    });

    test('restores Image Gallery translations', () => {
        const locale = JSON.parse(fs.readFileSync(path.join(repoRoot, 'public/locales/zh-cn.json'), 'utf8'));
        expect(locale['Show Gallery']).toBe('展示图库');
    });
});
