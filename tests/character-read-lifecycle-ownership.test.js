import { expect, vi, test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = relativePath => fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');

vi.doMock('../public/scripts/notifications.js', () => ({ default: { error: vi.fn(), warning: vi.fn() } }));
vi.doMock('../public/scripts/request-context.js', () => ({ getRequestHeaders: () => ({}) }));
vi.doMock('../public/scripts/character-lifecycle-shell-context.js', () => ({ requireCharacterLifecycleShellContext: () => shell }));
vi.doMock('../public/scripts/workspace-panels-react-bridge.js', () => ({ loadWorkspacePanelsModule: vi.fn() }));
vi.doMock('../public/scripts/character-authoring.js', () => ({ buildCharacterAuthoringFormData: vi.fn(), getCharacterAuthoringWriteUrl: vi.fn() }));
vi.doMock('../public/scripts/character-list-state.js', () => ({ getCharacterDeleteCandidates: vi.fn(), shouldRefreshCharacterAfterEdit: vi.fn() }));
vi.doMock('../public/scripts/character-external-media-authorization.js', () => ({
    captureCharacterAuthorizationClock: vi.fn(),
    characterAuthorizationChangedSince: vi.fn(() => false),
    hasPendingCharacterAuthorizationRevoke: vi.fn(() => false),
    invalidateCharacterExternalMediaAuthorization: vi.fn(),
    isCharacterAuthorizationRetired: vi.fn(() => false),
    reconcileCharacterAuthorizationBaseline: vi.fn(),
}));
vi.doMock('../public/scripts/utils.js', () => ({ escapeHtml: value => value, waitUntilCondition: vi.fn() }));
vi.doMock('../public/scripts/constants.js', () => ({ debounce_timeout: {} }));
vi.doMock('../public/scripts/world-cascade-dialog.js', () => ({ buildCascadeSectionHtml: vi.fn(), showDeleteConfirmWithCascade: vi.fn() }));
vi.doMock('../public/scripts/workspace-session-scope.js', () => ({ beginWorkspaceSessionScope: vi.fn(), isWorkspaceAbortError: vi.fn(() => false) }));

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
        readCharacter: vi.fn(async avatar => {
            onRead?.(avatar);
            return avatar === 'alice.png' ? { avatar, chat: 'fresh', shallow: false } : null;
        }),
        refreshCharacters: refreshCharacters ?? vi.fn(async () => {}),
        preserveLoadedCharacterChat: vi.fn(),
        replaceCharacterAt: vi.fn((index, character) => { records[index] = character; }),
        getCharacters: () => records,
        getCharacterId: () => shell.state.this_chid,
        warnCharacterMissingFromList: vi.fn(),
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
    const refreshCharacters = vi.fn(async () => 'refreshed');
    installReadPorts({ refreshCharacters });
    expect(await getCharacters()).toBe('refreshed');
});

test('character read/refresh implementations live in the lifecycle owner', () => {
    const lifecycleSource = read('app/lib/characters/character-lifecycle-context.js');
    expect(lifecycleSource).toContain('installCharacterReadPorts');
    expect(lifecycleSource).toContain('export async function getOneCharacter(');
    expect(lifecycleSource).toContain('export function getCharacters(');
    expect(lifecycleSource).toContain('export async function unshallowCharacter(');
});

test('st-context reverse imports no longer include character read/refresh commands', () => {
    const reverseContract = read('tests/helpers/script-js-reverse-import-contract.js');
    expect(reverseContract).not.toContain('getCharacters');
    expect(reverseContract).not.toContain('getOneCharacter');
    expect(reverseContract).not.toContain('unshallowCharacter');
});
