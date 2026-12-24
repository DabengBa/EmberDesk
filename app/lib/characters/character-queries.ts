import { toSafeString } from '../utils/string.ts';
/** Fetch character records without coalescing independent reads across a local write. */
export interface CharacterQueriesOptions {
    getHeaders: () => HeadersInit;
    sanitizeName: (name: unknown) => string;
    fallbackChat: (name: string) => string;
    parseList: (response: Response) => Promise<unknown>;
    request?: typeof fetch;
}

export function createCharacterQueries({ getHeaders, sanitizeName, fallbackChat, parseList, request = (...args: Parameters<typeof fetch>) => fetch(...args) }: CharacterQueriesOptions) {
    function post(path: string, body: Record<string, unknown>) {
        return request(path, { method: 'POST', headers: getHeaders(), body: JSON.stringify(body) });
    }

    async function fetchAllCharactersDataOnly() {
        const records = await parseList(await post('/api/characters/all', {}));
        return !Array.isArray(records) ? [] : records.map(record => {
            const character = structuredClone(record) as Record<string, unknown>;
            character.name = sanitizeName(character.name);
            character.chat = toSafeString(character.chat || fallbackChat(String(character.name)));
            return character;
        });
    }

    async function readCharacter(avatar: string) {
        const response = await post('/api/characters/get', { avatar_url: avatar });
        if (!response.ok) return null;
        const record = await response.json();
        const character = structuredClone(record) as Record<string, unknown>;
        character.name = sanitizeName(character.name);
        character.chat = String(character.chat);
        return character;
    }

    return { fetchAllCharactersDataOnly, readCharacter };
}
