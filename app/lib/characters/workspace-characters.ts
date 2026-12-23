// Native entry for the classic browser shell. Owns the workspace character
// list / selection / display-name state; `public/script.js` composes it with
// the existing classic side-effect modules.
import {
    createAuthoringOwner,
    createCharactersOwner,
    getAuthoringOwner,
    getCharactersOwner,
    resetAuthoringOwner,
    resetAuthoringViewStateStore,
    resetCharactersOwner,
    resetCharactersStore,
} from '../../stores/characters-store';
import { normalizeCharacterId } from './character-selection';
import { getCurrentChatId as selectChatId } from '../chat/chat-operations.ts';
import { createCharacterExportPopupAdapter } from './export-popup-adapter.ts';
import { createExportPopupController } from '../history-panel-service';
import { getWorkspaceShellChromeState } from '../workspace-shell-chrome';
import { createPopper } from '../dom/floating-position';

export { exportCharacter } from '../history-panel-service';
export { updateCharacterSearchSort } from '../workspace-drawer-service';
export { createCharacterImportExportOperations } from './import-export.ts';
export { createCharacterCardOperations } from './card-operations.ts';
export { createCharacterCompatibilityBindings } from './authoring-ops.ts';
export { createCharacterExportPopupAdapter } from './export-popup-adapter.ts';
export { createAuthoringCharacterOperations, createCharacterSaveScheduler, createCharacterDeleteReconciliation } from './authoring-ops.ts';
export { createCharacterQueries } from './character-queries.ts';
export { createCharacterReplaceCoordination } from './character-replace-coordination.ts';
export { createWorldInfoOwner } from './world-info-owner.ts';
export { default_user_avatar, getThumbnailUrl, getCharacterSource } from './character-display.ts';
export {
    createCharacterListEntities,
    createCharacterListPublication,
} from './character-list-publication.ts';
export { characterToEntity, tagToEntity } from './character-display.ts';
export {
    installSharedHotswapPorts,
    resetSharedHotswapPorts,
    setRossHotswapPorts,
} from './hotswap-ports';
export { getHotswapEntitiesList, buildHotswapAvatarList, setHotswapActiveCharacter } from './hotswap-operations.ts';

export {
    createAuthoringOwner,
    createCharactersOwner,
    getAuthoringOwner,
    getCharactersOwner,
    resetAuthoringOwner,
    resetAuthoringViewStateStore,
    resetCharactersOwner,
    resetCharactersStore,
    normalizeCharacterId,
};

// Read-only live bindings for classic ES modules. Their values are projected
// from the store; all mutations go through the characters owner.
const owner = getCharactersOwner();
export let characters = owner.getCharacters();
export let this_chid = owner.getCharacterId();
export let name2 = owner.getCharacterName();
owner.subscribe(state => {
    characters = state.characters;
    this_chid = state.characterId;
    name2 = state.characterName;
});

export function getCurrentChatId(): string | undefined {
    return selectChatId(characters, this_chid);
}

export function getWorkspaceShellChromeStateSnapshot() {
    return getWorkspaceShellChromeState({
        getSelectedCharacterId: () => this_chid,
        getSelectedCharacter: () => this_chid === undefined ? null : characters[Number(this_chid)],
        getName2: () => name2,
    });
}

let exportPopup: ReturnType<typeof createCharacterExportPopupAdapter> | undefined;
export function getCharacterExportPopup() {
    return exportPopup ??= createCharacterExportPopupAdapter({
        document,
        HTMLElement,
        Popper: { createPopper },
        createExportPopupController,
        getCharacters: () => characters,
        getThisChid: () => this_chid !== undefined ? Number(this_chid) : undefined,
    });
}

const authoringOwner = getAuthoringOwner();
export let menu_type = authoringOwner.getMenuType();
export let create_save = authoringOwner.getCreateSave();
authoringOwner.subscribe(state => {
    menu_type = state.menuType;
    create_save = state.createSave;
});
export {
    tag_map,
    tags,
    importTags,
    tag_sort_mode,
    getTagsList,
    tag_import_setting,
    createBulkTagEditorRuntime,
    openCharacterTagManager,
} from '../tags/index.ts';
export {
    entitiesFilter,
    FILTER_TYPES,
    FILTER_STATES,
    FilterHelper,
    fuzzySearchCategories,
} from './filters.ts';
export { requireCharacterTagsShellContext } from '../tags/shell-context.ts';
export { characterGroupOverlay } from './bulk-edit/BulkEditOverlay.ts';
export { showUnifiedImportConfirm } from './import-confirm/dialog.ts';
export {
    convertCharacterBook,
    getWorldInfoPrompt,
    loadWorldInfo,
    reloadEditor,
    saveWorldInfo,
    updateWorldInfoList,
    world_names,
    importWorldInfo,
} from '../world-info/world-info.js';
