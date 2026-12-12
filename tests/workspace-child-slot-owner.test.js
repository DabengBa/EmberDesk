import { strict as assert } from 'node:assert';
import { test } from '@jest/globals';
import { readFileSync } from 'node:fs';

import { loadTsModule } from './helpers/load-ts-module.mjs';

test('workspace child slot routing and lifecycle are owned by the typed drawer domain', async () => {
    const domain = await loadTsModule('app/lib/workspace-drawer-domain.ts');
    assert.equal(typeof domain.getWorkspaceChildSlotHostId, 'function');
    assert.equal(typeof domain.closeWorkspaceChildSlot, 'function');
    assert.equal(typeof domain.workspaceChildSlotHostIds, 'object');
    assert.deepEqual(domain.workspaceChildSlotHostIds, {
        characterLibrary: 'right-nav-panel',
        worldInfo: 'WorldInfo',
        characterAuthoring: 'right-nav-panel',
        regex: 'RegexPanel',
        promptManager: 'left-nav-panel',
        settings: 'SettingsPanel',
    });
});

test('typed slot lifecycle closes through the installed service and clears deferred React snapshots', async () => {
    const domainModule = await loadTsModule('app/lib/workspace-drawer-domain.ts');
    const closed = [];
    const service = {
        close: (hostId, options) => {
            closed.push([hostId, options]);
            return true;
        },
        setPinned: () => {},
    };
    const cleared = [];
    domainModule.installWorkspaceChildSlotOwner(domainModule.createWorkspaceChildSlotOwner({
        drawer: service,
        clearWorldInfoProps: () => cleared.push('worldInfo'),
        clearCharacterAuthoringProps: () => cleared.push('characterAuthoring'),
    }));

    assert.deepEqual(domainModule.closeWorkspaceChildSlot('worldInfo', { force: true }), {
        kind: 'worldInfo',
        mounted: false,
        status: 'closed',
    });
    assert.deepEqual(closed, [['WorldInfo', { force: true }]]);
    assert.deepEqual(cleared, ['worldInfo']);

    closed.length = 0;
    assert.deepEqual(domainModule.closeWorkspaceChildSlot('characterAuthoring', { force: true }), {
        kind: 'characterAuthoring',
        mounted: false,
        status: 'closed',
    });
    assert.deepEqual(closed, [['right-nav-panel', { force: true }]]);
    assert.deepEqual(cleared, ['worldInfo', 'characterAuthoring']);
});

test('shell delegates child slot routing and pin validation to the typed owner', () => {
    const domain = readFileSync(new URL('../app/lib/workspace-drawer-domain.ts', import.meta.url), 'utf8');
    const entry = readFileSync(new URL('../app/components/workspace/workspace-entry.ts', import.meta.url), 'utf8');
    assert.match(entry, /installWorkspaceChildSlotOwner\(createWorkspaceChildSlotOwner\(/);
    assert.doesNotMatch(entry, /function getWorkspaceChildSlotHostId\(/);
    assert.doesNotMatch(entry, /function deactivateWorkspaceChildSlotByKind\(/);
    assert.match(domain, /createWorkspaceShellPanelResult/);
    assert.match(domain, /function getWorkspaceChildSlotHostId\(/);
});
