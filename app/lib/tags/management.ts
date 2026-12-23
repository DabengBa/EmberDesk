import toastr from '../notifications.ts';
import DOMPurify from 'dompurify';
import { download, parseJsonFile, getFreeName } from '../utils/index.ts';
import { renderTemplateFragment } from '../templates.ts';
import { t, translate } from '../i18n/runtime.ts';

import { requireCharacterTagsShellContext } from './shell-context.ts';
import {
    tags,
    tag_map,
    tag_import_setting,
    tag_sort_mode,
    TAG_FOLDER_TYPES,
    characterTagsService,
    createTagRuntime,
    getTagViews,
    sortTags,
} from './core.ts';
import { importTags } from './import.ts';

function getShellPowerUser() {
    return requireCharacterTagsShellContext().state.power_user;
}
function getShellPopup() {
    return requireCharacterTagsShellContext();
}

function onTagsBackupClick(): void {
    const timestamp = new Date().toISOString().split('T')[0].replace(/-/g, '');
    const filename = `tags_${timestamp}.json`;
    const data = {
        tags: tags,
        tag_map: tag_map,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    download(blob, filename, 'application/json');
}

async function deleteTag(id: string): Promise<void> {
    const tag = tags.find(item => item.id === id);
    if (!tag) return;
    const otherTags = sortTags(tags.filter(item => item.id !== id).map(item => ({ id: item.id, name: item.name })));
    const popupContent = document.createElement('div');
    popupContent.append(await renderTemplateFragment('deleteTag', { otherTags }));
    const mergeSelect = popupContent.querySelector<HTMLSelectElement>('#merge_tag_select');
    const preview = document.querySelector('#tag_template .tag')?.cloneNode(true);
    if (preview instanceof HTMLElement) {
        preview.id = tag.id;
        if (tag.color != null) preview.style.backgroundColor = tag.color;
        if (tag.color2 != null) preview.style.color = tag.color2;
        const name = preview.querySelector('.tag_name');
        if (name) name.textContent = tag.name;
        if (tag.class) preview.classList.add(...String(tag.class).split(/\s+/).filter(Boolean));
        if (tag.title) preview.setAttribute('title', String(tag.title));
        if (tag.icon && name) {
            name.textContent = '';
            name.setAttribute('title', `${translate(tag.name)} ${tag.title || ''}`.trim());
            name.classList.add(...String(tag.icon).split(/\s+/).filter(Boolean));
            preview.classList.add('actionable');
        }
        const remove = preview.querySelector('.tag_remove');
        if (remove instanceof HTMLElement) remove.style.display = 'none';
        popupContent.querySelector('#tag_to_delete')?.append(preview);
    }
    let mergeId: string | null = null;
    const result = await callDeletePopup(popupContent, mergeSelect, value => { mergeId = value; });
    if (result !== getShellPopup().POPUP_RESULT.AFFIRMATIVE || !tags.includes(tag)) return;
    characterTagsService.deleteTag(id, mergeId ? String(mergeId) : null);
}

async function callDeletePopup(
    popupContent: HTMLElement,
    mergeSelect: HTMLSelectElement | null,
    captureMergeId: (value: string | null) => void,
): Promise<any> {
    return getShellPopup().callGenericPopup(popupContent, getShellPopup().POPUP_TYPE.CONFIRM, '', {
        onClosing: (popup: any) => {
            if (popup.result === getShellPopup().POPUP_RESULT.AFFIRMATIVE) captureMergeId(mergeSelect?.value || null);
            return true;
        },
    });
}

async function restoreTags(file: File): Promise<void> {
    const data = await parseJsonFile(file) as { tags?: unknown; tag_map?: unknown } | null;
    if (!data || !Array.isArray(data.tags) || !data.tag_map || typeof data.tag_map !== 'object') {
        toastr.warning('Invalid file format', 'Tag Restore'); return;
    }
    let overwrite = false;
    if (tags.length) {
        const result = await getShellPopup().Popup.show.confirm('Tag Restore', 'You have existing tags. If the backup contains any of those tags, do you want the backup to overwrite their settings (Name, color, folder state, etc)?', { okButton: 'Overwrite', cancelButton: 'Keep Existing' });
        overwrite = result === getShellPopup().POPUP_RESULT.AFFIRMATIVE;
    }
    const result = characterTagsService.restore(data, overwrite);
    if (!result.valid) { toastr.warning('Invalid file format', 'Tag Restore'); return; }
    if (result.warnings.length) {
        const warnings = result.warnings;
        toastr.warning('Tags restored with warnings. Check console or click on this message for details.', 'Tag Restore', { timeOut: (toastr.options.timeOut ?? 5000) * 2, onclick: () => getShellPopup().Popup.show.text('Tag Restore Warnings', `<samp class="justifyLeft">${DOMPurify.sanitize(warnings.join('\n'))}<samp>`, { allowVerticalScrolling: true }) });
        console.warn(`TAG RESTORE REPORT\n====================\n${warnings.join('\n')}`);
    } else toastr.success('Tags restored successfully.', 'Tag Restore');
}

async function pruneTags(): Promise<void> {
    const assigned = new Set(Object.values(tag_map).flat());
    const unused = tags.filter(tag => !assigned.has(tag.id));
    const avatars = new Set(requireCharacterTagsShellContext().state.characters.map(character => String(character.avatar)));
    const missing = Object.keys(tag_map).filter(key => !avatars.has(key));
    if (!unused.length && !missing.length) { toastr.info(t`No unused tags or references found.`); return; }
    const confirm = await getShellPopup().Popup.show.confirm(t`Prune ${unused.length} tags and ${missing.length} references`, t`Are you sure you want to remove all unused tags and references to missing or deleted characters?`, { defaultResult: getShellPopup().POPUP_RESULT.NEGATIVE });
    if (!confirm) return;
    characterTagsService.prune();
    toastr.success(t`Unused tags pruned successfully.`);
}

function createManagementCommands() {
    return {
        createTag(name?: string) {
            const value = name?.trim() || getFreeName('New Tag', tags.map(tag => tag.name));
            return characterTagsService.create(value).id;
        },
        renameTag(id: string, name: string) {
            return characterTagsService.rename(id, name);
        },
        deleteTag,
        setTagColor(id: string, field: string, value: string) {
            if (field === 'color' || field === 'color2') characterTagsService.setProperty(id, field, value);
        },
        cycleTagFolder(id: string) {
            const tag = tags.find(item => item.id === id);
            if (tag) {
                const types = Object.keys(TAG_FOLDER_TYPES);
                characterTagsService.setProperty(id, 'folder_type', types[(types.indexOf(tag.folder_type ?? '') + 1) % types.length]);
            }
        },
        toggleTagHidden(id: string) {
            const tag = tags.find(item => item.id === id);
            if (tag) characterTagsService.setProperty(id, 'is_hidden_on_character_card', !tag.is_hidden_on_character_card);
        },
        setSortMode(mode: string) {
            if (!(Object.values(tag_sort_mode) as string[]).includes(mode) || mode === getShellPowerUser().tag_sort_mode) return;
            getShellPowerUser().tag_sort_mode = mode;
            characterTagsService.notify(false);
        },
        reorderTags(ids: string[]) {
            getShellPowerUser().tag_sort_mode = tag_sort_mode.MANUAL;
            characterTagsService.reorder(ids);
        },
        backupTags: onTagsBackupClick,
        restoreTags,
        pruneTags,
    };
}

export function createTagManagementRuntime() {
    return createTagRuntime(() => ({ tags: getTagViews(), sortMode: getShellPowerUser().tag_sort_mode }), createManagementCommands());
}

export function createBulkTagEditorRuntime(avatarKeys: string[]) {
    const keys = [...new Set(avatarKeys)];
    const commands = {
        addTag: (id: string) => characterTagsService.assign(keys, [id]),
        createAndAddTag: (name: string) => {
            if (!name.trim()) return;
            const tag = characterTagsService.create(name.trim());
            characterTagsService.assign(keys, [tag.id]);
        },
        removeTag: (id: string) => characterTagsService.remove(keys, [id]),
        async resetTags() {
            if (await getShellPopup().Popup.show.confirm(t`Remove all tags from ${keys.length} character(s)?`, t`Every tag will be removed from each selected character. This cannot be undone.`, { defaultResult: getShellPopup().POPUP_RESULT.NEGATIVE })) {
                characterTagsService.reset(keys);
            }
        },
        async removeMutualTags() {
            const ids = characterTagsService.mutual(keys).map(tag => tag.id);
            if (!ids.length) { toastr.info(t`No mutual tags to remove.`); return; }
            if (await getShellPopup().Popup.show.confirm(t`Remove ${ids.length} mutual tag(s) from ${keys.length} character(s)?`, t`Only the tags shared by every selected character will be removed.`, { defaultResult: getShellPopup().POPUP_RESULT.NEGATIVE })) {
                characterTagsService.remove(keys, ids);
            }
        },
        async importExistingTags() {
            for (const key of keys) {
                const character = requireCharacterTagsShellContext().state.characters.find(item => item.avatar === key);
                if (character) await importTags(character, { importSetting: tag_import_setting.ONLY_EXISTING });
            }
        },
        async importAllTags() {
            for (const key of keys) {
                const character = requireCharacterTagsShellContext().state.characters.find(item => item.avatar === key);
                if (character) await importTags(character, { importSetting: tag_import_setting.ALL });
            }
        },
    };
    return createTagRuntime(() => {
        const shared = new Set(characterTagsService.mutual(keys).map(tag => tag.id));
        const all = getTagViews();
        return { availableTags: all.filter(tag => !shared.has(tag.id)), selectedTags: all.filter(tag => shared.has(tag.id)), characterCount: keys.length };
    }, commands);
}
