import * as stylex from '@stylexjs/stylex';
import {
    worldInfoNativeEditorStyles,
    worldInfoNativePopupStyles,
    worldInfoNativeToolbarStyles,
} from '@/styles/world-info-workbench.styles';


function addClasses(element: Element | null | undefined, ...values: Array<string | null | undefined>): void {
    if (!element) return;
    for (const value of values) {
        if (!value) continue;
        for (const name of value.split(/\s+/).filter(Boolean)) {
            if (!element.classList.contains(name)) element.classList.add(name);
        }
    }
}

function addClassesToAll(
    elements: Iterable<Element>,
    ...values: Array<string | null | undefined>
): void {
    for (const element of elements) addClasses(element, ...values);
}

const classes = {
    toolbar: stylex.props(worldInfoNativeToolbarStyles.toolbar).className,
    group: stylex.props(worldInfoNativeToolbarStyles.group).className,
    worldGroup: stylex.props(worldInfoNativeToolbarStyles.worldGroup).className,
    filterGroup: stylex.props(worldInfoNativeToolbarStyles.filterGroup).className,
    createButton: stylex.props(worldInfoNativeToolbarStyles.createButton).className,
    search: stylex.props(worldInfoNativeToolbarStyles.search).className,
    sort: stylex.props(worldInfoNativeToolbarStyles.sort).className,
    moreWrapper: stylex.props(worldInfoNativeToolbarStyles.moreWrapper).className,
    dropdown: stylex.props(worldInfoNativeToolbarStyles.dropdown).className,
    menuItem: stylex.props(worldInfoNativeToolbarStyles.menuItem).className,
    menuIcon: stylex.props(worldInfoNativeToolbarStyles.menuIcon).className,
    menuDivider: stylex.props(worldInfoNativeToolbarStyles.menuDivider).className,
    popupRoot: stylex.props(worldInfoNativePopupStyles.root).className,
    popupEntryList: stylex.props(worldInfoNativePopupStyles.entryList).className,
    popupConflictDetails: stylex.props(worldInfoNativePopupStyles.conflictDetails).className,
    workbench: stylex.props(worldInfoNativeEditorStyles.workbench).className,
    entry: stylex.props(worldInfoNativeEditorStyles.entry).className,
    card: stylex.props(worldInfoNativeEditorStyles.card).className,
    toggle: stylex.props(worldInfoNativeEditorStyles.toggle).className,
    accordion: stylex.props(worldInfoNativeEditorStyles.accordion).className,
    actions: stylex.props(worldInfoNativeEditorStyles.actions).className,
    form: stylex.props(worldInfoNativeEditorStyles.form).className,
    modal: stylex.props(worldInfoNativeEditorStyles.modal).className,
    bottom: stylex.props(worldInfoNativeEditorStyles.bottom).className,
};

/**
 * Attach compiled presentation classes to the native `world-info-body`
 * template once, via the deferred-panel load hook. IDs, legacy classes,
 * inline visibility and the native event bindings are left untouched.
 */
export function applyWorldInfoNativeToolbarPresentation(container: Element | null | undefined): void {
    if (!container) return;

    addClasses(container.querySelector('#world_toolbar'), classes.toolbar);
    addClassesToAll(container.querySelectorAll('.wi-toolbar-world-group, .wi-toolbar-filter-group'), classes.group);
    addClasses(container.querySelector('.wi-toolbar-world-group'), classes.worldGroup);
    addClasses(container.querySelector('.wi-toolbar-filter-group'), classes.filterGroup);
    addClasses(container.querySelector('#world_create_button'), classes.createButton);
    addClasses(container.querySelector('#world_info_search'), classes.search);
    addClasses(container.querySelector('#world_info_sort_order'), classes.sort);
    addClasses(container.querySelector('#world_more_menu_wrapper'), classes.moreWrapper);
    const dropdown = container.querySelector('#world_more_menu_dropdown');
    addClasses(dropdown, classes.dropdown);
    for (const item of dropdown?.querySelectorAll('.options-menu') ?? []) {
        addClasses(item, classes.menuItem);
        for (const icon of item.querySelectorAll('i')) addClasses(icon, classes.menuIcon);
    }
    for (const divider of dropdown?.querySelectorAll('.options-content-hr') ?? []) {
        addClasses(divider, classes.menuDivider);
    }

    addClasses(container, classes.popupRoot);
    addClasses(container.querySelector('#world_popup_entries_list'), classes.popupEntryList);
    addClassesToAll(container.querySelectorAll('.world-info-conflict-details'), classes.popupConflictDetails);
}

