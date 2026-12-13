import { expect, jest, test } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = relative => fs.readFileSync(path.join(repoRoot, relative), 'utf8');

const styleXmock = {
    keyframes: value => value,
    firstThatWorks: (...values) => values,
    props: style => ({ className: `_wi_${style.__name ?? 'root'}` }),
    create: styles => Object.fromEntries(Object.entries(styles).map(([name, value]) => [name, { ...value, __name: name }])),
};
jest.unstable_mockModule('@stylexjs/stylex', () => styleXmock);

const styleNames = {
    toolbar: ['toolbar', 'group', 'worldGroup', 'filterGroup', 'createButton', 'search', 'sort', 'moreWrapper', 'dropdown', 'menuItem', 'menuIcon', 'menuDivider'],
    popup: ['root', 'entryList', 'conflictDetails'],
    editor: ['workbench', 'entry', 'card', 'toggle', 'accordion', 'actions', 'form', 'modal', 'bottom'],
};
jest.unstable_mockModule('@/styles/world-info-workbench.styles', () => ({
    worldInfoNativeToolbarStyles: Object.fromEntries(styleNames.toolbar.map(name => [name, { __name: name }])),
    worldInfoNativePopupStyles: Object.fromEntries(styleNames.popup.map(name => [name, { __name: name }])),
    worldInfoNativeEditorStyles: Object.fromEntries(styleNames.editor.map(name => [name, { __name: name }])),
}), { virtual: true });

const { worldInfoNativePresentationClasses } = await import(path.join(repoRoot, 'app/compat/world-info-native-presentation.ts'));

class FakeElement {
    constructor(classes = '', tagName = '') {
        this.tagName = tagName;
        this._classes = new Set(classes.split(/\s+/).filter(Boolean));
        this.children = [];
    }

    get classList() {
        const classes = this._classes;
        return {
            contains: name => classes.has(name),
            add: name => classes.add(name),
        };
    }

    get className() {
        return [...this._classes].join(' ');
    }

