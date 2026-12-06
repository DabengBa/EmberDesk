import { createStore, type StoreApi } from 'zustand/vanilla';

/**
 * Loose structural view of a character card. The canonical shape is defined by
 * the server payload; classic modules mutate card objects in place, so the
 * store deliberately keeps referencing those mutable objects.
 */
export type CharacterRecord = Record<string, any>;

export interface CharactersState {
    /** The workspace character list. The array instance is kept stable. */
    characters: CharacterRecord[];
    /** Stringified index of the currently chosen character, or undefined. */
    characterId: string | undefined;
    /** Display name of the current chat partner ('Assistant' when neutral). */
    characterName: string;
    setCharacterId(value: string | undefined): void;
    setCharacterName(value: string): void;
    reset(): void;
}

const INITIAL_CHARACTER_ID: string | undefined = undefined;
const INITIAL_CHARACTER_NAME = 'EmberDesk System';

export function createCharactersStore(): StoreApi<CharactersState> {
    return createStore<CharactersState>(set => ({
        characters: [],
        characterId: INITIAL_CHARACTER_ID,
        characterName: INITIAL_CHARACTER_NAME,
        setCharacterId: value => set({ characterId: value }),
        setCharacterName: value => set({ characterName: value }),
        reset: () => set({
            characters: [],
            characterId: INITIAL_CHARACTER_ID,
            characterName: INITIAL_CHARACTER_NAME,
        }),
    }));
}

let sharedCharactersStore: StoreApi<CharactersState> | undefined;

export function getCharactersStore(): StoreApi<CharactersState> {
    return sharedCharactersStore ??= createCharactersStore();
}

export function resetCharactersStore(): void {
    sharedCharactersStore?.getState().reset();
}

export type CharactersOwner = ReturnType<typeof createCharactersOwner>;

let sharedCharactersOwner: CharactersOwner | undefined;

export interface AuthoringViewState {
    menuType: string;
    createSave: Record<string, any>;
    /** Opaque session token for outstanding authoring dialogs. */
    authoringIdentity: object;
    setMenuType(value: string): void;
    invalidateAuthoringDraft(): void;
}

export function createAuthoringViewStateStore(
    createSave: Record<string, any> = createInitialCreateSave(),
): StoreApi<AuthoringViewState> {
    return createStore<AuthoringViewState>(set => ({
        menuType: '',
        createSave,
        authoringIdentity: {},
        setMenuType: value => set(state => state.menuType === value ? state : {
            menuType: value,
            authoringIdentity: {},
        }),
        invalidateAuthoringDraft: () => set({ authoringIdentity: {} }),
    }));
}

export function createInitialCreateSave(): Record<string, any> {
    return {
        name: '',
        description: '',
        creator_notes: '',
        post_history_instructions: '',
        character_version: '',
        system_prompt: '',
        tags: '',
        creator: '',
        first_message: '',
        avatar: null,
        scenario: '',
        mes_example: '',
        world: '',
        alternate_greetings: [],
        depth_prompt_prompt: '',
        depth_prompt_depth: 4,
        depth_prompt_role: 'system',
        extensions: {},
        extra_books: [],
    };
}

let sharedAuthoringViewStateStore: StoreApi<AuthoringViewState> | undefined;

export function getAuthoringViewStateStore(): StoreApi<AuthoringViewState> {
    return sharedAuthoringViewStateStore ??= createAuthoringViewStateStore();
}

export function resetAuthoringViewStateStore(): void {
    sharedAuthoringViewStateStore = createAuthoringViewStateStore();
}

export type AuthoringOwner = ReturnType<typeof createAuthoringOwner>;

let sharedAuthoringOwner: AuthoringOwner | undefined;

/**
 * Single app-side owner for classic authoring view state. The create draft is
 * one stable mutable object because legacy modules write fields directly;
 * only identity changes are represented as store state transitions.
 */
