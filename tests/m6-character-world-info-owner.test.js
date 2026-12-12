import { expect, jest, test } from '@jest/globals';

test('character React bridge state is derived through injected owners', async () => {
    const { createCharacterReactBridgeState } = await import('../app/lib/characters/character-react-bridge.js');
    const document = {
        getElementById: jest.fn(id => ({
            'character_popup-button-h3': { textContent: '  Draft title  ' },
            'result_info_total_tokens': { textContent: ' 128 ' },
            'result_info_permanent_tokens': { textContent: ' 64 ' },
        })[id] ?? null),
    };
    const authoring = {
        createDraft: jest.fn(input => ({ ...input, name: input?.name ?? 'Original', avatar: input?.avatar ?? 'alice.png', alternateGreetings: input?.alternateGreetings ?? ['old'] })),
        createDraftFromCreateState: jest.fn(() => ({ name: 'Original' })),
        dirtyFields: jest.fn(() => ['name']),
    };
    const state = createCharacterReactBridgeState({
        document,
        authoring,
        mode: () => 'edit',
        source: () => ({ avatar: 'alice.png' }),
        createSave: () => ({ avatar: { preview: 'preview.png' } }),
        isExternalMediaAllowed: jest.fn(() => true),
        getThumbnailUrl: () => 'thumb.png',
        dropdownActions: jest.fn(() => [{ id: 'delete' }]),
        worldNames: () => ['World'],
        auxWorldNames: jest.fn(() => ['Aux']),
    }, { draft: { name: 'Changed' } });

    expect(state).toMatchObject({
        mode: 'edit', title: 'Changed', subtitle: 'Character draft', dirty: true,
        avatarUrl: 'thumb.png', externalMediaAllowed: true,
        tokenSummary: { total: '128', permanent: '64' },
        managementActions: [{ id: 'delete' }], worldNames: ['World'], auxWorldNames: ['Aux'],
    });
    expect(authoring.createDraft).toHaveBeenCalledWith({ name: 'Changed' }, { mode: 'edit' });
});

test('authoring mirror input routes draft writes without arming the edit save during programmatic writes', async () => {
    const { createCharacterAuthoringMirror } = await import('../app/lib/characters/character-react-bridge.js');
    const createSave = {}, saved = [];
    const listeners = [];
    const element = { value: '', dispatchEvent: jest.fn(event => listeners.forEach(listener => listener(event))) };
    element.addEventListener = (type, listener) => { if (type === 'input') listeners.push(listener); };
    const renderCreatorNotesFragment = jest.fn(() => 'notes');
    const mirror = createCharacterAuthoringMirror({
        document: {
            querySelector: () => element,
            getElementById: id => id === 'creator_notes_spoiler' ? { replaceChildren: jest.fn() } : null,
        },
        Event: class { constructor(type, init) { this.type = type; this.bubbles = init.bubbles; } },
        menuType: () => 'create',
        createSave: () => createSave,
        saveDebounced: () => saved.push('edit'),
        renderCreatorNotesFragment,
        getSourceAvatar: () => 'alice.png',
    });
    element.addEventListener('input', event => {
        expect(event.currentTarget).toBe(element);
        mirror.handleInput('description_textarea', event.currentTarget.value);
    });
    mirror.setInputValue('#character_name_pole', 'Alice');
    expect(element.value).toBe('Alice');
    expect(element.dispatchEvent.mock.calls[0][0].bubbles).toBe(true);
    mirror.handleInput('character_name_pole', 'Alice');
    expect(createSave.name).toBe('Alice');
    mirror.handleInput('depth_prompt_depth', '4');
    expect(createSave.depth_prompt_depth).toBe(4);
    expect(saved).toEqual([]);

    mirror.setMenuType('edit');
    mirror.handleInput('creator_notes_textarea', 'desc');
    expect(saved).toEqual(['edit']);
    expect(renderCreatorNotesFragment).toHaveBeenCalledWith('desc', 'alice.png');
    mirror.setInputValue('#creator_notes_textarea', 'mirrored');
    expect(saved).toEqual(['edit']);
});

