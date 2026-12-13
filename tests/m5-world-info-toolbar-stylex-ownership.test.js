import { expect, jest, test } from '@jest/globals';
import fs from 'node:fs';

const read = relative => fs.readFileSync(new URL(`../${relative}`, import.meta.url), 'utf8');

const styleXmock = {
    keyframes: value => value,
    firstThatWorks: (...values) => values,
    props: style => ({ className: `_wi_${style.__name ?? 'root'}` }),
    create: styles => Object.fromEntries(Object.entries(styles).map(([name, value]) => [name, { ...value, __name: name }])),
};
jest.unstable_mockModule('@stylexjs/stylex', () => styleXmock);

jest.unstable_mockModule('@/styles/world-info-workbench.styles', () => ({
    worldInfoNativeToolbarStyles: Object.fromEntries(
        ['toolbar', 'group', 'worldGroup', 'filterGroup', 'createButton', 'search', 'sort', 'moreWrapper', 'dropdown', 'menuItem', 'menuIcon', 'menuDivider'].map(name => [name, { __name: name }]),
    ),
    worldInfoNativePopupStyles: Object.fromEntries(
        ['root', 'entryList', 'conflictDetails'].map(name => [name, { __name: name }]),
    ),
    worldInfoNativeEditorStyles: Object.fromEntries(
        ['workbench', 'entry', 'card', 'toggle', 'accordion', 'actions', 'form', 'modal', 'bottom'].map(name => [name, { __name: name }]),
    ),
}), { virtual: true });


