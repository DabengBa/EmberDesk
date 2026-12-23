import toastr from '../notifications.ts';
import { escapeHtml, removeFromArray, uuidv4 } from '../utils/index.ts';
import { renderTemplateFragment } from '../templates.ts';
import { INTERACTABLE_CONTROL_CLASS } from '../keyboard.ts';
import { t, translate } from '../i18n/runtime.ts';
import { FILTER_STATES, isFilterState } from '../characters/filters.js';
import { requireCharacterTagsShellContext } from './shell-context.ts';
import {
    tag_map,
    tag_import_setting,
    characterTagsService,
    compareTagsForSort,
    newTag,
    type Tag,
} from './core.ts';
import { getTag, getExistingTags, isBogusFolder } from './model.ts';
import { getOpenBogusFolders } from './filters.ts';

const IMPORT_EXLCUDED_TAGS = ['ROOT', 'TAVERN'];
const ANTI_TROLL_MAX_TAGS = 50;

export async function importTags(character: any, { importSetting = null }: { importSetting?: number | null } = {}): Promise<boolean | undefined> {
    const avatar: string = character.avatar;
    const tagNamesToImport = await handleTagImport(character, { importSetting });
    if (!requireCharacterTagsShellContext().state.characters.some(item => item.avatar === avatar)) return false;
    if (!tagNamesToImport?.length) {
        console.debug('No tags to import');
        return;
    }

    const tagsToImport: Tag[] = tagNamesToImport.map(tag => getTag(tag, { createNew: true }));
    const added = characterTagsService.assign([avatar], tagsToImport.map(tag => tag.id));
    const tagNames = tagsToImport.map(x => escapeHtml(x.name)).join(', ');

    if (added) {
        toastr.success(t`Imported tags:` + `<br />${tagNames}`, t`Importing Tags`, { escapeHtml: false });
    } else {
        toastr.error(t`Couldn't import tags:` + `<br />${tagNames}`, t`Importing Tags`, { escapeHtml: false });
    }

    return added;
}

async function handleTagImport(character: any, { importSetting = null }: { importSetting?: number | null } = {}): Promise<string[]> {
    const alreadyAssignedTags = tag_map[character.avatar] ?? [];
    const importTagNames: string[] = (character.tags as string[]).map(tag => tag.trim()).filter(Boolean)
        .filter(tag => !IMPORT_EXLCUDED_TAGS.includes(tag))
        .filter(tag => {
            const existingTag = getTag(tag);
            return !existingTag || !alreadyAssignedTags.includes(existingTag.id);
        })
        .slice(0, ANTI_TROLL_MAX_TAGS);
    const existingTags: Tag[] = getExistingTags(importTagNames);
    const newTags: Tag[] = importTagNames.filter(tag => !existingTags.some(existingTag => existingTag.name.toLowerCase() === tag.toLowerCase()))
        .map(newTag);
    const folderTags = getOpenBogusFolders();

    const setting = importSetting ?? tag_import_setting.ASK;

    switch (setting) {
        case tag_import_setting.ALL:
            return [...existingTags, ...newTags, ...folderTags].map(tag => tag.name);
        case tag_import_setting.ONLY_EXISTING:
            return [...existingTags, ...folderTags].map(tag => tag.name);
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

async function showTagImportPopup(character: any, existingTags: Tag[], newTags: Tag[], folderTags: Tag[]): Promise<string[]> {
    const importButtons = {
        NONE: { result: 2, text: 'Import None' },
        ALL: { result: 3, text: 'Import All' },
        EXISTING: { result: 4, text: 'Import Existing' },
    };
    const popupContent = document.createElement('div');
    popupContent.append(await renderTemplateFragment('charTagImport', { charName: character.name }));

    const existingList = popupContent.querySelector<HTMLElement>('#import_existing_tags_list');
    const newList = popupContent.querySelector<HTMLElement>('#import_new_tags_list');
    const folderList = popupContent.querySelector<HTMLElement>('#import_folder_tags_list');
    if (existingList) printImportTags(existingList, existingTags);
    if (newList) printImportTags(newList, newTags);
    if (folderList) printImportTags(folderList, folderTags);

    const folderBlock = popupContent.querySelector<HTMLElement>('#folder_tags_block');
    if (folderTags.length === 0 && folderBlock) folderBlock.style.display = 'none';

    const { callGenericPopup, POPUP_TYPE, POPUP_RESULT } = requireCharacterTagsShellContext();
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
            return [...existingTags, ...newTags, ...folderTags].map(tag => tag.name);
        case importButtons.EXISTING.result:
            return [...existingTags, ...folderTags].map(tag => tag.name);
        case importButtons.NONE.result:
        default:
            return [];
    }
}

function printImportTags(list: HTMLElement, items: Tag[], expanded = false): void {
    items.sort(compareTagsForSort);
    const mustShow = (tag: Tag) => isBogusFolder(tag) || Boolean(tag.filter_state && !isFilterState(tag.filter_state, FILTER_STATES.UNDEFINED));
    const slots = Math.max((expanded ? Number.MAX_SAFE_INTEGER : 50) - items.filter(mustShow).length, 0);
    let additional = 0, skipped = 0;
    const rendered = new Set<string>();
    const append = (tag: Tag, removable: boolean, action?: (event: Event) => void) => {
        if (rendered.has(String(tag.id))) return;
        const node = document.querySelector('#tag_template .tag')?.cloneNode(true) as HTMLElement | undefined;
        if (!node) return;
        rendered.add(String(tag.id));
        node.id = tag.id;
        if (tag.color != null) node.style.backgroundColor = tag.color;
        if (tag.color2 != null) node.style.color = tag.color2;
        const name = node.querySelector('.tag_name');
        const remove = node.querySelector<HTMLElement>('.tag_remove');
        if (name) name.textContent = tag.name;
        if (tag.class) node.classList.add(...String(tag.class).split(/\s+/).filter(Boolean));
        if (tag.title) node.setAttribute('title', String(tag.title));
        if (tag.icon && name) {
            name.textContent = '';
            name.setAttribute('title', `${translate(tag.name)} ${tag.title || ''}`.trim());
            name.classList.add(...String(tag.icon).split(/\s+/).filter(Boolean));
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
