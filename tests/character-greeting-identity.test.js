import { beforeEach, expect, jest, test } from '@jest/globals';

jest.unstable_mockModule('../public/scripts/notifications.js', () => ({ default: { info: jest.fn(), success: jest.fn(), warning: jest.fn(), error: jest.fn(), clear: jest.fn() } }));

const state = { settingsReady: true, create_save: {}, characters: [{ avatar: 'a', canonical_card_version: 'v1' }], this_chid: 0, favsToHotswap: jest.fn(), chat: [], chat_metadata: {} };
const shell = {
    state,
    getCharacterWorldDraftIdentity: () => state.create_save,
    t: strings => strings.join(''),
    getCurrentCharacterAuthoringMode: () => 'edit',
    getCurrentCharacterAuthoringSource: () => state.characters[0],
    getDraftTagIds: jest.fn(() => []),
    applyCharacterAuthoringSaveModel: jest.fn(), getOneCharacter: jest.fn(),
    getFirstMessage: jest.fn((_text, options) => ({ mes: 'transformed new', extra: options?.recordGreetingIdentity ? { greeting_identity: { index: 0, text: 'new', rendered: 'transformed new' } } : {} })),
    clearChat: jest.fn(), printMessages: jest.fn(), saveChatConditional: jest.fn(),
    setTemporaryChatStatus: jest.fn(), select_rm_create: jest.fn(), formatCreatorNotes: () => '',
    timestampToMoment: () => ({ toISOString: () => '' }), updateFavButtonState: jest.fn(), getThumbnailUrl: () => '',
    setWorldInfoButtonClass: jest.fn(), checkEmbeddedWorld: jest.fn(), getCharacterSource: () => null, saveSettingsDebounced: jest.fn(),
};
jest.unstable_mockModule('../public/scripts/events.js', () => ({ eventSource: { emit: jest.fn() }, event_types: {} }));
jest.unstable_mockModule('../public/scripts/character-authoring.js', () => ({ buildCharacterAuthoringFormData: () => ({ get: () => 'a' }), getCharacterAuthoringWriteUrl: () => '/edit' }));
jest.unstable_mockModule('../public/scripts/character-list-state.js', () => ({ getCharacterDeleteCandidates: jest.fn(), shouldRefreshCharacterAfterEdit: () => true }));
jest.unstable_mockModule('../public/scripts/request-context.js', () => ({ getRequestHeaders: () => ({}) }));
jest.unstable_mockModule('../public/scripts/utils.js', () => ({ escapeHtml: value => value, waitUntilCondition: jest.fn() }));
jest.unstable_mockModule('../public/scripts/world-cascade-dialog.js', () => ({ buildCascadeSectionHtml: jest.fn(), showDeleteConfirmWithCascade: jest.fn() }));
jest.unstable_mockModule('../public/scripts/character-lifecycle-shell-context.js', () => ({ requireCharacterLifecycleShellContext: () => shell }));
const lifecycle = await import('../public/scripts/character-lifecycle-service.js');
const { createOrEditCharacter, saveCharacterAuthoringFromPayload, select_selected_character } = lifecycle;

lifecycle.installCharacterReadPorts({
    readCharacter: jest.fn(async avatar => shell.getOneCharacter(avatar) ?? { avatar }),
    refreshCharacters: jest.fn(),
    preserveLoadedCharacterChat: jest.fn(),
    replaceCharacterAt: jest.fn(),
    getCharacters: () => state.characters,
    getCharacterId: () => state.this_chid,
    warnCharacterMissingFromList: jest.fn(),
});

beforeEach(() => {
    state.chat_metadata = {};
    state.chat = [];
    shell.getFirstMessage.mockClear();
    shell.saveChatConditional.mockClear();
    globalThis.document = {
        getElementById: id => id === 'form_create' ? { getAttribute: () => 'editcharacter', setAttribute: jest.fn() } : null,
        querySelector: () => null,
        querySelectorAll: () => [],
    };
    globalThis.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ canonical_card_version: 'v2' }) }));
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
