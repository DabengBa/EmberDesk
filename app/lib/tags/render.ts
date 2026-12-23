import { uuidv4 } from '../utils/index.ts';
import { t, translate } from '../i18n/runtime.ts';
import { INTERACTABLE_CONTROL_CLASS } from '../keyboard.ts';
import { FILTER_STATES, isFilterState } from '../characters/filters.ts';
import { accountStorage } from '../account-storage.ts';
import { requireCharacterTagsShellContext } from './shell-context.ts';
import { tags, TAG_FOLDER_TYPES, characterTagsService, compareTagsForSort, type Tag } from './core.ts';
import {
    getDraftTagIds,
    getTagsList,
    getTagKey,
    getTagKeyForEntity,
    getTagKeyForEntityElement,
    isBogusFolder,
} from './model.ts';
import {
    getFilterHelper,
    getFilterStorageKey,
    isMainCharacterList,
    determineTagFilterState,
    toggleTagThreeState,
    runTagFilters,
    updateTagFilterIndicator,
} from './filters.ts';

function getTagTemplate(): Element | null {
    return globalThis.document?.querySelector('#tag_template .tag') ?? null;
}
function getFolderTemplate(): Element | null {
    return globalThis.document?.querySelector('#bogus_folder_template .bogus_folder_select') ?? null;
}

const expanded_tags_cache: string[] = [];

const DEFAULT_TAGS_LIMIT = 50;

/**
 * Writes tag colors without invoking jQuery color hooks. Missing values leave the template unchanged.
 */
function applyTagColors(elements: Iterable<HTMLElement>, tag: Tag): void {
    for (const element of elements) {
        if (tag.color != null) element.style.backgroundColor = tag.color;
        if (tag.color2 != null) element.style.color = tag.color2;
    }
}

/**
 * Builds the tag block for the specified item.
 */
export function getTagBlock(tag: Tag, entities: any[], hidden = 0, isUseless = false): HTMLElement {
    const count = entities.length;

    const folderTypes = TAG_FOLDER_TYPES as Record<string, { class: string; fa_icon?: string }>;
    const tagFolder = folderTypes[tag.folder_type ?? 'NONE'] ?? TAG_FOLDER_TYPES.NONE;

    const template = getFolderTemplate()!.cloneNode(true) as HTMLElement;
    template.classList.add(...tagFolder.class.split(/\s+/).filter(Boolean));
    template.setAttribute('tagid', tag.id);
    template.id = `BogusFolder${tag.id}`;
    const avatars = template.querySelectorAll<HTMLElement>('.avatar');
    applyTagColors(avatars, tag);
    for (const avatar of avatars) avatar.setAttribute('title', `[Folder] ${tag.name}`);
    const name = template.querySelector('.ch_name');
    if (name) {
        name.textContent = tag.name;
        name.setAttribute('title', `[Folder] ${tag.name}`);
    }
    const hiddenCounter = template.querySelector('.bogus_folder_hidden_counter');
    if (hiddenCounter) hiddenCounter.textContent = hidden > 0 ? `${hidden} hidden` : '';
    const counter = template.querySelector('.bogus_folder_counter');
    if (counter) counter.textContent = `${count} ` + (count != 1 ? t`characters` : t`character`);
    const folderIcon = template.querySelector('.bogus_folder_icon');
    if (folderIcon && tagFolder.fa_icon) folderIcon.classList.add(...tagFolder.fa_icon.split(/\s+/).filter(Boolean));
    if (isUseless) template.classList.add('useless');

    requireCharacterTagsShellContext().buildAvatarList(Array.from(template.querySelectorAll('.bogus_folder_avatars_block')), entities);

    return template;
}

/**
 * Resolves a selector, element, element list or array into a plain array of elements.
 */
export function resolveTagListElements(element: any): HTMLElement[] {
    if (typeof element === 'string') {
        return Array.from(document.querySelectorAll<HTMLElement>(element));
    }
    if (!element) return [];
    if (Array.isArray(element) || (typeof element.length === 'number' && !element.nodeType && !element.querySelectorAll)) return Array.from(element);
    return [element];
}

export function createTagMapFromList(listElement: any, key: string): void {
    const tagIds = listElement === '#tagList'
        ? getDraftTagIds()
        : resolveTagListElements(listElement).flatMap(element => Array.from(element.querySelectorAll('.tag'), tag => tag.getAttribute('id')).filter((id): id is string => id !== null));
    characterTagsService.replace(key, tagIds);
}

interface PrepareTagPrintOptions {
    tags?: Tag[] | (() => Tag[]);
    addTag?: Tag | Tag[];
    forEntityOrKey?: any;
    empty?: boolean | 'always';
    sort?: boolean;
    tagOptions: Record<string, any>;
}

