import toastr from '/react/login/workspace/notifications.js';
import { escapeHtml, removeFromArray, uuidv4 } from './utils.js';
import { POPUP_RESULT, POPUP_TYPE, callGenericPopup } from './popup.js';
import { renderTemplateFragment } from '/react/login/workspace/foundation.js';
import { INTERACTABLE_CONTROL_CLASS } from '/react/login/workspace/foundation.js';
import { t, translate } from '/react/login/workspace/foundation.js';
import { FILTER_STATES, isFilterState } from './filters.js';
import { requireCharacterTagsShellContext } from './character-tags-shell-context.js';
import {
    tag_map,
    tag_import_setting,
    characterTagsService,
    compareTagsForSort,
    newTag,
} from './character-tags-core.js';
import { getTag, getExistingTags, isBogusFolder } from './character-tags-model.js';
import { getOpenBogusFolders } from './character-tags-filters.js';

const IMPORT_EXLCUDED_TAGS = ['ROOT', 'TAVERN'];
const ANTI_TROLL_MAX_TAGS = 50;

export async function importTags(character, { importSetting = null } = {}) {
    const avatar = character.avatar;
    const tagNamesToImport = await handleTagImport(character, { importSetting });
    if (!requireCharacterTagsShellContext().state.characters.some(item => item.avatar === avatar)) return false;
    if (!tagNamesToImport?.length) {
        console.debug('No tags to import');
        return;
    }

    const tagsToImport = tagNamesToImport.map(tag => getTag(tag, { createNew: true }));
    const added = characterTagsService.assign([avatar], tagsToImport.map(tag => tag.id));
    const tagNames = tagsToImport.map(x => escapeHtml(x.name)).join(', ');

    if (added) {
        toastr.success(t`Imported tags:` + `<br />${tagNames}`, t`Importing Tags`, { escapeHtml: false });
    } else {
        toastr.error(t`Couldn't import tags:` + `<br />${tagNames}`, t`Importing Tags`, { escapeHtml: false });
    }

    return added;
}

async function handleTagImport(character, { importSetting = null } = {}) {
    const alreadyAssignedTags = tag_map[character.avatar] ?? [];
    const importTags = character.tags.map(t => t.trim()).filter(t => t)
        .filter(t => !IMPORT_EXLCUDED_TAGS.includes(t))
        .filter(t => {
            const existingTag = getTag(t);
            return !existingTag || !alreadyAssignedTags.includes(existingTag.id);
        })
        .slice(0, ANTI_TROLL_MAX_TAGS);
    const existingTags = getExistingTags(importTags);
    const newTags = importTags.filter(t => !existingTags.some(existingTag => existingTag.name.toLowerCase() === t.toLowerCase()))
        .map(newTag);
    const folderTags = getOpenBogusFolders();

    const setting = importSetting ?? tag_import_setting.ASK;

    switch (setting) {
        case tag_import_setting.ALL:
            return [...existingTags, ...newTags, ...folderTags].map(t => t.name);
        case tag_import_setting.ONLY_EXISTING:
            return [...existingTags, ...folderTags].map(t => t.name);
        case tag_import_setting.ASK: {
            if (!existingTags.length && !newTags.length && !folderTags.length) {
                return [];
            }
            return await showTagImportPopup(character, existingTags, newTags, folderTags);
        }
        case tag_import_setting.NONE:
            return [];
        default: throw new Error(`Invalid tag import setting: ${setting}`);
    }
}

async function showTagImportPopup(character, existingTags, newTags, folderTags) {
    const importButtons = {
        NONE: { result: 2, text: 'Import None' },
        ALL: { result: 3, text: 'Import All' },
        EXISTING: { result: 4, text: 'Import Existing' },
    };
    const popupContent = document.createElement('div');
    popupContent.append(await renderTemplateFragment('charTagImport', { charName: character.name }));

    printImportTags(popupContent.querySelector('#import_existing_tags_list'), existingTags);
    printImportTags(popupContent.querySelector('#import_new_tags_list'), newTags);
    printImportTags(popupContent.querySelector('#import_folder_tags_list'), folderTags);

    if (folderTags.length === 0) popupContent.querySelector('#folder_tags_block').style.display = 'none';

    const result = await callGenericPopup(popupContent, POPUP_TYPE.TEXT, null, {
        wider: true, okButton: 'Import', cancelButton: true,
        customButtons: Object.values(importButtons),
    });
    if (!result) {
        return [];
    }

    switch (result) {
        case POPUP_RESULT.AFFIRMATIVE:
        case importButtons.ALL.result:
            return [...existingTags, ...newTags, ...folderTags].map(t => t.name);
        case importButtons.EXISTING.result:
            return [...existingTags, ...folderTags].map(t => t.name);
        case importButtons.NONE.result:
        default:
            return [];
    }
}

function printImportTags(list, items, expanded = false) {
    items.sort(compareTagsForSort);
    const mustShow = tag => isBogusFolder(tag) || (tag.filter_state && !isFilterState(tag.filter_state, FILTER_STATES.UNDEFINED));
    const slots = Math.max((expanded ? Number.MAX_SAFE_INTEGER : 50) - items.filter(mustShow).length, 0);
    let additional = 0, skipped = 0;
    const rendered = new Set();
    const append = (tag, removable, action) => {
        if (rendered.has(String(tag.id))) return;
        const node = document.querySelector('#tag_template .tag')?.cloneNode(true);
        if (!node) return;
        rendered.add(String(tag.id));
        node.id = tag.id;
        if (tag.color != null) node.style.backgroundColor = tag.color;
        if (tag.color2 != null) node.style.color = tag.color2;
        const name = node.querySelector('.tag_name');
        const remove = node.querySelector('.tag_remove');
        if (name) name.textContent = tag.name;
        if (tag.class) node.classList.add(...tag.class.split(/\s+/).filter(Boolean));
        if (tag.title) node.setAttribute('title', tag.title);
        if (tag.icon && name) {
            name.textContent = '';
            name.setAttribute('title', `${translate(tag.name)} ${tag.title || ''}`.trim());
            name.classList.add(...tag.icon.split(/\s+/).filter(Boolean));
            node.classList.add('actionable');
        }
        if (remove) {
            remove.style.display = removable ? '' : 'none';
            if (removable) {
                node.setAttribute('custom-remove-action', 'true');
                remove.addEventListener('click', () => { if (removeFromArray(items, tag) !== false) node.remove(); });
            }
        }
        if (action) {
            node.classList.add('clickable-action', INTERACTABLE_CONTROL_CLASS);
            node.addEventListener('click', action);
        }
        list.append(node);
    };
    for (const tag of items) {
        if (mustShow(tag) || additional++ < slots) append(tag, true);
        else skipped++;
    }
    if (skipped) {
        append({ id: `placeholder_${uuidv4()}`, name: '...', title: `${skipped} tags not displayed.\n\nClick to expand remaining tags.`, color: 'transparent', class: 'placeholder-expander' }, false, event => {
            event.stopPropagation();
            list.classList.add('tags-expanded');
            list.replaceChildren();
            printImportTags(list, items, true);
        });
    }
}
