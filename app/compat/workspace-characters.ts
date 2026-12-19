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
} from '../stores/characters-store';
import { normalizeCharacterId } from '../lib/characters/character-selection';
import { getCurrentChatId as selectChatId } from '../lib/chat/chat-operations.js';
import { createCharacterExportPopupAdapter } from '../lib/characters/export-popup-adapter.js';
import { createExportPopupController } from '../lib/history-panel-service';
import { getWorkspaceShellChromeState } from '../lib/workspace-shell-chrome';
import * as Popper from '@popperjs/core';

export { exportCharacter } from '../lib/history-panel-service';
export { updateCharacterSearchSort } from '../lib/workspace-drawer-service';
export { createCharacterImportExportOperations } from '../lib/characters/import-export.js';
export { createCharacterCardOperations } from '../lib/characters/card-operations.js';
export { createCharacterCompatibilityBindings } from '../lib/characters/authoring-ops.js';
export { createCharacterExportPopupAdapter } from '../lib/characters/export-popup-adapter.js';
export { createAuthoringCharacterOperations, createCharacterSaveScheduler, createCharacterDeleteReconciliation } from '../lib/characters/authoring-ops.js';
export { createCharacterQueries } from '../lib/characters/character-queries.js';
export { createCharacterReplaceCoordination } from '../lib/characters/character-replace-coordination.js';
export { createWorldInfoOwner } from '../lib/characters/world-info-owner.js';
export { default_user_avatar, getThumbnailUrl, getCharacterSource } from '../lib/characters/character-display.js';
export {
    createCharacterListEntities,
    createCharacterListPublication,
} from '../lib/characters/character-list-publication.js';
export { characterToEntity, tagToEntity } from '../lib/characters/character-display.js';
export {
    installSharedHotswapPorts,
    resetSharedHotswapPorts,
    setRossHotswapPorts,
} from '../lib/characters/hotswap-ports';
export { getHotswapEntitiesList, buildHotswapAvatarList, setHotswapActiveCharacter } from '../lib/characters/hotswap-operations.js';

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
        Popper,
        createExportPopupController,
        getCharacters: () => characters,
        getThisChid: () => this_chid,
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
} from '../lib/tags/index.js';
export {
    entitiesFilter,
    FILTER_TYPES,
    FILTER_STATES,
    FilterHelper,
    fuzzySearchCategories,
} from '../lib/characters/filters.js';
export { requireCharacterTagsShellContext } from '../lib/tags/shell-context.js';
export { characterGroupOverlay } from '../lib/characters/bulk-edit/BulkEditOverlay.js';
export { showUnifiedImportConfirm } from '../lib/characters/import-confirm/dialog.js';
export {
    convertCharacterBook,
    getWorldInfoPrompt,
    loadWorldInfo,
    reloadEditor,
    saveWorldInfo,
    updateWorldInfoList,
    world_names,
    importWorldInfo,
} from '../lib/world-info/world-info.js';
