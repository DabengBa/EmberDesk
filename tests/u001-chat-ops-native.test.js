import { expect, vi, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { createSessionScopeController } from '../app/lib/workspace-session-scope.ts';

const historySource = stripTypeScriptTypes(readFileSync(new URL('../app/lib/chat/chat-ops-history.ts', import.meta.url), 'utf8'), { mode: 'strip' });
const lifecycleSource = stripTypeScriptTypes(readFileSync(new URL('../app/lib/chat/chat-ops-lifecycle.ts', import.meta.url), 'utf8'), { mode: 'strip' });
const renameSource = stripTypeScriptTypes(readFileSync(new URL('../app/lib/chat/chat-ops-rename.ts', import.meta.url), 'utf8'), { mode: 'strip' });
const sessionSource = stripTypeScriptTypes(readFileSync(new URL('../app/lib/chat/chat-ops-session.ts', import.meta.url), 'utf8'), { mode: 'strip' });

test('opening a chat updates the hidden chat name before saving the character without jQuery', async () => {
    const start = historySource.indexOf('export async function openCharacterChatLegacy(');
    const end = historySource.indexOf('/**\n * Fetches the metadata of all past chats', start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const code = historySource.slice(start, end);
    const input = { value: 'old' };
    const state = { isChatSaving: false, characters: [{ chat: 'old' }], this_chid: 0, chat_metadata: { old: true }, mainChatVisibleStartIndices: new Map() };
    const save = vi.fn(async () => { expect(input.value).toBe('new'); });
    const env = {
        state, globalThis: { document: { getElementById: id => id === 'selected_chat_pole' ? input : null } },
        waitUntilCondition: async () => {}, debounce_timeout: { extended: 1 },
        beginWorkspaceSessionScope: createSessionScopeController().beginScope,
        getCurrentChatId: () => 'old', clearChat: vi.fn(async () => {}), getChat: async () => true,
        createOrEditCharacter: save, CustomEvent: class { constructor(type) { this.type = type; } },
        $: () => { throw Error('chat selection must not depend on jQuery'); },
    };
    const open = new Function(...Object.keys(env), `${code.replace('export ', '')}; return openCharacterChatLegacy;`)(...Object.values(env));
    await open('new');
    expect(state.characters[0].chat).toBe('new');
    expect(state.chat_metadata).toEqual({});
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ type: 'newChat' }));
});

test('closing a deleted chat clears only direct heading children before selecting the character view', async () => {
    const start = lifecycleSource.indexOf('export async function closeCurrentChatForDelete()');
    const code = lifecycleSource.slice(start, lifecycleSource.indexOf('\n}', start) + 2);
    const heading = { textContent: 'name' };
    const nestedHeading = { textContent: 'keep' };
    const select = vi.fn();
    const state = { is_send_press: false, isChatSaving: false };
    const env = {
        state, globalThis: { document: { getElementById: () => ({ children: [heading, nestedHeading] }) } },
        runDeleteCharacterClosePreflight: async options => { options.selectCharactersView(); return true; },
        select_rm_characters: select,
        $: () => { throw Error('chat closing must not depend on jQuery'); },
    };
    heading.tagName = 'H2'; nestedHeading.tagName = 'DIV';
    const close = new Function(...Object.keys(env), `${code.replace('export ', '')}; return closeCurrentChatForDelete;`)(...Object.values(env));
    await expect(close()).resolves.toBe(true);
    expect(heading.textContent).toBe('');
    expect(nestedHeading.textContent).toBe('keep');
    expect(select).toHaveBeenCalledTimes(1);
});

test('renaming the active chat applies the server-sanitized name before saving and reload', async () => {
    const start = renameSource.indexOf('export async function renameCharacterChat(');
    const code = renameSource.slice(start, renameSource.indexOf('\n}', start) + 2);
    const input = { value: 'old' };
    const state = { characters: [{ chat: 'old', avatar: 'a.png' }], this_chid: 0, chat: [] };
    const order = [];
    const env = {
        state, chatSessionVersion: 1, getCurrentChatId: () => 'old', equalsIgnoreCaseAndAccents: () => false,
        withCurrentChatDeleteVersion: async () => ({ ok: true, json: async () => ({ version: 'v', sanitizedFileName: 'safe' }) }),
        renameComposerDraftContext: () => order.push('draft'),
        globalThis: { document: { getElementById: () => input } },
        createOrEditCharacter: async () => { expect(input.value).toBe('safe'); order.push('save'); },
        reloadCurrentChat: async () => order.push('reload'),
        publishChatEvent: async () => order.push('event'),
        toastr: { error: vi.fn() }, t: strings => strings[0],
        $: () => { throw Error('chat rename must not depend on jQuery'); },
    };
    const rename = new Function(...Object.keys(env), `${code.replace('export ', '')}; return renameCharacterChat;`)(...Object.values(env));
    await expect(rename({ characterId: 0, oldFileName: 'old', newFileName: 'unsafe', loader: false })).resolves.toBe(true);
    expect(state.characters[0].chat).toBe('safe');
    expect(order).toEqual(['draft', 'save', 'reload', 'event']);
});

test.each([
    ['visible interactive element by width', { matches: () => true, offsetWidth: 1, offsetHeight: 0, getClientRects: () => [] }, false],
    ['visible interactive element by client rect', { matches: () => true, offsetWidth: 0, offsetHeight: 0, getClientRects: () => [1] }, false],
    ['hidden interactive element', { matches: () => true, offsetWidth: 0, offsetHeight: 0, getClientRects: () => [] }, true],
    ['noninteractive element', { matches: () => false }, true],
    ['missing focused element', null, true],
])('delayed chat focus handles %s without jQuery', async (_name, activeElement, shouldFocus) => {
    const start = sessionSource.indexOf('const focusContext = getComposerSnapshot().contextKey;');
    const delayStart = sessionSource.indexOf('delay(debounce_timeout.short).then(() => {', start);
    const end = sessionSource.indexOf('\n    });', delayStart) + '\n    });'.length;
    expect(start).toBeGreaterThanOrEqual(0);
    expect(delayStart).toBeGreaterThan(start);
    expect(end).toBeGreaterThan(delayStart);
    const focus = vi.fn();
    let task;
    const schedule = new Function('delay', 'debounce_timeout', '$', 'document', 'getComposerSnapshot', 'subscribeComposerState', 'requestComposerFocus', sessionSource.slice(start, end));
    schedule(() => ({ then: fn => { task = Promise.resolve().then(fn); } }), { short: 1 }, () => { throw Error('focus must not depend on jQuery'); }, { activeElement }, () => ({ contextKey: 'chat' }), () => () => {}, focus);
    await task;
    expect(focus).toHaveBeenCalledTimes(shouldFocus ? 1 : 0);
});