class FakeElement {
    constructor(id = '', className = '') {
        this.id = id;
        this.tagName = '';
        this._classes = new Set(className.split(/\s+/).filter(Boolean));
        this.children = [];
        this.classList = {
            contains: name => this._classes.has(name),
            add: name => this._classes.add(name),
        };
    }
    get className() { return Array.from(this._classes).join(' '); }
    matches(selector) {
        return selector.split(',').some(part => {
            const trimmed = part.trim();
            if (trimmed.startsWith('.')) return this._classes.has(trimmed.slice(1));
            const id = trimmed.match(/^#([\w-]+)/)?.[1];
            if (id) return this.id === id;
            return trimmed.toUpperCase() === this.tagName;
        });
    }
    querySelector(selector) {
        for (const child of this.children) {
            if (child.matches(selector)) return child;
            const nested = child.querySelector(selector);
            if (nested) return nested;
        }
        return null;
    }
    querySelectorAll(selector) {
        const found = [];
        for (const child of this.children) {
            if (child.matches(selector)) found.push(child);
            found.push(...child.querySelectorAll(selector));
        }
        return found;
    }
}

test('native toolbar presentation is compiled StyleX applied only to supplied template nodes', () => {
    const toolbarStyleSource = read('app/styles/world-info-workbench.world-info-native-toolbar-styles.styles.ts');
    const styleSource = [
        toolbarStyleSource,
        read('app/styles/world-info-workbench.world-info-native-popup-styles.styles.ts'),
        read('app/styles/world-info-workbench.world-info-native-editor-styles.styles-part1.ts'),
        read('app/styles/world-info-workbench.world-info-native-editor-styles.styles-part2.ts'),
        read('app/styles/world-info-workbench.world-info-native-editor-styles.styles-part3.ts'),
    ].join('\n');
    expect(toolbarStyleSource).toContain('export const worldInfoNativeToolbarStyles = stylex.create({');
    expect(toolbarStyleSource).toContain('\':is(#world_toolbar)\'');
    expect(toolbarStyleSource).toContain('\':is(#world_more_menu_dropdown)\'');
    expect(toolbarStyleSource).toContain('\':is(#world_more_menu_dropdown .options-menu)\'');
    expect(toolbarStyleSource).toContain('\':is(#world_more_menu_dropdown .options-content-hr)\'');
    expect(toolbarStyleSource).not.toMatch(/display:\s*'none !important'/);

    const presentationSource = read('app/compat/world-info-native-presentation.ts');
    expect(presentationSource).toContain('stylex.props(worldInfoNativeToolbarStyles.toolbar).className');
    expect(presentationSource).toContain('export function applyWorldInfoNativeToolbarPresentation');
    expect(presentationSource).toContain('dropdown?.querySelectorAll(\'.options-menu\')');
    const startupSource = read('app/compat/workspace-startup-native.ts');
    const replay = startupSource.slice(startupSource.indexOf('registerPanelHook(\'world-info-body\','), startupSource.indexOf('initRossMods({'));
    expect(replay).toContain('applyWorldInfoNativeToolbarPresentation(');
    expect(replay).toContain('initWorldInfo();');
    expect(replay).toContain('rehydrateWorldInfoPanel({ resetEmptyEditor: false });');
    expect(presentationSource).not.toContain('MutationObserver');
    expect(replay).not.toContain('MutationObserver');

    expect(fs.existsSync(new URL('../public/css/world-info.css', import.meta.url))).toBe(false);
    expect(styleSource).toContain('\':is(#world_more_menu_dropdown .options-menu[aria-disabled="true"])\'');
    expect(styleSource).toContain('pointerEvents: \'none\'');
    expect(styleSource).toContain('\':is(#world_popup)\'');
    expect(styleSource).toContain('\':is(#world_popup_entries_list)\'');
});

test('presentation application is idempotent and preserves native template identity', async () => {
    const { applyWorldInfoNativeToolbarPresentation, worldInfoNativeToolbarPresentationClasses } = await import('../app/compat/world-info-native-presentation.ts');
    const toolbar = new FakeElement('', 'flex-container alignitemscenter');
    toolbar.id = 'world_toolbar';
    const worldGroup = new FakeElement('', 'wi-toolbar-world-group');
    const filterGroup = new FakeElement('', 'wi-toolbar-filter-group');
    const create = new FakeElement('', 'menu_button fa-solid fa-plus wi-disabled-action');
    create.id = 'world_create_button';
    const search = new FakeElement('', 'text_pole textarea_compact');
    search.id = 'world_info_search';
    const sort = new FakeElement('', 'text_pole textarea_compact');
    sort.id = 'world_info_sort_order';
    const wrapper = new FakeElement('', 'menu_button_icon');
    wrapper.id = 'world_more_menu_wrapper';
    const dropdown = new FakeElement('', 'options-content');
    dropdown.id = 'world_more_menu_dropdown';
    const item = new FakeElement('world_create_world', 'options-menu');
    const icon = new FakeElement('', 'fa-solid fa-globe fa-fw');
    icon.tagName = 'I';
    const divider = new FakeElement('', 'options-content-hr');
    dropdown.children.push(item, divider);
    item.children.push(icon);
    wrapper.children.push(dropdown);
    filterGroup.children.push(search, sort, wrapper);
    worldGroup.children.push(create);
    toolbar.children.push(worldGroup, filterGroup);
    const container = new FakeElement();
    container.children.push(toolbar);

    applyWorldInfoNativeToolbarPresentation(container);
    applyWorldInfoNativeToolbarPresentation(container);
    expect(toolbar.id).toBe('world_toolbar');
    expect(toolbar._classes.has('flex-container')).toBe(true);
    expect(toolbar._classes.has('alignitemscenter')).toBe(true);
    expect(worldGroup._classes.has('wi-toolbar-world-group')).toBe(true);
    expect(create._classes.has('wi-disabled-action')).toBe(true);
    expect(item._classes.has('options-menu')).toBe(true);
    expect(dropdown.id).toBe('world_more_menu_dropdown');
    expect(container.querySelector('#world_more_menu_dropdown')).toBe(dropdown);
    expect(dropdown._classes.has('_wi_dropdown')).toBe(true);
    expect(toolbar._classes.has(worldInfoNativeToolbarPresentationClasses.toolbar)).toBe(true);
    expect(dropdown._classes.has(worldInfoNativeToolbarPresentationClasses.dropdown)).toBe(true);
    expect(item._classes.has(worldInfoNativeToolbarPresentationClasses.menuItem)).toBe(true);
    expect(icon._classes.has(worldInfoNativeToolbarPresentationClasses.menuIcon)).toBe(true);
    expect(divider._classes.has(worldInfoNativeToolbarPresentationClasses.menuDivider)).toBe(true);
    expect(dropdown.className.split(/\s+/).filter(Boolean).filter(name => name === worldInfoNativeToolbarPresentationClasses.dropdown)).toHaveLength(1);
});