/**
 * Attach compiled presentation classes to the declarative
 * `#entry_edit_template` nodes, which are cloned into the real World Info
 * editor/list. Legacy class names, names, state attributes and native event
 * bindings are retained.
 */
export function applyWorldInfoNativeEditorPresentation(template: Element | null | undefined): void {
    if (!template) return;

    addClassesToAll(template.querySelectorAll('.world_entry'), classes.entry);
    addClassesToAll(template.querySelectorAll('.world_entry_form'), classes.entry);
    addClassesToAll(template.querySelectorAll('.wi-card-entry'), classes.card);
    addClassesToAll(template.querySelectorAll('.wi-card-header'), classes.card);
    addClassesToAll(template.querySelectorAll('.wi-card-body-wrap'), classes.card);
    addClassesToAll(template.querySelectorAll('.wi-card-expand-button'), classes.card);
    addClassesToAll(template.querySelectorAll('.wi-card-title-row'), classes.card);
    addClassesToAll(template.querySelectorAll('.wi-card-title-field'), classes.card);
    addClassesToAll(template.querySelectorAll('.wi-card-title-input'), classes.card);
    addClassesToAll(template.querySelectorAll('.wi-card-title-edit'), classes.card);
    addClassesToAll(template.querySelectorAll('.wi-card-position-control'), classes.card);
    addClassesToAll(template.querySelectorAll('.wi-card-active-toggle'), classes.toggle);
    addClassesToAll(template.querySelectorAll('.wi-card-active-toggle-track'), classes.toggle);
    addClassesToAll(template.querySelectorAll('.wi-card-active-toggle-knob'), classes.toggle);
    addClassesToAll(template.querySelectorAll('.inline-drawer-content'), classes.accordion);
    addClassesToAll(template.querySelectorAll('.world_entry_edit'), classes.accordion);
    addClassesToAll(template.querySelectorAll('.wi-accordion'), classes.accordion);
    addClassesToAll(template.querySelectorAll('.wi-accordion-header'), classes.accordion);
    addClassesToAll(template.querySelectorAll('.wi-accordion-content'), classes.accordion);
    addClassesToAll(template.querySelectorAll('.wi-card-actions'), classes.actions);
    addClassesToAll(template.querySelectorAll('.disabledWIEntry'), classes.actions);
    addClassesToAll(template.querySelectorAll('.wi-card-checkbox'), classes.actions);
    addClassesToAll(template.querySelectorAll('.wi-card-selected'), classes.actions);
    addClassesToAll(template.querySelectorAll('.world_entry_form_control'), classes.form);
    addClassesToAll(template.querySelectorAll('.world_entry_thin_controls'), classes.form);
    addClassesToAll(template.querySelectorAll('.wi-content-grid'), classes.form);
    addClassesToAll(template.querySelectorAll('.wi-content-open'), classes.form);
    addClassesToAll(template.querySelectorAll('.wi-content-preview'), classes.form);
    addClassesToAll(template.querySelectorAll('.wi-content-summary-meta'), classes.form);
    addClassesToAll(template.querySelectorAll('.wi-content-counter'), classes.form);
    addClassesToAll(template.querySelectorAll('.wi-content-summary-icon'), classes.form);
    addClassesToAll(template.querySelectorAll('.wi-content-editor-modal'), classes.modal);
    addClassesToAll(template.querySelectorAll('.wi-content-editor-backdrop'), classes.modal);
    addClassesToAll(template.querySelectorAll('.wi-content-editor-panel'), classes.modal);
    addClassesToAll(template.querySelectorAll('.wi-content-editor-header'), classes.modal);
    addClassesToAll(template.querySelectorAll('.wi-content-editor-heading'), classes.modal);
    addClassesToAll(template.querySelectorAll('.wi-content-editor-title'), classes.modal);
    addClassesToAll(template.querySelectorAll('.wi-content-editor-meta'), classes.modal);
    addClassesToAll(template.querySelectorAll('.wi-content-editor-close'), classes.modal);
    addClassesToAll(template.querySelectorAll('.wi-content-editor-footer'), classes.modal);
    addClassesToAll(template.querySelectorAll('.world_entry_form_horizontal'), classes.bottom);
    addClassesToAll(template.querySelectorAll('.wi-enter-footer-text'), classes.bottom);
    addClassesToAll(template.querySelectorAll('.wi-injection-controls'), classes.bottom);
}

export const worldInfoNativeToolbarPresentationClasses = classes;
export const worldInfoNativePresentationClasses = classes;
