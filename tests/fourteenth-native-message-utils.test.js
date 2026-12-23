import { afterEach, beforeEach, expect, vi, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = name => {
    const map = {
        utils: '../app/lib/utils/utils.ts',
        'chat-interactions': '../app/lib/chat/runtime/chat-interactions.ts',
    };
    const target = map[name];
    if (!target) throw new Error(`Unmapped native module key: ${name}`);
    const raw = readFileSync(new URL(target, import.meta.url), 'utf8');
    return target.endsWith('.ts') ? stripTypeScriptTypes(raw) : raw;
};
const extract = (source, start, end, env = {}) => new Function(...Object.keys(env), `${source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start))).replace('export ', '')}; return ${start.match(/function\s+(\w+)/)[1]};`)(...Object.values(env));

test('native height and CSS order utilities require no jQuery', async () => {
    const source = read('utils');
    const styles = new Map();
    const env = { delay: async () => {}, getComputedStyle: node => styles.get(node) };
    const reset = extract(source, 'export async function resetScrollHeight(', '\n/**', env);
    const init = extract(source, 'export async function initScrollHeight(', '\n/**', env);
    const sort = extract(source, 'export function sortByCssOrder(', '\n/**', env);
    const a = { style: {}, scrollHeight: 40 }, b = { style: {} };
    styles.set(a, { height: '20px', order: '2' });
    styles.set(b, { order: '5' });
    await reset(a);
    expect(a.style.height).toBe('43px');
    await init(a);
    expect(a.style.height).toBe('43px');
    expect(sort(a, b)).toBe(-3);
});

test('native shake does not reference a jQuery global', async () => {
    const { shakeElement } = await import('../app/lib/utils/dom.ts');
    const animation = {};
    const element = { animate: vi.fn(() => animation) };
    expect(shakeElement(element, 12, 150, 'linear')).toBe(animation);
    expect(element.animate).toHaveBeenCalledWith([{ transform: 'translateX(0)' }, { transform: 'translateX(12px)' }, { transform: 'translateX(0)' }], { duration: 150, easing: 'linear' });
});

test('pagination helpers update native DOM titles and selected attributes', () => {
    const source = read('utils');
    const localized = new Map(['Next page', 'Previous page', 'First page', 'Last page'].map(title => [title, { title }]));
    const old = { removeAttribute: vi.fn() }, selected = { setAttribute: vi.fn() };
    const select = { querySelectorAll: () => [old], options: [{ value: '10' }, Object.assign(selected, { value: '20' })] };
    const container = { querySelectorAll: selector => {
        const match = selector.match(/^\[title="(.+)"\]$/);
        return match ? [localized.get(match[1])] : [];
    }, querySelector: () => select };
    const t = strings => `translated ${strings[0]}`;
    const localize = new Function('t', `${source.slice(source.indexOf('export const localizePagination'), source.indexOf('\n/**', source.indexOf('export const localizePagination'))).replace('export ', '')}; return localizePagination;`)(t);
    const change = new Function(`${source.slice(source.indexOf('export const paginationDropdownChangeHandler'), source.indexOf('\n/**', source.indexOf('export const paginationDropdownChangeHandler'))).replace('export ', '')}; return paginationDropdownChangeHandler;`)();
    localize(container);
    expect(localized.get('Next page').title).toBe('translated Next page');
    change({ currentTarget: container }, 20);
    expect(old.removeAttribute).toHaveBeenCalledWith('selected');
    expect(selected.setAttribute).toHaveBeenCalledWith('selected', '');
});

test('image swipe emits the native row before save and media refresh even if $ exists', async () => {
    const source = read('chat-interactions');
    const row = { querySelector: () => null };
    const message = { extra: { media: [{}, {}], media_index: 0 } };
    const order = [];
    const chat = [message];
    const env = { chat, $: () => { throw Error('jQuery must not be called'); },
        getMediaIndex: m => m.extra.media_index, getMediaDisplay: () => 'gallery', MEDIA_DISPLAY: { GALLERY: 'gallery' },
        SWIPE_DIRECTION: { LEFT: 'left', RIGHT: 'right' }, event_types: { IMAGE_SWIPED: 'swipe' },
        eventSource: { emit: async (_type, payload) => { order.push(['event', payload.element, message.extra.media_index]); } },
        saveChatConditional: async () => { order.push(['save', message.extra.media_index]); },
        appendMediaToMessage: (_message, element) => { order.push(['render', element]); }, console };
    const swipe = extract(source, 'async function onImageSwiped(', '\nlet openAttachmentPicker', env);
    await swipe(0, row, 'right');
    expect(order).toEqual([['event', row, 0], ['save', 1], ['render', row]]);
});

test('message adapters no longer use jQuery or collection-specific shell contracts', () => {
    for (const file of ['app/lib/chat/messages/message-service.ts', 'app/lib/chat/runtime/chats.ts', 'app/lib/chat/chat-ops-service.ts', 'app/lib/generation/service.ts']) {
        const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
        expect(source).not.toMatch(/\.jquery\b|\.pushStack\(|typeof \$ === 'function'|chatElement\?\.\[0\]|chatElement\[0\]/);
    }
});

// Exercise the actual media module with native DOM-shaped fixtures.
vi.doMock('../app/lib/notifications.ts', () => ({ default: {} }));
vi.doMock('../app/lib/events.ts', () => ({ eventSource: {}, event_types: {} }));
vi.doMock('../app/lib/frontend-frames/frontend-frame.ts', () => ({ isFrontendContent: () => false }));
vi.doMock('../app/lib/utils/utils.ts', () => ({ uuidv4: () => 'id', formatTime: value => String(value) }));
const { registerMessageShellContext } = await import('../app/lib/chat/message-shell-context.ts');
const { appendMediaToMessage, updateMessageBlock } = await import('../app/lib/chat/messages/message-service.ts');

// Small DOM fixture; calls the actual module export and registered shell.
class Element {
    constructor(name = '') {
        this.name = name; this.children = []; this.attributes = {}; this.listeners = {}; this.classes = new Set(name ? [name] : []);
        this.classList = {
            add: (...values) => values.forEach(value => this.classes.add(value)),
            remove: (...values) => values.forEach(value => this.classes.delete(value)),
            toggle: (value, enabled) => enabled ? this.classes.add(value) : this.classes.delete(value),
            contains: value => this.classes.has(value),
        };
        this.textContent = '';
    }
    setAttribute(key, value) { this.attributes[key] = String(value); }
    getAttribute(key) { return this.attributes[key] ?? null; }
    removeAttribute(key) { delete this.attributes[key]; }
    addEventListener(type, callback) { (this.listeners[type] ??= []).push(callback); }
    removeEventListener(type, callback) { this.listeners[type] = (this.listeners[type] ?? []).filter(listener => listener !== callback); }
    closest() { return null; }
    contains(node) { return this === node || this.children.some(child => child.contains(node)); }
    dispatch(type) { for (const callback of this.listeners[type] ?? []) callback(); }
    append(...nodes) { this.children.push(...nodes); }
    appendChild(node) { this.append(node); return node; }
    replaceChildren(...nodes) { this.children = [...nodes]; this.onReplace?.(); }
    querySelectorAll(selector) {
        const names = selector.split(',').map(part => part.trim().replace(/^\./, ''));
        const result = [];
        const visit = node => { for (const child of node.children) { if (names.includes(child.name) || names.includes(child.name.replace(/^mes_/, ''))) result.push(child); visit(child); } };
        visit(this);
        return result;
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
    cloneNode() { const copy = new this.constructor(this.name); copy.complete = this.complete; copy.readyState = this.readyState; copy.children = this.children.map(child => child.cloneNode(true)); return copy; }
}
class Media extends Element {
    static HAVE_NOTHING = 0; static HAVE_METADATA = 1; static HAVE_CURRENT_DATA = 2;
    constructor(name) { super(name); this.readyState = 0; this.currentTime = 0; this.paused = true; this.play = vi.fn(); }
    get currentSrc() { return this.getAttribute('src') ?? ''; }
}
let row, fileWrapper, mediaWrapper, templates, created, timeout, mount, players, chatRoot;

beforeEach(() => {
    row = new Element('mes'); fileWrapper = new Element('mes_file_wrapper'); mediaWrapper = new Element('mes_media_wrapper');
    row.append(new Element('mes_text'), fileWrapper, mediaWrapper);
    templates = {}; created = {};
    const makeTemplate = (kind, containerName, child) => {
        const container = new Element(containerName); container.append(child);
        const clone = container.cloneNode.bind(container);
        container.cloneNode = () => { const node = clone(true); created[kind] = node.children[0]; return node; };
        templates[`#message_${kind}_template .${containerName}`] = [container];
    };
    const image = new Element('mes_img'); image.complete = false;
    makeTemplate('image', 'mes_img_container', image);
    makeTemplate('video', 'mes_video_container', new Media('mes_video'));
    makeTemplate('audio', 'mes_audio_container', new Media('mes_audio'));
    const file = new Element('mes_file_container'); file.append(new Element('mes_file_name'), new Element('mes_file_size'));
    templates['#message_file_template .mes_file_container'] = [file];
    const controls = new Element('mes_img_swipes'); controls.append(new Element('mes_img_swipe_counter'));
    templates['#message_gallery_controls .mes_img_swipes'] = [controls];
    globalThis.document = { querySelectorAll: selector => templates[selector] ?? [], querySelector: selector => templates[selector]?.[0] ?? null };
    globalThis.HTMLMediaElement = Media;
    globalThis.$ = () => { throw new Error('media rendering must not invoke jQuery'); };
    timeout = {}; timeout.promise = new Promise(resolve => { timeout.resolve = resolve; });
    mount = vi.fn(); players = []; chatRoot = { scrollHeight: 100, scrollTop: 30 };
    class AudioPlayer { constructor(audio, container) { players.push({ audio, container }); } }
    registerMessageShellContext({ state: { chatElement: chatRoot, AudioPlayer }, isReactMainChatOwner: () => false,
        delay: () => timeout.promise, humanFileSize: size => `${size} bytes`, mountReactMainChatMessageListPanel: mount });
});
afterEach(() => { delete globalThis.document; delete globalThis.HTMLMediaElement; delete globalThis.$; });

test('React owner schedules refresh without mutating the native row', () => {
    const schedule = vi.fn();
    registerMessageShellContext({ state: { chatElement: chatRoot }, isReactMainChatOwner: () => true, scheduleMainChatMessageListPanelRefresh: schedule });
    appendMediaToMessage({ extra: { media: [{ type: 'image', url: '/image' }] } }, row);
    expect(mediaWrapper.children).toEqual([]);
    expect(schedule).toHaveBeenCalledTimes(1);
    expect(mount).not.toHaveBeenCalled();
});

test('React owner updates chat state and mounts without touching the DOM', () => {
    const message = { mes: 'updated' };
    const chat = [{}];
    registerMessageShellContext({ state: { chat, chatElement: { querySelectorAll: () => { throw Error('React owns rows'); } } },
        isReactMainChatOwner: () => true, mountReactMainChatMessageListPanel: mount });
    updateMessageBlock(0, message);
    expect(chat[0]).toBe(message);
    expect(mount).toHaveBeenCalledTimes(1);
});
