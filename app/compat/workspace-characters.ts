// Native entry for the classic browser shell. Owns the workspace character
// list / selection / display-name state; `public/script.js` composes it with
// the existing classic side-effect modules.
import {
    createCharactersOwner,
    getCharactersOwner,
    resetCharactersOwner,
    resetCharactersStore,
} from '../stores/characters-store';
import { normalizeCharacterId } from '../lib/characters/character-selection';

export { createCharacterImportExportOperations } from '../lib/characters/import-export.js';
export { createCharacterCardOperations } from '../lib/characters/card-operations.js';
export { createAuthoringCharacterOperations, createCharacterSaveScheduler, createCharacterDeleteReconciliation } from '../lib/characters/authoring-ops.js';
export { createCharacterQueries } from '../lib/characters/character-queries.js';

export {
    createCharactersOwner,
    getCharactersOwner,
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