    matches(selector) {
        return selector.split(',').some(part => {
            const trimmed = part.trim();
            if (trimmed.startsWith('.') || trimmed.startsWith('#')) return this._classes.has(trimmed);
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

    add(selector, classes = '', tagName = '') {
        const child = new FakeElement(classes, tagName);
        child._classes.add(selector);
        this.children.push(child);
        return child;
    }
}

test('World Info ancillary stylesheet is fully owned by compiled StyleX presenters', () => {
    expect(fs.existsSync(path.join(repoRoot, 'public/css/world-info.css'))).toBe(false);

    const entry = read('app/components/workspace/workspace-entry.ts');
    expect(entry).not.toContain('/css/world-info.css');

    const styles = [
        read('app/styles/world-info-workbench.styles.ts'),
        read('app/styles/world-info-workbench.world-info-native-popup-styles.styles.ts'),
        read('app/styles/world-info-workbench.world-info-native-toolbar-styles.styles.ts'),
        read('app/styles/world-info-workbench.world-info-native-editor-styles.styles-part1.ts'),
        read('app/styles/world-info-workbench.world-info-native-editor-styles.styles-part2.ts'),
        read('app/styles/world-info-workbench.world-info-native-editor-styles.styles-part3.ts'),
    ].join('\n');
    for (const exportName of [
        'worldInfoNativePopupStyles',
        'worldInfoNativeToolbarStyles',
        'worldInfoNativeEditorStylesPart1',
        'worldInfoNativeEditorStylesPart2',
        'worldInfoNativeEditorStylesPart3',
    ]) {
        expect(styles).toContain(`export const ${exportName} = stylex.create({`);
    }
    expect(styles).toContain('export const worldInfoNativeEditorStyles = { ...worldInfoNativeEditorStylesPart1, ...worldInfoNativeEditorStylesPart2, ...worldInfoNativeEditorStylesPart3 }');
    for (const contract of [
        'content: "\'No entries found.\'"',
        '\':is(#world_popup_entries_list:empty::before)\'',
        '\':is(#world_more_menu_dropdown .options-menu[aria-disabled="true"])\'',
        '\':is(.wi-card-active-toggle.wi-status-enabled .wi-card-active-toggle-track)\'',
        '\':is(.wi-content-editor-panel textarea[name="content"])\'',
        '\':is(.world_entry_form_horizontal[name="WIEntryBottomControls"])\'',
        '\':is(#wi-holder[data-world-info-visible-owner="react"] #wiGlobalPanel)\'',
        '[narrowScreen]',
        '[motionOk]',
    ]) {
        expect(styles).toContain(contract);
    }

    const presentation = read('app/compat/world-info-native-presentation.ts');
    expect(presentation).toContain('export function applyWorldInfoNativeToolbarPresentation');
    expect(presentation).toContain('export function applyWorldInfoNativeEditorPresentation');
    expect(presentation).toContain('export const worldInfoNativePresentationClasses =');
    expect(presentation).not.toContain('MutationObserver');

    const startup = read('app/compat/workspace-startup-native.ts');
    expect(startup).toContain('applyWorldInfoNativeToolbarPresentation(');
    expect(startup).toContain('applyWorldInfoNativeEditorPresentation(document.querySelector(\'#entry_edit_template\'))');

    expect(read('app/components/workspace/WorkspaceHostTagViewTemplates.tsx')).toContain('<WorldEntryTemplate />');
    const host = read('app/components/workspace/WorldEntryTemplate.tsx');
    for (const legacyClass of [
        'world_entry_form wi-card-entry',
        'wi-card-header',
        'wi-card-body-wrap',
        'wi-card-expand-button',
        'wi-card-title-row',
        'wi-card-title-field',
        'wi-card-active-toggle-track',
        'wi-accordion-header',
        'wi-content-grid',
        'wi-content-open',
        'wi-content-editor-modal',
        'world_entry_form_horizontal',
    ]) {
        expect(host).toContain(legacyClass);
    }
});

test('compiled presenters attach every remaining presentation family to actual nodes', async () => {
    const {
        applyWorldInfoNativeToolbarPresentation,
        applyWorldInfoNativeEditorPresentation,
    } = await import(path.join(repoRoot, 'app/compat/world-info-native-presentation.ts'));

    const panel = new FakeElement();
    panel.add('#world_toolbar');
    panel.add('.wi-toolbar-world-group');
    panel.add('.wi-toolbar-filter-group');
    panel.add('#world_create_button');
    panel.add('#world_info_search');
    panel.add('#world_info_sort_order');
    panel.add('#world_more_menu_wrapper');
    const dropdown = panel.add('#world_more_menu_dropdown');
    const item = dropdown.add('.options-menu');
    item.add('i', 'i', 'I');
    dropdown.add('.options-content-hr');
    panel.add('#world_popup_entries_list');
    panel.add('.world-info-conflict-details');

    applyWorldInfoNativeToolbarPresentation(panel);
    applyWorldInfoNativeToolbarPresentation(panel);

    for (const [selector, name] of [
        ['#world_toolbar', 'toolbar'],
        ['#world_create_button', 'createButton'],
        ['#world_info_search', 'search'],
        ['#world_info_sort_order', 'sort'],
        ['#world_more_menu_wrapper', 'moreWrapper'],
        ['#world_more_menu_dropdown', 'dropdown'],
        ['#world_popup_entries_list', 'entryList'],
        ['.world-info-conflict-details', 'conflictDetails'],
    ]) {
        expect(panel.querySelector(selector).classList.contains(`_wi_${name}`)).toBe(true);
    }
    expect(item.classList.contains(worldInfoNativePresentationClasses.menuItem)).toBe(true);
    expect(item.querySelector('i').classList.contains(worldInfoNativePresentationClasses.menuIcon)).toBe(true);

    const template = new FakeElement();
    for (const selector of [
        '.world_entry', '.world_entry_form', '.wi-card-entry', '.wi-card-header', '.wi-card-body-wrap',
        '.wi-card-expand-button', '.wi-card-title-row', '.wi-card-title-field', '.wi-card-title-input',
        '.wi-card-title-edit', '.wi-card-position-control', '.wi-card-active-toggle',
        '.wi-card-active-toggle-track', '.wi-card-active-toggle-knob', '.inline-drawer-content',
        '.world_entry_edit', '.wi-accordion', '.wi-accordion-header', '.wi-accordion-content',
        '.wi-card-actions', '.disabledWIEntry', '.wi-card-checkbox', '.wi-card-selected',
        '.world_entry_form_control', '.world_entry_thin_controls', '.wi-content-grid', '.wi-content-open',
        '.wi-content-preview', '.wi-content-summary-meta', '.wi-content-counter', '.wi-content-summary-icon',
        '.wi-content-editor-modal', '.wi-content-editor-backdrop', '.wi-content-editor-panel',
        '.wi-content-editor-header', '.wi-content-editor-heading', '.wi-content-editor-title',
        '.wi-content-editor-meta', '.wi-content-editor-close', '.wi-content-editor-footer',
        '.world_entry_form_horizontal', '.wi-enter-footer-text', '.wi-injection-controls',
    ]) {
        template.add(selector);
    }

    applyWorldInfoNativeEditorPresentation(template);
    applyWorldInfoNativeEditorPresentation(template);

    for (const [selector, name] of [
        ['.world_entry', 'entry'],
        ['.wi-card-entry', 'card'],
        ['.wi-card-active-toggle-track', 'toggle'],
        ['.wi-accordion-content', 'accordion'],
        ['.wi-card-actions', 'actions'],
        ['.world_entry_form_control', 'form'],
        ['.wi-content-editor-modal', 'modal'],
        ['.world_entry_form_horizontal', 'bottom'],
    ]) {
        expect(template.querySelector(selector).classList.contains(`_wi_${name}`)).toBe(true);
    }
});
