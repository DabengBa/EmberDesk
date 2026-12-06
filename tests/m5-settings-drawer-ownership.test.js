import { expect, test } from '@jest/globals';
import { readRepoFile } from './helpers/frontend-compatibility-contract.js';

test('Settings drawer is declaratively owned and activated lazily', () => {
    const host = readRepoFile('app/components/workspace/WorkspaceHost.tsx');
    const owner = readRepoFile('app/components/workspace/WorkspaceSettingsPanel.tsx');
    const script = readRepoFile('public/script.js');
    expect(host).toMatch(/<div id="SettingsPanel"[\s\S]*?<WorkspaceSettingsPanel \/>/);
    expect(owner).toContain("lazy(() => import('../settings/SettingsSurface')");
    expect(script).not.toContain('mountReactSettingsPanel');
    expect(script).toContain('emberdesk:settings-panel-props');
});
