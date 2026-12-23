export interface CharacterTagsShellContext {
    state: {
        characters: any[];
        this_chid?: string | number;
        menu_type?: string;
        entitiesFilter: any;
        power_user?: any;
        [key: string]: any;
    };
    findChar?: (query: { name?: string; [key: string]: any }) => any;
    saveSettingsDebounced: () => void;
    saveSettings?: () => Promise<any>;
    getCharacters?: () => Promise<any>;
    printCharactersDebounced: () => void;
    [key: string]: any;
}

let characterTagsShellContext: CharacterTagsShellContext | null = null;

export function registerCharacterTagsShellContext(context: CharacterTagsShellContext | null): void {
    characterTagsShellContext = context;
}

export function getCharacterTagsShellContext(): CharacterTagsShellContext | null {
    return characterTagsShellContext;
}

export function requireCharacterTagsShellContext(): CharacterTagsShellContext {
    if (!characterTagsShellContext) {
        throw new Error('Character tags shell context is not registered.');
    }

    return characterTagsShellContext;
}
