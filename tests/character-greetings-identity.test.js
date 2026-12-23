import { expect, vi, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';

const source = stripTypeScriptTypes(readFileSync(new URL('../app/lib/characters/authoring-selection.ts', import.meta.url), 'utf8'), { mode: 'strip' });
const extract = (start, end, context) => {
    const from = source.indexOf(start), to = source.indexOf(end, from);
    expect(from).toBeGreaterThan(-1);
    expect(to).toBeGreaterThan(from);
    return runInNewContext(`(${source.slice(from, to).replace(/\/\*\*[\s\S]*?\*\/\s*$/, '')})`, context);
};

const authoringModuleSource = stripTypeScriptTypes(readFileSync(new URL('../app/lib/characters/authoring-ops-greetings.ts', import.meta.url), 'utf8'), { mode: 'strip' });
const createAlternateGreetingsEditorFromModule = context => {
    const from = authoringModuleSource.indexOf('export function createAlternateGreetingsEditor({');
    expect(from).toBeGreaterThan(-1);
    const rest = authoringModuleSource.slice(from);
    const to = rest.indexOf('\nexport function ', 1);
    const create = runInNewContext(`(${rest.slice(0, to).replace(/^export /, '')})`, context);
    return create({ ...context, doc: context.document, getCharactersList: () => context.characters ?? [], getCreateSave: () => context.create_save ?? {}, getMenuType: () => context.menu_type });
};

test('create mode resets each greeting identity to the minus-one sentinel', () => {
    const controls = [{ dataset: { chid: '3' } }, { dataset: { chid: '8' } }];
    const stop = new Error('reached world control');
    const chain = new Proxy({}, { get: () => () => chain });
    const context = {
        selected_button: '', create_save: {}, default_avatar: 'default.png',
        document: { querySelectorAll: () => controls, getElementById: id => { if (id === 'set_character_world') throw stop; return null; } },
        $: selector => { if (selector === '.open_alternate_greetings') throw new Error('create greeting identity must not use jQuery'); return chain; },
        formatCreatorNotes: () => '', setCharacterSelectionVisibility: vi.fn(),
        DOMPurify: { sanitize: value => value }, setMenuType: vi.fn(), selectRightMenuWithAnimation: vi.fn(),
        writeFavChChecked: vi.fn(),
    };
    const create = extract('function select_rm_create(', 'export function updateFavButtonState(', context);
    expect(() => create({ switchMenu: false })).toThrow(stop);
    expect(controls.map(control => control.dataset.chid)).toEqual(['-1', '-1']);
});

test('greetings popup reads the current editor identity and preserves the missing-identity guard', async () => {
    const unshallowCharacter = vi.fn(async () => { throw new Error('loaded requested identity'); });
    const error = vi.fn();
    const control = { dataset: { chid: '0' } };
    const context = {
        document: { querySelector: () => control }, menu_type: 'edit', unshallowCharacter,
        toastr: { error }, $: () => { throw new Error('popup greeting identity must not use jQuery'); },
    };
    const open = createAlternateGreetingsEditorFromModule(context);
    await expect(open()).rejects.toThrow('loaded requested identity');
    expect(unshallowCharacter).toHaveBeenCalledWith('0');
    delete control.dataset.chid;
    await open();
    expect(error).toHaveBeenCalledWith('Does not have an Id for this character in editor menu.');
    expect(unshallowCharacter).toHaveBeenCalledTimes(1);
});
