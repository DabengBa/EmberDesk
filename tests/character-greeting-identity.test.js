import { beforeEach, expect, vi, test } from 'vitest';

vi.doMock('../public/scripts/notifications.js', () => ({ default: { info: vi.fn(), success: vi.fn(), warning: vi.fn(), error: vi.fn(), clear: vi.fn() } }));

const state = { settingsReady: true, create_save: {}, characters: [{ avatar: 'a', canonical_card_version: 'v1' }], this_chid: 0, favsToHotswap: vi.fn(), chat: [], chat_metadata: {} };
const shell = {
    state,
    getCharacterWorldDraftIdentity: () => state.create_save,
    t: strings => strings.join(''),
    getCurrentCharacterAuthoringMode: () => 'edit',
    getCurrentCharacterAuthoringSource: () => state.characters[0],
    getDraftTagIds: vi.fn(() => []),
    applyCharacterAuthoringSaveModel: vi.fn(), getOneCharacter: vi.fn(),
    getFirstMessage: vi.fn((_text, options) => ({ mes: 'transformed new', extra: options?.recordGreetingIdentity ? { greeting_identity: { index: 0, text: 'new', rendered: 'transformed new' } } : {} })),
    clearChat: vi.fn(), printMessages: vi.fn(), saveChatConditional: vi.fn(),
    setTemporaryChatStatus: vi.fn(), select_rm_create: vi.fn(), formatCreatorNotes: () => '',
    timestampToMoment: () => ({ toISOString: () => '' }), updateFavButtonState: vi.fn(), getThumbnailUrl: () => '',
    setWorldInfoButtonClass: vi.fn(), checkEmbeddedWorld: vi.fn(), getCharacterSource: () => null, saveSettingsDebounced: vi.fn(),
};
vi.doMock('../public/scripts/events.js', () => ({ eventSource: { emit: vi.fn() }, event_types: {} }));
vi.doMock('../public/scripts/character-authoring.js', () => ({ buildCharacterAuthoringFormData: () => ({ get: () => 'a' }), getCharacterAuthoringWriteUrl: () => '/edit' }));
vi.doMock('../public/scripts/character-list-state.js', () => ({ getCharacterDeleteCandidates: vi.fn(), shouldRefreshCharacterAfterEdit: () => true }));
vi.doMock('../public/scripts/request-context.js', () => ({ getRequestHeaders: () => ({}) }));
vi.doMock('../public/scripts/utils.js', () => ({ escapeHtml: value => value, waitUntilCondition: vi.fn() }));
vi.doMock('../public/scripts/world-cascade-dialog.js', () => ({ buildCascadeSectionHtml: vi.fn(), showDeleteConfirmWithCascade: vi.fn() }));
vi.doMock('../public/scripts/character-lifecycle-shell-context.js', () => ({ requireCharacterLifecycleShellContext: () => shell }));
const lifecycle = await import('../public/scripts/character-lifecycle-service.js');
const { createOrEditCharacter, saveCharacterAuthoringFromPayload, select_selected_character } = lifecycle;

lifecycle.installCharacterReadPorts({
    readCharacter: vi.fn(async avatar => shell.getOneCharacter(avatar) ?? { avatar }),
    refreshCharacters: vi.fn(),
    preserveLoadedCharacterChat: vi.fn(),
    replaceCharacterAt: vi.fn(),
    getCharacters: () => state.characters,
    getCharacterId: () => state.this_chid,
    warnCharacterMissingFromList: vi.fn(),
});

beforeEach(() => {
    state.chat_metadata = {};
    state.chat = [];
    shell.getFirstMessage.mockClear();
    shell.saveChatConditional.mockClear();
    globalThis.document = {
        getElementById: id => id === 'form_create' ? { getAttribute: () => 'editcharacter', setAttribute: vi.fn() } : null,
        querySelector: () => null,
        querySelectorAll: () => [],
    };
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ canonical_card_version: 'v2' }) }));
    globalThis.CustomEvent = class CustomEvent {};
    globalThis.FormData = class FormData { get(key) { return key === 'avatar_url' ? 'a' : null; } set() {} delete() {} append() {} };
    globalThis.$ = () => ({ html() { return this; }, get() { return {}; }, attr() { return 'editcharacter'; }, val() { return this; }, clone() { return this; }, replaceWith() { return this; }, data() { return 0; } });
    select_selected_character(0, { switchMenu: false });
});

const paths = [
    ['authoring', () => saveCharacterAuthoringFromPayload({ fields: { name: 'Character' }, changedFields: ['firstMessage'], expectedCardJson: 'v1' })],
    ['legacy', () => createOrEditCharacter()],
];
test.each(paths)('%s preserves known greeting identity when regenerating', async (_name, save) => {
    state.chat = [{ mes: 'transformed old', extra: { greeting_identity: { index: 0, text: 'old', rendered: 'transformed old' } } }];
    await save();
    expect(state.chat[0].extra.greeting_identity).toEqual({ index: 0, text: 'new', rendered: 'transformed new' });
    expect(shell.saveChatConditional).toHaveBeenCalled();
});

test.each(paths)('%s does not infer identity for unknown or modified history', async (_name, save) => {
    for (const extra of [{}, { greeting_identity: { index: 0, text: 'old', rendered: 'different' } }]) {
        state.chat = [{ mes: 'transformed old', extra }];
        await save();
        expect(state.chat[0].extra.greeting_identity).toBeUndefined();
    }
});

test.each(paths)('%s leaves explicitly selected or tainted greetings untouched', async (_name, save) => {
    for (const metadata of [{ greeting: { index: 1, text: 'selected' } }, { tainted: true }]) {
        const message = { mes: 'transformed old', extra: { greeting_identity: { index: 0, text: 'old', rendered: 'transformed old' } } };
        state.chat = [message];
        state.chat_metadata = metadata;
        shell.saveChatConditional.mockClear();
        await save();
        expect(state.chat[0]).toBe(message);
        expect(shell.saveChatConditional).not.toHaveBeenCalled();
    }
});
