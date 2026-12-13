import { expect, jest, test } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { createGenerationRecoveryActions } from '../app/lib/generation/recovery-actions.js';

const mainChatRuntimeSource = readFileSync(new URL('../app/components/main-chat/main-chat-runtime.js', import.meta.url), 'utf8');
const messageShellSource = readFileSync(new URL('../app/components/main-chat/main-chat-runtime-message-shell-context.js', import.meta.url), 'utf8');
const sessionRuntimeSource = readFileSync(new URL('../app/lib/chat/session-runtime.js', import.meta.url), 'utf8');
const generationRuntimeSource = readFileSync(new URL('../app/lib/generation/runtime.js', import.meta.url), 'utf8');
const messageServiceSource = readFileSync(new URL('../public/scripts/message-service.js', import.meta.url), 'utf8');
const sessionShellStateSource = readFileSync(new URL('../app/lib/chat/session-runtime-shell-state.js', import.meta.url), 'utf8');
const generationShellContextSource = readFileSync(new URL('../app/lib/generation/runtime-shell-context.js', import.meta.url), 'utf8');
const messageScrollSource = readFileSync(new URL('../public/scripts/message-service-scroll.js', import.meta.url), 'utf8');

function harness(react = false) {
    const events = [];
    const rows = [];
    function makeElement(tag = 'div') {
        return {
            tag, attributes: {}, children: [], textContent: '', className: '',
            setAttribute(name, value) { this.attributes[name] = value; },
            append(...nodes) { this.children.push(...nodes); },
        };
    }
    function row(id) {
        const parts = {};
        const result = { id: String(id), classes: new Set(['last_mes']), parts,
            classList: { remove: value => result.classes.delete(value), add: value => result.classes.add(value) },
            remove() { rows.splice(rows.indexOf(result), 1); },
            getAttribute(name) { return name === 'mesid' ? this.id : null; },
            matches(selector) { return selector === '.mes'; },
            get nextElementSibling() { return rows[rows.indexOf(this) + 1] ?? null; },
            querySelectorAll(selector) { return selector.split(', ').flatMap(part => parts[part] ?? []); },
        };
        const text = { innerHTML: 'old', after(node) {
            const key = `.${node.className}`; const target = parts[key] ??= []; target.push(node);
            node.remove = () => target.splice(target.indexOf(node), 1);
        } };
        parts['.mes_text'] = [text];
        parts['.mes_reasoning'] = [{ innerHTML: 'reasoning' }];
        rows.push(result); return result;
    }
    const root = {
        querySelectorAll(selector) { const match = selector.match(/^\.mes\[mesid="(.*)"\]$/); return match ? rows.filter(r => r.id === match[1]) : selector === '.mes' ? [...rows] : []; },
        append(...nodes) { rows.push(...nodes); events.push('append'); },
    };
    const document = { createElement: makeElement };
    const state = { chat: [{ mes: 'old', extra: { reasoning: 'old' } }], rows, root, row, events };
    const env = { document, chatRoot: root, chatElement: { find: () => { throw Error('recovery must not traverse jQuery'); } }, chat: state.chat,
        isReactMainChatOwner: () => react, setMainChatMessageUiState: (...args) => events.push(['ui', ...args]),
        clearMainChatMessageUiState: (...args) => events.push(['clear-ui', ...args]),
        mountReactMainChatMessageListPanel: () => events.push('mount'), scheduleMainChatMessageListPanelRefresh: () => events.push('refresh'),
        updateMessageElement: (message, opts) => { events.push(['render', opts.messageId, opts.messageElement]); return opts.messageElement ?? { nodeType: 1, classList: { add() {} }, id: String(opts.messageId) }; },
        replaceGenerationRecoveryMessage: async (id, options) => { options.render({ mes: 'new' }, id); events.push('replaced'); },
        SCROLL_BEHAVIOR: { ADJUST: 'adjust' }, performance: { now: () => 0 }, lodash: { range: (a, b) => Array.from({ length: b - a }, (_, i) => a + i) },
        applyCharacterTagsToMessageDivs: () => events.push('tags'), applyStylePins: () => events.push('pins'), updateEditArrowClasses: () => events.push('arrows'),
        t: strings => strings[0], console: { info() {} },
    };
    const generationRecoveryActions = createGenerationRecoveryActions({
        getChat: () => state.chat,
        setMessageUiState: env.setMainChatMessageUiState,
        clearMessageUiState: env.clearMainChatMessageUiState,
        scheduleRefresh: env.scheduleMainChatMessageListPanelRefresh,
        mountMessageList: env.mountReactMainChatMessageListPanel,
        replaceRecoveryMessage: env.replaceGenerationRecoveryMessage,
        t: env.t,
    });
    async function redisplayChat() {
        if (react) {
            env.mountReactMainChatMessageListPanel();
            return;
        }
        const targetChat = state.chat;
        targetChat.forEach((message, index) => env.updateMessageElement(message, { messageId: index, messageElement: rows[index] }));
        env.applyCharacterTagsToMessageDivs();
        env.applyStylePins();
        env.updateEditArrowClasses();
        env.scheduleMainChatMessageListPanelRefresh();
    }
    return {
        ...state,
        clearGenerationAutoRecoveryStatus: generationRecoveryActions.clearGenerationAutoRecoveryStatus,
        showGenerationAutoRecoveryStatus: generationRecoveryActions.showGenerationAutoRecoveryStatus,
        clearGenerationAttemptMessage: generationRecoveryActions.clearGenerationAttemptMessage,
        replaceAssistantRecoveryMessage: generationRecoveryActions.replaceAssistantRecoveryMessage,
        showGenerationFailureRecovery: generationRecoveryActions.showGenerationFailureRecovery,
        redisplayChat,
    };
}