export function createAuthoringOwner(
    store = getAuthoringViewStateStore(),
    characters: CharactersOwner = getCharactersOwner(),
) {
    const read = <K extends keyof AuthoringViewState>(key: K) => store.getState()[key] as AuthoringViewState[K];
    return {
        store,
        subscribe: store.subscribe,
        getState: () => store.getState(),
        getMenuType: () => read('menuType'),
        setMenuType: (value: string) => store.getState().setMenuType(value),
        getCreateSave: () => read('createSave'),
        getAuthoringIdentity: () => read('authoringIdentity'),
        invalidateAuthoringDraft: () => store.getState().invalidateAuthoringDraft(),
        reset: () => {
            sharedAuthoringOwner = undefined;
        },
        getCharactersOwner: () => characters,
    };
}

export function getAuthoringOwner(): AuthoringOwner {
    return sharedAuthoringOwner ??= createAuthoringOwner();
}

export function resetAuthoringOwner(): void {
    resetAuthoringViewStateStore();
    sharedAuthoringOwner = undefined;
}

/**
 * Single app-side owner for the classic character list / selection / display
 * name state. The list is stored as ONE stable array instance so legacy
 * modules that splice it in place keep working without a parallel projection.
 */
export function createCharactersOwner(store = createCharactersStore()) {
    const read = <K extends keyof CharactersState>(key: K) => store.getState()[key] as CharactersState[K];

    function commitCharacters(next: CharacterRecord[]): void {
        // Reference is unchanged; re-set so vanilla subscribers always run.
        store.setState({ characters: next });
    }

    return {
        store,
        subscribe: store.subscribe,
        getState: () => store.getState(),
        getCharacters: () => read('characters'),
        getCharacterId: () => read('characterId'),
        getCharacterName: () => read('characterName'),
        setCharacterId: (value: string | undefined) => store.getState().setCharacterId(value),
        setCharacterName: (value: string) => store.getState().setCharacterName(value),
        /**
         * Replaces list membership in place, preserving the array identity
         * that legacy modules captured via getCharacters().
         */
        replaceCharacters(next: CharacterRecord[]): void {
            const characters = read('characters');
            characters.splice(0, characters.length, ...next);
            commitCharacters(characters);
        },
        /** Replaces one card in place (single-character refresh). */
        replaceCharacterAt(index: number, character: CharacterRecord): void {
            const characters = read('characters');
            if (index < 0 || index >= characters.length) return;
            characters[index] = character;
            commitCharacters(characters);
        },
        /** Removes one card in place (delete flow fallback). */
        removeCharacterAt(index: number): void {
            const characters = read('characters');
            if (index < 0 || index >= characters.length) return;
            characters.splice(index, 1);
            commitCharacters(characters);
        },
        /** Removes cards by avatar in place (delete reconciliation). */
        removeCharactersByAvatar(avatars: Iterable<unknown>): CharacterRecord[] {
            const characters = read('characters');
            const avatarSet = new Set(avatars);
            const removed: CharacterRecord[] = [];
            for (let index = characters.length - 1; index >= 0; index--) {
                if (!avatarSet.has(characters[index]?.avatar)) continue;
                removed.unshift(...characters.splice(index, 1));
            }
            commitCharacters(characters);
            return removed;
        },
        /** Clears list membership in place (workspace reset). */
        clearCharacters(): void {
            read('characters').length = 0;
            commitCharacters(read('characters'));
        },
        /** Clears in place so the stable array instance survives a reset. */
        reset: () => {
            const characters = read('characters');
            characters.length = 0;
            store.setState({ characters, characterId: INITIAL_CHARACTER_ID, characterName: INITIAL_CHARACTER_NAME });
        },
    };
}

export function getCharactersOwner(): CharactersOwner {
    return sharedCharactersOwner ??= createCharactersOwner(getCharactersStore());
}

export function resetCharactersOwner(): void {
    sharedCharactersOwner?.reset();
}
