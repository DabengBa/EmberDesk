import { expect, vi, test } from 'vitest';

const save = vi.fn();
const show = vi.fn();
vi.doMock('../app/lib/generation/openai/openai.ts', () => ({ main_api: 'openai' }));
vi.doMock('../app/lib/templates.ts', () => ({ renderTemplateFragment: async () => ({ id: 'sampler-template' }) }));
vi.doMock('../app/lib/generation/ui-ports.ts', () => ({ Popup: class { constructor(...args) { show(...args); } show() { return Promise.resolve(); } }, POPUP_TYPE: { TEXT: 'text' } }));

const { installSharedSettingsSave, resetSharedSettingsSave } = await import('../app/lib/settings/workspace-settings.ts');
const { initCustomSelectedSamplers, validateDisabledSamplers } = await import('../app/lib/generation/presets/samplerSelect.ts');

test('sampler popup binds once, shows native content and resets without jQuery', async () => {
    const old = { document: globalThis.document, $: globalThis.$ };
    class Node extends EventTarget {
        constructor() { super(); this.style = {}; this.children = []; this.className = ''; this.innerHTML = ''; }
        append(node) { this.children.push(node); }
        querySelectorAll() { return []; }
    }
    const button = new Node(), reset = new Node(), priority = new Node();
    const nodes = { samplerSelectButton: button, resetSelectedSamplers: reset, prioritizeManuallySelectedSamplers: priority };
    globalThis.document = { createElement: () => new Node(), getElementById: id => nodes[id] ?? null };
    globalThis.$ = () => { throw new Error('sampler must not use jQuery'); };
    installSharedSettingsSave(save);
    try {
        await initCustomSelectedSamplers();
        await initCustomSelectedSamplers();
        button.dispatchEvent(new Event('click'));
        await new Promise(resolve => setImmediate(resolve));
        expect(show).toHaveBeenCalledTimes(1);
        expect(show.mock.calls[0][0].id).toBe('sampler_view_list');
        expect(show.mock.calls[0][0].children.map(child => child.id)).toEqual(['sampler-template', 'apiSamplersList']);
        expect(priority.style.display).toBe('none');
        save.mockClear();
        reset.dispatchEvent(new Event('click'));
        await new Promise(resolve => setImmediate(resolve));
        expect(save).toHaveBeenCalledTimes(1);
        await validateDisabledSamplers();
        expect(save).toHaveBeenCalledTimes(2);
    } finally { resetSharedSettingsSave(); globalThis.document = old.document; globalThis.$ = old.$; }
});
