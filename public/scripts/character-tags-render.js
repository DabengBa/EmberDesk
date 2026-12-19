import { uuidv4 } from './utils.js';
import { t, translate } from '/react/login/workspace/foundation.js';
import { INTERACTABLE_CONTROL_CLASS } from '/react/login/workspace/foundation.js';
import { FILTER_STATES, isFilterState } from './filters.js';
import { accountStorage } from '/react/login/workspace/settings.js';
import { requireCharacterTagsShellContext } from './character-tags-shell-context.js';
import { tags, TAG_FOLDER_TYPES, characterTagsService, compareTagsForSort } from './character-tags-core.js';
import {
    getDraftTagIds,
    getTagsList,
    getTagKey,
    getTagKeyForEntity,
    getTagKeyForEntityElement,
    isBogusFolder,
} from './character-tags-model.js';
import {
    getFilterHelper,
    getFilterStorageKey,
    isMainCharacterList,
    determineTagFilterState,
    toggleTagThreeState,
    runTagFilters,
    updateTagFilterIndicator,
} from './character-tags-filters.js';

const TAG_TEMPLATE = globalThis.document?.querySelector('#tag_template .tag');
const FOLDER_TEMPLATE = globalThis.document?.querySelector('#bogus_folder_template .bogus_folder_select');

/** @type {string[]} */
let expanded_tags_cache = [];

const DEFAULT_TAGS_LIMIT = 50;

/**
 * Writes tag colors without invoking jQuery color hooks. Missing values leave the template unchanged.
 * @param {Iterable<HTMLElement>} elements
 * @param {Tag} tag
 */
function applyTagColors(elements, tag) {
    for (const element of elements) {
        if (tag.color != null) element.style.backgroundColor = tag.color;
        if (tag.color2 != null) element.style.color = tag.color2;
    }
}

/**
 * Builds the tag block for the specified item.
 * @param {Tag} tag The tag item
 * @param {any[]} entities The list ob sub items for this tag
 * @param {number} hidden A count of how many sub items are hidden
 * @param {boolean} isUseless Whether the tag is useless (should be displayed greyed out)
 * @returns The html for the tag block
 */
export function getTagBlock(tag, entities, hidden = 0, isUseless = false) {
    let count = entities.length;

    const tagFolder = TAG_FOLDER_TYPES[tag.folder_type];

    const template = FOLDER_TEMPLATE.cloneNode(true);
    template.classList.add(...tagFolder.class.split(/\s+/).filter(Boolean));
    template.setAttribute('tagid', tag.id);
    template.id = `BogusFolder${tag.id}`;
    const avatars = template.querySelectorAll('.avatar');
    applyTagColors(avatars, tag);
    for (const avatar of avatars) avatar.setAttribute('title', `[Folder] ${tag.name}`);
    const name = template.querySelector('.ch_name');
    name.textContent = tag.name;
    name.setAttribute('title', `[Folder] ${tag.name}`);
    template.querySelector('.bogus_folder_hidden_counter').textContent = hidden > 0 ? `${hidden} hidden` : '';
    template.querySelector('.bogus_folder_counter').textContent = `${count} ` + (count != 1 ? t`characters` : t`character`);
    template.querySelector('.bogus_folder_icon').classList.add(...tagFolder.fa_icon.split(/\s+/).filter(Boolean));
    if (isUseless) template.classList.add('useless');

    requireCharacterTagsShellContext().buildAvatarList(Array.from(template.querySelectorAll('.bogus_folder_avatars_block')), entities);

    return template;
}

/**
 * Resolves a selector, element, element list or array into a plain array of elements.
 * @param {JQuery<HTMLElement>|HTMLElement|string} element
 * @returns {HTMLElement[]}
 */
export function resolveTagListElements(element) {
    if (typeof element === 'string') {
        return Array.from(document.querySelectorAll(element));
    }
    if (!element) return [];
    if (Array.isArray(element) || (typeof element.length === 'number' && !element.nodeType && !element.querySelectorAll)) return Array.from(element);
    return [element];
}

export function createTagMapFromList(listElement, key) {
    const tagIds = listElement === '#tagList'
        ? getDraftTagIds()
        : resolveTagListElements(listElement).flatMap(element => Array.from(element.querySelectorAll('.tag'), tag => tag.getAttribute('id')));
    characterTagsService.replace(key, tagIds);
}

