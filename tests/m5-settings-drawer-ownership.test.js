import { expect, test } from 'vitest';
import { readRepoFile } from './helpers/frontend-compatibility-contract.js';

test('Settings drawer is declaratively owned and activated lazily', () => {
    const host = readRepoFile('app/components/workspace/WorkspaceHost.tsx');
    const owner = readRepoFile('app/components/workspace/WorkspaceSettingsPanel.tsx');
    const script = readRepoFile('app/lib/settings/runtime.ts');
    expect(host).toMatch(/<(?:div|Stack) id="SettingsPanel"[\s\S]*?<WorkspaceSettingsPanel \/>/);
    expect(owner).toContain('lazy(() => import(\'../settings/SettingsSurface\')');
    expect(script).not.toContain('mountReactSettingsPanel');
    const settingsEntry = readRepoFile('app/lib/settings/workspace-settings.ts');
    expect(settingsEntry).toContain('export async function openWorkspaceSettingsDrawer(');
    const entry = readRepoFile('app/components/workspace/workspace-entry.ts');
    expect(entry).toMatch(/import \{[^}]*openWorkspaceSettingsDrawer[^}]*\} from '\.\.\/\.\.\/lib\/settings\/workspace-settings';/);
    expect(entry).toContain('openWorkspaceShellSettings: openWorkspaceSettingsDrawer');
    expect(owner).toContain('subscribeWorkspaceSettingsDrawer');
    expect(script).not.toContain('emberdesk:settings-panel-props');
});
