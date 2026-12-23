import { expect, vi, test } from 'vitest';

test('character replacement coordination posts session, intent, ready and status through injected fetch', async () => {
    const calls = [];
    const fetchMock = vi.fn(async (url, init) => {
        const body = JSON.parse(init.body);
        calls.push([url, body, init.headers]);
        if (url.endsWith('/sessions/create')) return { ok: true, json: async () => ({ sessionId: 'session-1' }) };
        if (url.endsWith('/intents/create')) return { ok: true, json: async () => ({ created: true }) };
        if (url.endsWith('/intents/ready')) return { ok: true, json: async () => ({ status: 'ready' }) };
        if (url.endsWith('/intents/status')) return { ok: true, json: async () => ({ intent: { status: 'finished', outcome: 'completed', result: { areas: { card: 'committed' } } } }) };
        return { ok: true, json: async () => ({ ok: true }) };
    });


    const { createCharacterReplaceCoordination } = (vi.resetModules(), await import('../app/lib/characters/character-replace-coordination.ts'));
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
    const { createCharacterReplaceCoordination } = await import('../app/lib/characters/character-replace-coordination.ts');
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
    const searchInput = { value: '', setAttribute: vi.fn() };
    const doc = {
        getElementById: id => id === 'emberdesk-react-character-sort' ? select : id === 'emberdesk-react-character-search' ? searchInput : null,
        querySelectorAll: selector => selector === '#emberdesk-react-character-sort option' ? options : [],
    };
    const { createCharacterLibraryOwner } = await import('../app/lib/characters/character-library-owner.ts');
    const publish = vi.fn();
    const owner = createCharacterLibraryOwner({
        document: doc,
        definitions: [{ field: 'search', order: 'desc', rule: '' }, { field: 'name', order: 'desc', rule: '' }],
        publishProps: publish,
        createPanelState: vi.fn(() => ({ pageEntities: [] })),
        createPageRenderPlan: vi.fn(() => ({})),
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
    const { createWorldInfoOwner } = (vi.resetModules(), await import('../app/lib/characters/world-info-owner.ts'));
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