function prepareTagPrint(element, { tags: tagOverride, addTag, forEntityOrKey, empty, sort, tagOptions }) {
    const elements = resolveTagListElements(element);
    const key = forEntityOrKey !== undefined ? getTagKeyForEntity(forEntityOrKey) : getTagKey();
    let printableTags = tagOverride ? (typeof tagOverride === 'function' ? tagOverride() : tagOverride) : getTagsList(key, sort);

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

function isTagListExpanded(elements, key, element) {
    return elements.some(container => container.classList.contains('tags-expanded'))
        || (expanded_tags_cache.length && expanded_tags_cache.indexOf(key ?? getTagKeyForEntityElement(element)) >= 0);
}

function getTagPrintVisibility() {
    const isFilterActive = tag => tag.filter_state && !isFilterState(tag.filter_state, FILTER_STATES.UNDEFINED);
    return {
        shouldPrintTag: tag => isBogusFolder(tag) || isFilterActive(tag),
    };
}

function applyCustomTagAction(tag, customAction, tagOptions) {
    if (!customAction) return;
    const action = customAction(tag);
    if (action && typeof action !== 'function') {
        console.error('The action parameter must return a function for tag.', tag);
    } else {
        tagOptions.action = action;
    }
}

function createPlaceholderAction(elements, key, options) {
    return (_, event) => {
        const elementKey = key ?? getTagKeyForEntityElement(elements);
        console.log(`Hidden tags shown for element ${elementKey}`);

        for (const container of elements) container.classList.add('tags-expanded');
        expanded_tags_cache.push(elementKey);

        event.stopPropagation();
        printTagList(elements, { tags: options.tags, addTag: options.addTag, forEntityOrKey: options.forEntityOrKey, empty: options.empty, tagActionSelector: options.tagActionSelector, tagOptions: options.tagOptions, inactiveTags: options.inactiveTags });
    };
}

export function printTagList(element, options = {}) {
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
        const placeholderTag = {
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

/**
 * Appends a tag to the list element
 *
 * @param {JQuery<HTMLElement>} listElement - List element
 * @param {Tag} tag - Tag object to append
 * @param {TagOptions} [options={}] - Options for tag behavior
 * @returns {void}
 */
export function appendTagToList(listElement, tag, { removable = false, isFilter = false, action = undefined, removeAction = undefined, isGeneralList = false, skipExistsCheck = false, isInactive = false } = {}) {
    if (!listElement) {
        return;
    }
    const nativeAction = action ?? tag.action;
    {
        const containers = resolveTagListElements(listElement);
        if (!skipExistsCheck && containers.some(container => Array.from(container.querySelectorAll('.tag')).some(node => node.getAttribute('id') === String(tag.id)))) return;
        for (const container of containers) {
            const node = TAG_TEMPLATE?.cloneNode(true);
            if (!node) continue;
            node.id = tag.id;
            if (tag.color != null) node.style.backgroundColor = tag.color;
            if (tag.color2 != null) node.style.color = tag.color2;
            const name = node.querySelector('.tag_name');
            if (name) name.textContent = tag.name;
            const remove = node.querySelector('.tag_remove');
            if (remove) {
                remove.style.display = removable ? '' : 'none';
                if (removable && removeAction) {
                    node.setAttribute('custom-remove-action', 'true');
                    remove.addEventListener('click', () => { if (removeAction(tag) !== false) node.remove(); });
                }
            }
            if (tag.class) node.classList.add(...tag.class.split(/\s+/).filter(Boolean));
            if (tag.title) node.setAttribute('title', tag.title);
            if (tag.icon && name) {
                name.textContent = '';
                name.setAttribute('title', `${translate(tag.name)} ${tag.title || ''}`.trim());
                name.classList.add(...tag.icon.split(/\s+/).filter(Boolean));
                node.classList.add('actionable');
            }
            if (isInactive) node.classList.add('tag-absent');
            if ((isFilter || nativeAction) && isGeneralList) {
                const helper = getFilterHelper(listElement);
                const isFilterActionable = nativeAction && 'filter_state' in tag;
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

function onTagFilterClick(listElement) {
    const tagId = this.getAttribute('id');
    const existingTag = tags.find(tag => tag.id === tagId);
    const parent = this.closest('.tags');

    let state = toggleTagThreeState(this);

    const filterHelper = getFilterHelper(listElement);

    if (existingTag && isMainCharacterList(filterHelper)) {
        existingTag.filter_state = state;
        requireCharacterTagsShellContext().saveSettingsDebounced();
    }

    const storagePrefix = getFilterStorageKey(filterHelper);
    if (storagePrefix && existingTag) {
        const storageKey = `${storagePrefix}_tag_${tagId}`;
        accountStorage.setItem(storageKey, state);
    }

    runTagFilters(listElement);

    setTimeout(() => Array.from(parent?.querySelectorAll('.tag') ?? []).find(node => node.getAttribute('id') === tagId)?.focus(), requireCharacterTagsShellContext().state.DEFAULT_PRINT_TIMEOUT + 1);

    updateTagFilterIndicator(listElement);
}