test('recovery clears model state and refreshes the React projection', async () => {
    const h = harness(); const r = h.row(0);
    h.clearGenerationAttemptMessage(0);
    expect(h.chat[0].mes).toBe(''); expect(h.chat[0].extra.reasoning).toBeUndefined();
    expect(r.parts['.mes_text'][0].innerHTML).toBe('old'); expect(r.parts['.mes_reasoning'][0].innerHTML).toBe('reasoning');
    expect(h.events).toContainEqual(['clear-ui', 0]);
    await h.replaceAssistantRecoveryMessage(0, {});
    expect(h.events).toContain('refresh');
    expect(h.events.indexOf('refresh')).toBeLessThan(h.events.indexOf('replaced'));
});

test('recovery status and failure notice update React UI state', () => {
    const h = harness();
    h.showGenerationAutoRecoveryStatus(0, 'retry', 'fallback');
    expect(h.events).toContainEqual(['ui', 0, { recoveryStatus: 'retry', recoveryStage: 'fallback', failureNoticeVisible: false }]);
    h.clearGenerationAutoRecoveryStatus(0);
    expect(h.events).toContainEqual(['ui', 0, { recoveryStatus: null, recoveryStage: null, failureNoticeVisible: false }]);
    h.showGenerationFailureRecovery(0);
    expect(h.events).toContainEqual(['ui', 0, { recoveryStatus: null, recoveryStage: null, failureNoticeVisible: true }]);
});

test('redisplay schedules the native projection without mutating existing rows', async () => {
    const h = harness(); const first = h.row(0); h.row(1); h.row(2);
    await h.redisplayChat({ targetChat: [{}, {}, {}], startIndex: 1 });
    expect(h.rows.map(item => item.id)).toEqual(['0', '1', '2']);
    expect(first.classes.has('last_mes')).toBe(true);
    expect(h.events).toContain('refresh');
});

test('React recovery and redisplay retain projection ownership', async () => {
    const h = harness(true); h.row(0);
    h.showGenerationFailureRecovery(0); await h.replaceAssistantRecoveryMessage(0, {}); await h.redisplayChat({ targetChat: [] });
    expect(h.events).toContain('refresh'); expect(h.events).toContain('mount');
    expect(h.events.some(event => Array.isArray(event) && event[0] === 'render')).toBe(false);
    expect(h.rows).toHaveLength(1);
});

test('message, chat ops, and generation shells all receive the native chat root', () => {
    const root = { name: 'root' };
    const resolveGetter = snippet => ({ chatRoot: root, 'liveState().chatRoot': root, 'getChatElement()': root }[snippet?.match(/get chatElement\(\) \{ return ([\w.()]+); \}/)?.[1] ?? snippet?.match(/get chatElement\(\) \{ return ([\w.()]+); \},/)?.[1]]);
    const messageSnippet = messageShellSource.slice(messageShellSource.indexOf('registerMessageShellContext({'));
    const chatOpsSnippet = sessionShellStateSource.slice(sessionShellStateSource.indexOf('function createShellState(ports)'));
    const generationSnippet = generationShellContextSource.slice(generationShellContextSource.indexOf('function createGenerationShellState()'));
    expect(mainChatRuntimeSource).not.toContain('get messageTemplate()');
    expect(mainChatRuntimeSource).not.toContain('registerDomHandlersShellContext');
    expect(resolveGetter(messageSnippet)).toBe(root);
    expect(resolveGetter(chatOpsSnippet)).toBe(root);
    expect(resolveGetter(generationSnippet)).toBe(root);
    expect(mainChatRuntimeSource).toMatch(/export const chatElement = chatRoot;/);
    expect(mainChatRuntimeSource).toContain('createGenerationRecoveryActions({');
    expect(mainChatRuntimeSource).toMatch(/installMainChatRuntimeMessageShellContext\(\{[\s\S]*?getChatElement: \(\) => chatRoot/);
    expect(sessionShellStateSource).toContain('get chatElement() { return chatRoot; }');
});

test('media-load scrolling observes native media and ignores stale generations', () => {
    const start = messageScrollSource.indexOf('const mainChatMessageRenderGeneration = 0;');
    const mediaCode = messageScrollSource.slice(start).replace('export ', '');
    class Image { constructor() { this.complete = false; this.listeners = {}; } addEventListener(type, handler) { this.listeners[type] = handler; } }
    class Media {} Media.HAVE_CURRENT_DATA = 2;
    const image = new Image(); const root = { querySelectorAll: () => [image] }; const scroll = jest.fn();
    const load = new Function('state', 'HTMLImageElement', 'HTMLMediaElement', 'scrollChatToBottom', `${mediaCode}; return scrollOnMediaLoad;`)({ chatElement: root }, Image, Media, scroll);
    load(1); expect(Object.keys(image.listeners)).toHaveLength(0);
    load(0); expect(scroll).not.toHaveBeenCalled(); image.listeners.load();
    expect(scroll).toHaveBeenCalledWith({ waitForFrame: true });
});
