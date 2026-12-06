import { expect, jest, test } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = relativePath => fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');

jest.unstable_mockModule('../public/scripts/notifications.js', () => ({ default: { error: jest.fn(), warning: jest.fn() } }));
jest.unstable_mockModule('../public/scripts/request-context.js', () => ({ getRequestHeaders: () => ({}) }));
jest.unstable_mockModule('../public/scripts/character-lifecycle-shell-context.js', () => ({ requireCharacterLifecycleShellContext: () => shell }));
jest.unstable_mockModule('../public/scripts/workspace-panels-react-bridge.js', () => ({ loadWorkspacePanelsModule: jest.fn() }));
jest.unstable_mockModule('../public/scripts/character-authoring.js', () => ({ buildCharacterAuthoringFormData: jest.fn(), getCharacterAuthoringWriteUrl: jest.fn() }));
jest.unstable_mockModule('../public/scripts/character-list-state.js', () => ({ getCharacterDeleteCandidates: jest.fn(), shouldRefreshCharacterAfterEdit: jest.fn() }));
jest.unstable_mockModule('../public/scripts/character-external-media-authorization.js', () => ({
    captureCharacterAuthorizationClock: jest.fn(),
    characterAuthorizationChangedSince: jest.fn(() => false),
    hasPendingCharacterAuthorizationRevoke: jest.fn(() => false),
    invalidateCharacterExternalMediaAuthorization: jest.fn(),
    isCharacterAuthorizationRetired: jest.fn(() => false),
    reconcileCharacterAuthorizationBaseline: jest.fn(),
}));
jest.unstable_mockModule('../public/scripts/utils.js', () => ({ escapeHtml: value => value, waitUntilCondition: jest.fn() }));
jest.unstable_mockModule('../public/scripts/constants.js', () => ({ debounce_timeout: {} }));
jest.unstable_mockModule('../public/scripts/world-cascade-dialog.js', () => ({ buildCascadeSectionHtml: jest.fn(), showDeleteConfirmWithCascade: jest.fn() }));
jest.unstable_mockModule('../public/scripts/workspace-session-scope.js', () => ({ beginWorkspaceSessionScope: jest.fn(), isWorkspaceAbortError: jest.fn(() => false) }));

const defaultState = { characters: [], this_chid: undefined, chat_metadata: {} };
const shell = { state: defaultState };

const {
    installCharacterReadPorts,
    getCharacters,
    getOneCharacter,
    unshallowCharacter,
} = await import('../app/lib/characters/character-lifecycle-service.js');

function installReadPorts({ onRead, refreshCharacters } = {}) {
    const records = shell.state.characters;
    const ports = {
        readCharacter: jest.fn(async avatar => {
            onRead?.(avatar);
            return avatar === 'alice.png' ? { avatar, chat: 'fresh', shallow: false } : null;
        }),
        refreshCharacters: refreshCharacters ?? jest.fn(async () => {}),
        preserveLoadedCharacterChat: jest.fn(),
        replaceCharacterAt: jest.fn((index, character) => { records[index] = character; }),
        getCharacters: () => records,
        getCharacterId: () => shell.state.this_chid,
        warnCharacterMissingFromList: jest.fn(),
    };
    installCharacterReadPorts(ports);
    return { ports, getRecords: () => records };
}

test('getOneCharacter replaces the captured character and rejects a newer snapshot', async () => {
    let replace;
    installReadPorts({
        onRead: () => {
            replace = [{ avatar: 'alice.png', chat: 'replaced', shallow: false }];
            shell.state.characters = replace;
        },
    });
    shell.state.characters = [{ avatar: 'alice.png', chat: 'old', shallow: true }];
    const staleResult = await getOneCharacter('alice.png');
    expect(staleResult).toBe(false);
    expect(replace[0]).toEqual({ avatar: 'alice.png', chat: 'replaced', shallow: false });

    shell.state.characters = [{ avatar: 'alice.png', chat: 'old', shallow: true }];
    const { getRecords } = installReadPorts();
    const ok = await getOneCharacter('alice.png');
    expect(ok).toBe(true);
    expect(getRecords()[0]).toEqual({ avatar: 'alice.png', chat: 'fresh', shallow: false });
});

test('unshallowCharacter loads only shallow characters with an avatar', async () => {
    shell.state.characters = [{ avatar: 'alice.png', shallow: true }];
    const { ports } = installReadPorts();
    await unshallowCharacter(0);
    expect(ports.readCharacter).toHaveBeenCalledWith('alice.png');

    ports.readCharacter.mockClear();
    shell.state.characters = [{ avatar: 'alice.png', shallow: false, fromSnapshot: true }];
    await unshallowCharacter(0);
    expect(ports.readCharacter).not.toHaveBeenCalled();
});

test('getCharacters delegates to the installed refresh port', async () => {
    const refreshCharacters = jest.fn(async () => 'refreshed');
    installReadPorts({ refreshCharacters });
    expect(await getCharacters()).toBe('refreshed');
});

test('script.js no longer owns character read/refresh implementations', () => {
    const scriptSource = read('public/script.js');
    expect(scriptSource).not.toContain('export async function getOneCharacter(');
    expect(scriptSource).not.toContain('export function getCharacters(');
    expect(scriptSource).not.toContain('export async function unshallowCharacter(');
    expect(scriptSource).toContain('installCharacterReadPorts({');
    expect(scriptSource).toContain('export { getCharacters, getOneCharacter, unshallowCharacter } from \'/react/login/workspace/character-lifecycle.js\';');
});

test('st-context reverse imports no longer include character read/refresh commands', () => {
    const reverseContract = read('tests/helpers/script-js-reverse-import-contract.js');
    expect(reverseContract).not.toContain('getCharacters');
    expect(reverseContract).not.toContain('getOneCharacter');
    expect(reverseContract).not.toContain('unshallowCharacter');
});
