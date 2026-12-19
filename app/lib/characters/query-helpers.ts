export class CharacterLibraryFetchError extends Error {
    status: number;
    statusText: string;
    data: any;

    constructor(response: Response, data: any) {
        super(`Failed to fetch characters: ${response.status} ${response.statusText}`);
        this.name = 'CharacterLibraryFetchError';
        this.status = response.status;
        this.statusText = response.statusText;
        this.data = data;
    }
}

export async function parseCharacterLibraryFetchResponse(response: Response): Promise<any> {
    if (response.ok) {
        return response.json();
    }

    const data = await response.json().catch(() => null);
    throw new CharacterLibraryFetchError(response, data);
}

export function getCharacterLibraryFetchErrorData(error: unknown): any {
    return error instanceof CharacterLibraryFetchError ? error.data : null;
}

export function hasCharacterLibraryPayloadChanged(currentCharacters: unknown, nextCharacters: unknown): boolean {
    return JSON.stringify(currentCharacters) !== JSON.stringify(nextCharacters);
}

export function projectCharacterLibraryQueryAgainstDeletedAvatars<T extends { avatar?: string }>(
    queryCharacters: T[] | unknown,
    pendingDeletedAvatars: unknown[] = [],
): { characters: T[]; pendingDeletedAvatars: string[] } {
    const pendingAvatarSet = new Set(
        Array.isArray(pendingDeletedAvatars)
            ? pendingDeletedAvatars.filter((avatar): avatar is string => typeof avatar === 'string' && avatar.length > 0)
            : [],
    );
    const queryAvatarSet = new Set(
        Array.isArray(queryCharacters)
            ? queryCharacters
                .map(character => (character as { avatar?: unknown })?.avatar)
                .filter((avatar): avatar is string => typeof avatar === 'string' && avatar.length > 0)
            : [],
    );

    const characters = Array.isArray(queryCharacters)
        ? (queryCharacters as T[]).filter(character => !character?.avatar || !pendingAvatarSet.has(character.avatar))
        : [];

    const nextPendingDeletedAvatars = Array.from(pendingAvatarSet).filter(avatar => queryAvatarSet.has(avatar));

    return {
        characters,
        pendingDeletedAvatars: nextPendingDeletedAvatars,
    };
}