function prepareTagPrint(element: any, { tags: tagOverride, addTag, forEntityOrKey, empty, sort, tagOptions }: PrepareTagPrintOptions) {
    const elements = resolveTagListElements(element);
    const key = forEntityOrKey !== undefined ? getTagKeyForEntity(forEntityOrKey) : getTagKey();
    let printableTags: Tag[] = tagOverride ? (typeof tagOverride === 'function' ? tagOverride() : tagOverride) : getTagsList(key, sort);

    if (tagOptions.isCharacterList) {
        printableTags = printableTags.filter(tag => !tag.is_hidden_on_character_card);
    }

    if (empty === 'always' || (empty && (printableTags?.length > 0 || key))) {
        for (const container of elements) container.replaceChildren();
    }

    if (addTag) {
        const addTags = Array.isArray(addTag) ? addTag : [addTag];
        printableTags = printableTags.concat(addTags.filter(tag => tagOptions.skipExistsCheck || !printableTags.some(t => t.id === tag.id)));
    }

    if (sort) printableTags = printableTags.sort(compareTagsForSort);
    return { elements, key, printableTags };
}

function isTagListExpanded(elements: HTMLElement[], key: string | null | undefined, element: any): boolean {
    const resolvedKey = key ?? getTagKeyForEntityElement(element);
    return elements.some(container => container.classList.contains('tags-expanded'))
        || (expanded_tags_cache.length > 0 && resolvedKey !== undefined && expanded_tags_cache.indexOf(resolvedKey) >= 0);
}

function getTagPrintVisibility() {
    const isFilterActive = (tag: Tag) => Boolean(tag.filter_state && !isFilterState(tag.filter_state, FILTER_STATES.UNDEFINED));
    return {
        shouldPrintTag: (tag: Tag) => isBogusFolder(tag) || isFilterActive(tag),
    };
}

function applyCustomTagAction(tag: Tag, customAction: ((tag: Tag) => any) | null, tagOptions: Record<string, any>): void {
    if (!customAction) return;
    const action = customAction(tag);
    if (action && typeof action !== 'function') {
        console.error('The action parameter must return a function for tag.', tag);
    } else {
        tagOptions.action = action;
    }
}

export interface PrintTagListOptions {
    tags?: Tag[] | (() => Tag[]);
    addTag?: Tag | Tag[];
    forEntityOrKey?: any;
    empty?: boolean | 'always';
    sort?: boolean;
    tagActionSelector?: ((tag: Tag) => any) | null;
    tagOptions?: Record<string, any>;
    inactiveTags?: string[];
}

function createPlaceholderAction(elements: HTMLElement[], key: string | null | undefined, options: PrintTagListOptions) {
    return (_: any, event: Event) => {
        const elementKey = key ?? getTagKeyForEntityElement(elements);
        console.log(`Hidden tags shown for element ${elementKey}`);

        for (const container of elements) container.classList.add('tags-expanded');
        if (elementKey !== undefined) expanded_tags_cache.push(elementKey);

        event.stopPropagation();
        printTagList(elements, { tags: options.tags, addTag: options.addTag, forEntityOrKey: options.forEntityOrKey, empty: options.empty, tagActionSelector: options.tagActionSelector, tagOptions: options.tagOptions, inactiveTags: options.inactiveTags });
    };
}

export function printTagList(element: any, options: PrintTagListOptions = {}): void {
    const { tags: tagOverride = undefined, addTag = undefined, forEntityOrKey = undefined, empty = true, sort = true, tagActionSelector = undefined, tagOptions = {}, inactiveTags = [] } = options;
    const prepared = prepareTagPrint(element, { tags: tagOverride, addTag, forEntityOrKey, empty, sort, tagOptions });
    const { elements, key, printableTags } = prepared;
    const customAction = typeof tagActionSelector === 'function' ? tagActionSelector : null;
    const expanded = isTagListExpanded(elements, key, element);
    const tagsDisplayLimit = expanded ? Number.MAX_SAFE_INTEGER : DEFAULT_TAGS_LIMIT;
    const { shouldPrintTag } = getTagPrintVisibility();
    const mandatoryPrintTagsCount = printableTags.filter(shouldPrintTag).length;
    const availableSlotsForAdditionalTags = Math.max(tagsDisplayLimit - mandatoryPrintTagsCount, 0);
    let additionalTagsPrinted = 0;
    let tagsSkipped = 0;

    for (const tag of printableTags) {
        applyCustomTagAction(tag, customAction, tagOptions);
        if (shouldPrintTag(tag) || additionalTagsPrinted++ < availableSlotsForAdditionalTags) {
            const isInactive = inactiveTags.includes(tag.id);
            appendTagToList(elements, tag, { ...tagOptions, isInactive });
        } else {
            tagsSkipped++;
        }
    }

    if (tagsSkipped > 0) {
        const placeholderTag: Tag = {
            id: 'placeholder_' + uuidv4(),
            name: '...',
            title: `${tagsSkipped} tags not displayed.\n\nClick to expand remaining tags.`,
            color: 'transparent',
            action: createPlaceholderAction(elements, key, { tags: tagOverride, addTag, forEntityOrKey, empty, tagActionSelector, tagOptions, inactiveTags }),
            class: 'placeholder-expander',
        };
        appendTagToList(elements, placeholderTag, { ...tagOptions, removable: false });
    }
}

