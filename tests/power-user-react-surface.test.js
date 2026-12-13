import { describe, expect, test } from '@jest/globals';
import { readRepoFile } from './helpers/frontend-compatibility-contract.js';

describe('merged message-rendering settings (former user-settings drawer)', () => {
    test('Frontend Frames fields are bound into the settings form; the separate drawer is gone', () => {
        const surface = readRepoFile('app/components/settings/SettingsSurface.tsx') + readRepoFile('app/components/settings/SettingsSurfaceSections.tsx');
        const helpers = readRepoFile('app/lib/settings-helpers.js');
        const indexHtml = readRepoFile('app/components/workspace/WorkspaceHost.tsx');
        const powerUser = readRepoFile('public/scripts/power-user.js');
        const settingsRuntime = readRepoFile('app/lib/settings/runtime.js');

        // Every former drawer control is now a React-bound form field on the
        // providers tab, mapped to power_user.frontend_frames.* in the doc.
        for (const settingsPath of [
            'power_user.frontend_frames.enabled',
            'power_user.frontend_frames.depth',
            'power_user.frontend_frames.depth_ignore_hidden',
            'power_user.frontend_frames.collapse_code_block',
            'power_user.frontend_frames.skip_highlight',

        ]) {
            expect(helpers).toContain(`settingsPath: '${settingsPath}'`);
        }
        for (const formPath of [
            'rendering.frontendFramesEnabled',
            'rendering.frontendFramesDepth',
            'rendering.frontendFramesDepthIgnoreHidden',
            'rendering.frontendFramesCollapseCodeBlock',
            'rendering.frontendFramesSkipHighlight',

        ]) {
            expect(surface).toContain(`name="${formPath}"`);
        }

        // The retired drawer host, icon, mount path, and legacy per-element
        // bindings are gone; the runtime openWorkspaceDrawer command went with
        // them.
        expect(indexHtml).not.toContain('id="user-settings-block"');
        expect(indexHtml).not.toContain('id="user-settings-button"');
        expect(powerUser).not.toContain('mountPowerUserPanel');
        expect(powerUser).not.toContain('$(\'#frontend_frames_');
        expect(settingsRuntime).not.toContain('mountPowerUserPanel');
        expect(settingsRuntime).not.toContain('USNavOpened');
        expect(settingsRuntime).not.toContain('openWorkspaceDrawer');

        // In-memory normalization stays: consumers read
        // power_user.frontend_frames without a settings-form round-trip.
        expect(powerUser).toContain('normalizeFrontendFramesSettings');
        expect(powerUser).toContain('DEFAULT_FRONTEND_FRAME_SETTINGS');

        expect(powerUser).toContain('import { chat } from \'/react/login/workspace/chat-state.js\';');
        expect(powerUser).toContain('const firstMessage = chat[0];');
        expect(powerUser).not.toMatch(/getWorkspaceChat\s*\(/);

        // The streaming preview is retired, so its toggle and stored key are gone
        // from every settings surface — no inert option is offered. The helper may
        // only mention the key to strip it from a saved document.
        expect(helpers).not.toContain('frontendFramesAllowStreaming');
        expect(helpers).not.toContain('settingsPath: \'power_user.frontend_frames.allow_streaming\'');
        for (const retired of ['allow_streaming', 'frontendFramesAllowStreaming', 'Render while streaming']) {
            expect(surface).not.toContain(retired);
        }
    });
});
