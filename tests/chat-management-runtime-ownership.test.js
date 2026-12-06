import { expect, jest, test } from '@jest/globals';
import { readFileSync } from 'node:fs';

const serviceSource = readFileSync(new URL('../app/lib/chat/chat-ops-service.js', import.meta.url), 'utf8');
const scriptSource = readFileSync(new URL('../public/script.js', import.meta.url), 'utf8');

function sliceFunction(source, name) {
    const start = source.indexOf(`export async function ${name}(`);
    if (start < 0) throw new Error(`${name} is not owned by the chat ops service`);
    let depth = 0;
    let paren = source.indexOf('(', start);
    let paramDepth = 0;
    for (; paren < source.length; paren += 1) {
        if (source[paren] === '(') paramDepth += 1;
        else if (source[paren] === ')' && --paramDepth === 0) break;
    }
    const brace = source.indexOf('{', paren + 1);
    for (let index = brace; index < source.length; index += 1) {
        if (source[index] === '{') depth += 1;
        else if (source[index] === '}' && --depth === 0) return source.slice(start, index + 1);
    }
    throw new Error(`${name} is not a balanced function declaration`);
}

function tag(strings, ...values) {
    return strings.reduce((result, string, index) => result + string + (index < values.length ? values[index] : ''), '');
}

function compile(name, env) {
    const code = sliceFunction(serviceSource, name).replace(`export async function ${name}`, `async function ${name}`);
    return new Function(...Object.keys(env), 't', `${code}; return ${name};`)(...Object.values(env), tag);
}

test('chat management runtime lives in the chat ops service while script.js only adapts it', () => {
    for (const name of ['doNewChat', 'closeCurrentChat', 'updateRemoteChatName']) {
        expect(serviceSource).toContain(`export async function ${name}(`);
    }
    expect(scriptSource).not.toContain('chat_file_for_del');
    expect(scriptSource).not.toContain('Failed to save extension field');
    const shellStart = scriptSource.indexOf('registerChatOpsShellContext({');
    const shell = scriptSource.slice(shellStart, scriptSource.indexOf('\n});', shellStart));
    expect(shell).toContain('get menu_type() { return menu_type; }');
    expect(shell).toContain('getCurrentChatDetails: (...args) => getCurrentChatDetails(...args)');
    expect(shell).toContain('syncWorkspaceSessionFromRuntime: (...args) => syncWorkspaceSessionFromRuntime(...args)');
    expect(shell).not.toContain('updateRemoteChatName: (...args) => updateRemoteChatName(...args)');
    for (const [name, call] of [
        ['doNewChat', 'return await doNewChatService(options);'],
        ['closeCurrentChat', 'return await closeCurrentChatService();'],
        ['updateRemoteChatName', 'return await updateRemoteChatNameService(characterId, newName);'],
    ]) {
        const start = scriptSource.indexOf(`export async function ${name}(`);
        expect(start).toBeGreaterThanOrEqual(0);
        const body = scriptSource.slice(start, scriptSource.indexOf('\n}', start) + 2);
        expect(body).toContain(call);
    }
});

test('new chat waits for saves, preserves deletion guards, and opens the greeting picker once', async () => {
    const calls = [];
    const state = { this_chid: 0, menu_type: 'characters', isChatSaving: true, chat_metadata: {}, characters: [{ chat: 'old' }], name2: 'Alice' };
    const picker = { dataset: {} };
    const trigger = { click: jest.fn(() => calls.push('picker-click')), closest: () => picker };
    const field = { value: 'old' };
    const deleteCurrentChatWithRecovery = jest.fn(async name => calls.push(`delete:${name}`));
    const env = {
        state,
        waitUntilCondition: jest.fn(async predicate => { expect(predicate()).toBe(false); calls.push('wait'); }),
        debounce_timeout: { extended: 25 },
        clearChat: jest.fn(async options => { calls.push(`clear:${options.clearData}`); }),
        getCurrentChatDetails: jest.fn(() => ({ sessionName: 'old' })),
        saveChatConditional: jest.fn(async () => { calls.push('save'); }),
        humanizedDateTime: jest.fn(() => '2026-01-01'),
        getChat: jest.fn(async () => { calls.push('load'); }),
        createOrEditCharacter: jest.fn(async event => { calls.push(`create:${event.type}`); }),
        shell: () => ({ getCurrentChatDetails: () => ({ sessionName: 'old' }), deleteCurrentChatWithRecovery }),
        globalThis: {
            document: {
                getElementById: id => id === 'selected_chat_pole' ? field : null,
                querySelector: selector => selector === '[data-greeting-picker-trigger]' ? trigger : null,
            },
            requestAnimationFrame: callback => { calls.push('frame'); callback(); },
            CustomEvent: class { constructor(type) { this.type = type; } },
        },
    };
    const run = compile('doNewChat', env);
    await run({ deleteCurrentChat: true });
    expect(calls).toEqual(['wait', 'clear:true', 'save', 'load', 'create:newChat', 'delete:old.jsonl', 'frame', 'picker-click']);
    expect(state.characters[0].chat).toBe('Alice - 2026-01-01');
    expect(field.value).toBe('Alice - 2026-01-01');

    calls.length = 0;
    picker.dataset.userInteracted = 'true';
    await run({ deleteCurrentChat: false });
    expect(calls).not.toContain('picker-click');

    calls.length = 0;
    state.menu_type = 'create';
    await run();
    expect(calls).toEqual([]);
});