test('character replacement coordination posts session, intent, ready and status through injected fetch', async () => {
    const calls = [];
    const fetchMock = jest.fn(async (url, init) => {
        const body = JSON.parse(init.body);
        calls.push([url, body, init.headers]);
        if (url.endsWith('/sessions/create')) return { ok: true, json: async () => ({ sessionId: 'session-1' }) };
        if (url.endsWith('/intents/create')) return { ok: true, json: async () => ({ created: true }) };
        if (url.endsWith('/intents/ready')) return { ok: true, json: async () => ({ status: 'ready' }) };
        if (url.endsWith('/intents/status')) return { ok: true, json: async () => ({ intent: { status: 'finished', outcome: 'completed', result: { areas: { card: 'committed' } } } }) };
        return { ok: true, json: async () => ({ ok: true }) };
    });


    const { createCharacterReplaceCoordination } = await import(`../app/lib/characters/character-replace-coordination.js?case=${Date.now()}`);
    const coordination = createCharacterReplaceCoordination({
        fetch: fetchMock,
        getRequestHeaders: () => ({ 'X-CSRF-Token': 'token' }),
        randomUUID: () => 'intent-1',
    });
    const intent = await coordination.createReplaceIntent({ avatarUrl: 'alice.png', card: true });
    expect(intent).toEqual({ sessionId: 'session-1', intentId: 'intent-1' });
    expect(calls[0]).toEqual(['/api/character-replace-coordination/sessions/create', {}, { 'X-CSRF-Token': 'token' }]);
    expect(calls[1][1]).toEqual({ sessionId: 'session-1', intentId: 'intent-1', target: { avatar: 'alice.png', chat: '', world: '', card: true, chatSelected: false, worldSelected: false } });
    expect(calls[2][1]).toEqual({ sessionId: 'session-1', intentId: 'intent-1' });
    await expect(coordination.queryReplaceIntentOutcome(intent)).resolves.toEqual({ outcome: 'completed', areas: { card: 'committed' } });

    const request = await coordination.requestCharacterTextReplace('/api/characters/text-replace/apply', {
        fields: { avatar: 'alice.png' }, query: 'old', replacement: 'new', areas: { card: true },
        coordination: intent,
    });
    expect(request.ok).toBe(true);
    const lastCall = calls.at(-1);
    expect(lastCall[2]).toEqual({ 'X-CSRF-Token': 'token', 'x-emberdesk-write-session': 'session-1', 'x-emberdesk-replace-intent': 'intent-1' });
    expect(lastCall[1]).toMatchObject({ avatar_url: 'alice.png', chatFileName: '', query: 'old', replacement: 'new' });
});

test('replacement requests resolve the current chat at request time', async () => {
    const { createCharacterReplaceCoordination } = await import('../app/lib/characters/character-replace-coordination.js');
    let currentChat = 'first';
    const bodies = [];
    const owner = createCharacterReplaceCoordination({
        fetch: async (_url, init) => { bodies.push(JSON.parse(init.body)); return { ok: true, json: async () => ({ ok: true }) }; },
        getRequestHeaders: () => ({}), randomUUID: () => 'id', getCurrentChatId: () => currentChat,
    });
    await owner.requestCharacterTextReplace('/preview', {});
    currentChat = 'second';
    await owner.requestCharacterTextReplace('/apply', {});
    expect(bodies.map(body => body.chatFileName)).toEqual(['first', 'second']);
});

test('character library sort snapshots and search commands use React-owned controls', async () => {
    const option = (field, order, rule, hidden = false) => ({ dataset: { field, order, rule }, hidden, textContent: field });
    const options = [option('search', 'desc', '', true), option('name', 'desc', '')];
    const select = { options, selectedOptions: [options[1]], selectedIndex: 1, value: '1:name:desc:' };
    const searchInput = { value: '', setAttribute: jest.fn() };
    const doc = {
        getElementById: id => id === 'emberdesk-react-character-sort' ? select : id === 'emberdesk-react-character-search' ? searchInput : null,
        querySelectorAll: selector => selector === '#emberdesk-react-character-sort option' ? options : [],
    };
    const { createCharacterLibraryOwner } = await import(`../app/lib/characters/character-library-owner.js?case=${Date.now()}`);
    const publish = jest.fn();
    const owner = createCharacterLibraryOwner({
        document: doc,
        definitions: [{ field: 'search', order: 'desc', rule: '' }, { field: 'name', order: 'desc', rule: '' }],
        publishProps: publish,
        createPanelState: jest.fn(() => ({ pageEntities: [] })),
        createPageRenderPlan: jest.fn(() => ({})),
    });
    expect(owner.getSortOptions()).toEqual([
        { value: '0:search:desc:', label: 'search', hidden: true },
        { value: '1:name:desc:', label: 'name', hidden: false },
    ]);
    expect(owner.getSelectedSortValue()).toBe('1:name:desc:');
    owner.applySearchQuery(' alice ');
    expect(owner.getToolbarState()).toMatchObject({ searchQuery: ' alice ', hasSearchQuery: true });
    expect(searchInput.value).toBe(' alice ');
    expect(publish).toHaveBeenCalledWith(expect.objectContaining({ panelState: { pageEntities: [] } }));
});

test('World Info legacy visibility uses one owner and excludes the React host', async () => {
    const child = class { constructor() { this.dataset = {}; this.attrs = {}; } setAttribute(k, v) { this.attrs[k] = v; } removeAttribute(k) { delete this.attrs[k]; } };
    const legacy = new child(), host = new child();
    const classes = new Set();
    const workbench = {
        children: [legacy, host],
        classList: { toggle: (name, force) => force ? classes.add(name) : classes.delete(name) },
        dataset: {},
    };
    const { createWorldInfoOwner } = await import(`../app/lib/characters/world-info-owner.js?case=${Date.now()}`);
    const owner = createWorldInfoOwner({
        document: { getElementById: id => id === 'wi-holder' ? workbench : id === 'world-info-react-host' ? host : null },
        HTMLElement: undefined,
        hostId: 'world-info-react-host',
    });
    owner.hideLegacyWorkbench(true);
    expect(legacy.attrs).toEqual({ 'aria-hidden': 'true', inert: '' });
    expect(host.attrs).toEqual({});
    expect(workbench.dataset.worldInfoVisibleOwner).toBe('react');
    owner.hideLegacyWorkbench(false);
    expect(legacy.attrs).toEqual({ 'aria-hidden': 'false' });
    expect(workbench.dataset.worldInfoVisibleOwner).toBe('legacy');
});