export interface AppendTagOptions {
    removable?: boolean;
    isFilter?: boolean;
    action?: (this: HTMLElement, filterHelper: any, event: Event) => any;
    removeAction?: (tag: Tag) => any;
    isGeneralList?: boolean;
    skipExistsCheck?: boolean;
    isInactive?: boolean;
}

/**
 * Appends a tag to the list element
 */
export function appendTagToList(
    listElement: any,
    tag: Tag,
    { removable = false, isFilter = false, action = undefined, removeAction = undefined, isGeneralList = false, skipExistsCheck = false, isInactive = false }: AppendTagOptions = {},
): void {
    if (!listElement) {
        return;
    }
    const nativeAction = action ?? tag.action;
    {
        const containers = resolveTagListElements(listElement);
        if (!skipExistsCheck && containers.some(container => Array.from(container.querySelectorAll('.tag')).some(node => node.getAttribute('id') === String(tag.id)))) return;
        for (const container of containers) {
            const node = getTagTemplate()?.cloneNode(true) as HTMLElement | undefined;
            if (!node) continue;
            node.id = tag.id;
            if (tag.color != null) node.style.backgroundColor = tag.color;
            if (tag.color2 != null) node.style.color = tag.color2;
            const name = node.querySelector('.tag_name');
            if (name) name.textContent = tag.name;
            const remove = node.querySelector<HTMLElement>('.tag_remove');
            if (remove) {
                remove.style.display = removable ? '' : 'none';
                if (removable && removeAction) {
                    node.setAttribute('custom-remove-action', 'true');
                    remove.addEventListener('click', () => { if (removeAction(tag) !== false) node.remove(); });
                }
            }
            if (tag.class) node.classList.add(...String(tag.class).split(/\s+/).filter(Boolean));
            if (tag.title) node.setAttribute('title', String(tag.title));
            if (tag.icon && name) {
                name.textContent = '';
                name.setAttribute('title', `${translate(tag.name)} ${tag.title || ''}`.trim());
                name.classList.add(...String(tag.icon).split(/\s+/).filter(Boolean));
                node.classList.add('actionable');
            }
            if (isInactive) node.classList.add('tag-absent');
            if ((isFilter || nativeAction) && isGeneralList) {
                const helper = getFilterHelper(listElement);
                const isFilterActionable = Boolean(nativeAction && 'filter_state' in tag);
                if (isFilter || isFilterActionable) toggleTagThreeState(node, { stateOverride: determineTagFilterState(helper, tag, isFilterActionable) });
            }
            if (isFilter) {
                node.addEventListener('click', () => onTagFilterClick.call(node, listElement));
                node.classList.add(INTERACTABLE_CONTROL_CLASS);
            }
            if (nativeAction) {
                const filter = getFilterHelper(listElement);
                node.addEventListener('click', event => nativeAction.call(node, filter, event));
                node.classList.add('clickable-action', INTERACTABLE_CONTROL_CLASS);
            }
            container.append(node);
        }
        return;
    }
}

function onTagFilterClick(this: HTMLElement, listElement: any): void {
    const tagId = this.getAttribute('id');
    const existingTag = tags.find(tag => tag.id === tagId);
    const parent = this.closest('.tags');

    const state = toggleTagThreeState(this);

    const filterHelper = getFilterHelper(listElement);

    if (existingTag && isMainCharacterList(filterHelper)) {
        existingTag.filter_state = state;
        requireCharacterTagsShellContext().saveSettingsDebounced?.();
    }

    const storagePrefix = getFilterStorageKey(filterHelper);
    if (storagePrefix && existingTag) {
        const storageKey = `${storagePrefix}_tag_${tagId}`;
        accountStorage.setItem(storageKey, state);
    }

    runTagFilters(listElement);

    setTimeout(() => Array.from(parent?.querySelectorAll<HTMLElement>('.tag') ?? []).find(node => node.getAttribute('id') === tagId)?.focus(), requireCharacterTagsShellContext().state.DEFAULT_PRINT_TIMEOUT + 1);

    updateTagFilterIndicator(listElement);
}