test('closing a chat keeps the route guard and clears only direct character headings', async () => {
    const emit = jest.fn();
    const sync = jest.fn();
    const heading = { tagName: 'H2', textContent: 'Alice' };
    const nested = { tagName: 'DIV', textContent: 'keep' };
    const state = { is_send_press: false, isChatSaving: true, this_edit_mes_id: 4, chat_metadata: { greeting: 1 }, selected_button: 'chat' };
    const clearChat = jest.fn(async () => {});
    const env = {
        state,
        waitUntilCondition: jest.fn(async predicate => { expect(predicate()).toBe(false); }),
        debounce_timeout: { extended: 25 },
        clearChat,
        setCharacterId: jest.fn(),
        setCharacterName: jest.fn(),
        setActiveCharacter: jest.fn(),
        shell: () => ({ syncWorkspaceSessionFromRuntime: sync }),
        select_rm_characters: jest.fn(),
        publishChatEvent: emit,
        getCurrentChatId: () => 'source-chat',
        toastr: { info: jest.fn() },
        t: strings => strings.join(''),
        globalThis: { document: { getElementById: () => ({ children: [heading, nested] }) } },
    };
    const run = compile('closeCurrentChat', env);
    expect(await run()).toBe(true);
    expect(clearChat).toHaveBeenCalledWith({ clearData: true });
    expect(sync).toHaveBeenCalledWith({ replace: false });
    expect(state.this_edit_mes_id).toBeUndefined();
    expect(state.chat_metadata).toEqual({});
    expect(state.selected_button).toBe('characters');
    expect(heading.textContent).toBe('');
    expect(nested.textContent).toBe('keep');
    expect(emit).toHaveBeenCalledWith('CHAT_CHANGED', 'source-chat');

    clearChat.mockClear();
    state.is_send_press = true;
    expect(await run()).toBe(false);
    expect(env.toastr.info).toHaveBeenCalledWith('Please stop the message generation first.');
    expect(clearChat).not.toHaveBeenCalled();
});

test('remote chat names use the versioned merge request and acknowledge acknowledged writes', async () => {
    const character = { avatar: 'a.png', chat: 'old', canonical_card_version: 'old-version' };
    const state = { characters: { 0: character } };
    const acknowledge = jest.fn();
    const fetchMock = jest.fn(async () => ({ ok: true, statusText: 'OK', json: async () => ({ canonical_card_version: 'new-version' }) }));
    const env = {
        state,
        getCharacterPatchVersion: jest.fn(async value => value.canonical_card_version),
        getRequestHeaders: () => ({ csrf: 'token' }),
        acknowledgeLegacyCharacterWrite: acknowledge,
        fetch: fetchMock,
        console: { warn: jest.fn(), error: jest.fn() },
    };
    const run = compile('updateRemoteChatName', env);
    await run(0, 'new-chat');
    expect(character.chat).toBe('new-chat');
    expect(fetchMock).toHaveBeenCalledWith('/api/characters/merge-attributes', {
        method: 'POST',
        headers: { csrf: 'token' },
        body: JSON.stringify({ avatar: 'a.png', chat: 'new-chat', expected_card_json: 'old-version' }),
    });
    expect(character.canonical_card_version).toBe('new-version');
    expect(acknowledge).toHaveBeenCalledWith('a.png', 'old-version', 'new-version', { chat: 'new-chat' });

    fetchMock.mockResolvedValueOnce({ ok: false, statusText: 'Conflict' });
    await run(0, 'failed-chat');
    expect(env.console.error).toHaveBeenCalledWith('Failed to save extension field', 'Conflict');
    expect(acknowledge).toHaveBeenCalledTimes(1);

    await run(9, 'missing');
    expect(env.console.warn).toHaveBeenCalledWith('Character not found for ID: 9');
});
