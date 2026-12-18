/* global document */
import { beforeEach, expect, vi, test } from 'vitest';

vi.doMock('../public/scripts/notifications.js', () => ({ default: new Proxy({}, { get: (_target, key) => globalThis.toastr?.[key] }) }));

const characters = [];
const fetchMock = vi.fn();
const getCharacters = vi.fn();
const favsToHotswap = vi.fn();
const emit = vi.fn(() => Promise.resolve());
const acknowledgeLegacyCharacterWrite = vi.fn();


vi.doMock('../public/scripts/events.js', () => ({ eventSource: { on: vi.fn(), emit }, event_types: {} }));
vi.doMock('../public/scripts/character-lifecycle-service.js', () => ({ acknowledgeLegacyCharacterWrite }));
vi.doMock('../public/scripts/request-context.js', () => ({ getRequestHeaders: () => ({ 'Content-Type': 'application/json' }) }));
vi.doMock('../public/scripts/RossAscends-mods.js', () => ({ favsToHotswap }));
vi.doMock('../public/scripts/action-loader.js', () => ({ loader: {}, ToastMode: {} }));
vi.doMock('../public/scripts/popup.js', () => ({ POPUP_TYPE: {}, POPUP_RESULT: {}, Popup: class {} }));
vi.doMock('../public/scripts/world-cascade-dialog.js', () => ({ buildCascadeSectionHtml: vi.fn(), captureCascadeChoices: vi.fn() }));
vi.doMock('../public/scripts/utils.js', () => ({ waitUntilCondition: vi.fn() }));
vi.doMock('../public/scripts/constants.js', () => ({ debounce_timeout: { extended: 1 } }));
vi.doMock('../public/scripts/tags.js', () => ({
    createBulkTagEditorRuntime: vi.fn(), openCharacterTagManager: vi.fn(),
    getTagKeyForEntity: vi.fn(), getTagsList: vi.fn(), printTagList: vi.fn(),
    tag_map: {}, compareTagsForSort: vi.fn(), removeTagFromMap: vi.fn(), importTags: vi.fn(), tag_import_setting: {},
}));
vi.doMock('../public/scripts/i18n.js', () => ({ t: parts => parts.join(''), translate: text => text }));

const { BulkEditOverlay, BulkEditOverlayState, CharacterContextMenu } = await import('../public/scripts/BulkEditOverlay.js');
const { registerCharacterLifecycleShellContext } = await import('../public/scripts/character-lifecycle-shell-context.js');
const overlay = new BulkEditOverlay();
const character = (name, avatar, fav = false) => ({ name, avatar, fav, canonical_card_version: `${avatar}-version`, data: { extensions: { fav } } });
const deferred = () => {
    let resolve, reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
};

beforeEach(async () => {
    registerCharacterLifecycleShellContext({
        state: { get characters() { return characters; } },
        getCharacters, syncReactCharacterLibraryToolbarState: vi.fn(),
    });
    characters.splice(0);
    overlay.selectedCharacters.splice(0);
    fetchMock.mockReset();
    getCharacters.mockReset().mockResolvedValue(undefined);
    favsToHotswap.mockReset().mockResolvedValue(undefined);
    emit.mockClear();
    acknowledgeLegacyCharacterWrite.mockClear();
    globalThis.fetch = fetchMock;
    globalThis.toastr = { error: vi.fn() };
    globalThis.document = { getElementById: vi.fn(() => null) };
    overlay.selectState();
    await Promise.resolve();
});

test('real bulk handler never toggles the replacement row after the selected character moves', async () => {
    const alpha = character('Alpha', 'a.png');
    const beta = character('Beta', 'b.png');
    characters.push(alpha, beta);
    overlay.selectedCharacters.push(0);
    const request = deferred();
    fetchMock.mockReturnValue(request.promise);
    const betaRow = { classList: { toggle: vi.fn() } };
    document.getElementById.mockReturnValue(betaRow);

    const pending = overlay.handleContextMenuFavorite();
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledWith('/api/characters/merge-attributes', expect.objectContaining({
        method: 'POST', headers: { 'Content-Type': 'application/json' },
    }));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
        name: 'Alpha', avatar: 'a.png', expected_card_json: 'a.png-version', data: { extensions: { fav: true } }, fav: true,
    });
    characters.splice(0, 2, beta, alpha);
    request.resolve({ ok: true, json: async () => ({ canonical_card_version: 'updated-version' }) });
    await pending;

    expect(alpha.canonical_card_version).toBe('updated-version');
    expect(acknowledgeLegacyCharacterWrite).toHaveBeenCalledWith('a.png', 'a.png-version', 'updated-version', { favorite: true });

    expect(betaRow.classList.toggle).not.toHaveBeenCalled();
    expect(getCharacters).toHaveBeenCalledTimes(1);
    expect(favsToHotswap).toHaveBeenCalledTimes(1);
    expect(overlay.state).toBe(BulkEditOverlayState.browse);
});

test('single favorite resolves after its row is unmounted, rather than rejecting', async () => {
    characters.push(character('Alpha', 'a.png'));
    const request = deferred();
    fetchMock.mockReturnValue(request.promise);
    const pending = CharacterContextMenu.favorite(0);
    request.resolve({ ok: true, json: async () => ({ canonical_card_version: 'updated-version' }) });
    await expect(pending).resolves.toBeUndefined();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).avatar).toBe('a.png');
});

test('HTTP failure preserves the error message and never toggles a row', async () => {
    characters.push(character('Alpha', 'a.png', true));
    const row = { classList: { toggle: vi.fn() } };
    document.getElementById.mockReturnValue(row);
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ message: 'Denied', error: 'fav' }) });
    await expect(CharacterContextMenu.favorite(0)).resolves.toBeUndefined();
    await Promise.resolve();
    expect(globalThis.toastr.error).toHaveBeenCalledWith('Character not saved. Error: Denied. Field: fav');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).fav).toBe(false);
    expect(row.classList.toggle).not.toHaveBeenCalled();
});

test('mixed success, HTTP failure and network rejection still run the bulk completion flow', async () => {
    characters.push(character('Alpha', 'a.png'), character('Beta', 'b.png'), character('Gamma', 'c.png'));
    overlay.selectedCharacters.push(0, 1, 2);
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ canonical_card_version: 'updated-version' }) })
        .mockResolvedValueOnce({ ok: false, json: async () => ({ message: 'Denied', error: 'fav' }) })
        .mockRejectedValueOnce(new Error('offline'));
    const row = { classList: { toggle: vi.fn() } };
    document.getElementById.mockReturnValue(row);
    await overlay.handleContextMenuFavorite();
    expect(fetchMock.mock.calls.map(call => JSON.parse(call[1].body).avatar)).toEqual(['a.png', 'b.png', 'c.png']);
    expect(globalThis.toastr.error).toHaveBeenCalledWith('Character not saved. Error: Denied. Field: fav');
    expect(row.classList.toggle).not.toHaveBeenCalled();
    expect(getCharacters).toHaveBeenCalledTimes(1);
    expect(favsToHotswap).toHaveBeenCalledTimes(1);
    expect(overlay.state).toBe(BulkEditOverlayState.browse);
});

test('single network failure remains a rejected operation', async () => {
    characters.push(character('Alpha', 'a.png'));
    fetchMock.mockRejectedValue(new Error('offline'));
    await expect(CharacterContextMenu.favorite(0)).rejects.toThrow('offline');
});
