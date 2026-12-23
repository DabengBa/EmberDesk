import { expect, vi, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

test('a stale settings response preserves authorization and concurrent edits while applying unchanged fields', () => {
    const source = stripTypeScriptTypes(readFileSync(new URL('../app/lib/settings/runtime.ts', import.meta.url), 'utf8'));
    const start = source.indexOf('        saveSettings: (');
    const end = source.indexOf('\n        hasSettingsConflict:', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const commandSource = source.slice(start, end).trim().replace(/,$/, '');
    const context = { powerUserSettings: { external_media_allowed_overrides: [], external_media_forbidden_overrides: ['a.png'], unchanged: 'before', concurrent: 'newer' }, chatCompletionSettings: {}, featureSettings: {} };
    const baseline = { power_user: { external_media_allowed_overrides: ['a.png'], external_media_forbidden_overrides: [], unchanged: 'before', concurrent: 'before' } };
    const create = new Function('oai_settings', 'power_user', 'feature_settings', 'eventSource', 'event_types', 'forceCharacterEditorTokenize', 'runtimeSettingsConflict', 'refreshOpenAIPresetService', 'runtimeSettingsPersistence', `return ({ ${commandSource} }).saveSettings;`);
    const refresh = vi.fn();
    const command = create(context.chatCompletionSettings, context.powerUserSettings, context.featureSettings, { emit: vi.fn() }, {}, vi.fn(), { hasConflict: () => false }, refresh, { publishForm: (_document, _revision, _paths, apply) => apply(() => true) });
    command({ power_user: { external_media_allowed_overrides: ['a.png'], external_media_forbidden_overrides: [], unchanged: 'saved', concurrent: 'stale' } }, baseline, 2);
    expect(context.powerUserSettings.external_media_allowed_overrides).toEqual([]);
    expect(context.powerUserSettings.external_media_forbidden_overrides).toEqual(['a.png']);
    expect(context.powerUserSettings.unchanged).toBe('saved');
    expect(context.powerUserSettings.concurrent).toBe('newer');
    expect(refresh).toHaveBeenCalledTimes(1);
});
