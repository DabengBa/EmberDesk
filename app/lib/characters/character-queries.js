/** Fetch character records without coalescing independent reads across a local write. */
export function createCharacterQueries({ getHeaders, sanitizeName, fallbackChat, parseList, request = (...args) => fetch(...args) }) {
    function post(path, body) {
        return request(path, { method: 'POST', headers: getHeaders(), body: JSON.stringify(body) });
    }

    async function fetchAllCharactersDataOnly() {
        const records = await parseList(await post('/api/characters/all', {}));
        return !Array.isArray(records) ? [] : records.map(record => {
            const character = structuredClone(record);
            character.name = sanitizeName(character.name);
            character.chat = String(character.chat || fallbackChat(character.name));
            return character;
        });
    }

    async function readCharacter(avatar) {
        const response = await post('/api/characters/get', { avatar_url: avatar });
        if (!response.ok) return null;
        const record = await response.json();
        const character = structuredClone(record);
        character.name = sanitizeName(character.name);
        character.chat = String(character.chat);
        return character;
    }

    return { fetchAllCharactersDataOnly, readCharacter };
}
