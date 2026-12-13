import { expect, test } from '@jest/globals';
import { readRepoFile } from './helpers/frontend-compatibility-contract.js';

const host = readRepoFile('app/components/workspace/WorkspaceHost.tsx');
const regexInit = readRepoFile('public/scripts/extensions/regex/index.js');
const script = readRepoFile('app/lib/settings/runtime.js');
const startup = readRepoFile('app/lib/workspace-startup.ts');

test('WorkspaceHost delegates only the Regex drawer to the declarative owner', () => {
    expect(host).toContain('import { WorkspaceRegexPanel } from \'./WorkspaceRegexPanel\';');
    expect(host).toMatch(/<div id="RegexPanel"[\s\S]*?<WorkspaceRegexPanel \/>\s*<\/div>/);
    expect(host).not.toContain('mountRegexSettings');
    expect(host).toContain('<WorkspaceSettingsPanel />');
});

test('the regex owner stays lazy and listens for feature publication', () => {
    const owner = readRepoFile('app/components/workspace/WorkspaceRegexPanel.tsx');
    expect(owner).toContain('const RegexSettingsPanel = lazy(() => import(\'../regex/RegexSettingsPanel\')');
    expect(owner).toContain('\'emberdesk:regex-panel-props\'');
    expect(owner).not.toContain('from \'../regex/RegexSettingsPanel\'');
    expect(regexInit).toContain('\'emberdesk:regex-panel-props\'');
    expect(regexInit).not.toContain('mountRegexSettings(');
});

test('public regex command and deferred feature timing are preserved', () => {
    expect(readRepoFile('app/compat/workspace-commands.ts')).toContain('openRegex(): CommandResult;');
    const entry = readRepoFile('app/components/workspace/workspace-entry.ts');
    expect(entry).toContain('regex: openWorkspaceShellRegex');
    expect(startup).toContain('ports.measure(\'deferred.coreFeatureInit\'');
    expect(startup).toContain('queueMicrotask(ports.startDeferred)');

    expect(entry).toContain('emitAppReady,');
    expect(readRepoFile('app/compat/workspace-startup-native.ts')).toContain('emitAppReady: () => eventSource.emit(event_types.APP_READY)');
    expect(entry).toContain('hydrateRoute: () => completeWorkspaceRouteHydration(');
    expect(script).not.toContain('createWorkspaceReadyBindings');
    expect(entry).toContain('startDeferred: deps.deferredStartup.start');
    expect(script).not.toContain('createDeferredWorkspaceStartup({');
});
