'use strict';
import toastr from '../../notifications.ts';

import { requireCharacterLifecycleShellContext } from '../lifecycle-shell-context.ts';
import { eventSource, event_types } from '../../events.ts';
import { getRequestHeaders } from '../../request-context.ts';
import { getCharacterPatchVersion } from '../version.ts';
import { acknowledgeLegacyCharacterWrite } from '../character-lifecycle-service.js';

export function duplicateCharacter(characterId: number): Promise<void> {
    const character = requireCharacterLifecycleShellContext().state.characters[characterId] ?? null;
    if (!character?.avatar) return Promise.resolve();
    const body = { avatar_url: character.avatar };

    return fetch('/api/characters/duplicate', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify(body),
    }).then(async result => {
        if (!result.ok) {
            throw new Error('Character not duplicated');
        }

        const data = await result.json();
        await eventSource.emit(event_types.CHARACTER_DUPLICATED, { oldAvatar: body.avatar_url, newAvatar: data.path });
    });
}

export async function favoriteCharacter(characterId: number): Promise<void> {
    const context = requireCharacterLifecycleShellContext();
    const character = context.state.characters[characterId] ?? null;
    if (!character?.avatar) return;
    const newFavState = !character.data?.extensions?.fav;

    const data = {
        name: character.name,
        avatar: character.avatar,
        expected_card_json: await getCharacterPatchVersion(character),
        data: {
            extensions: {
                fav: newFavState,
            },
        },
        fav: newFavState,
    };

    const mergeResponse = await fetch('/api/characters/merge-attributes', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify(data),
    });

    if (!mergeResponse.ok) {
        const json = await mergeResponse.json().catch(() => ({ message: mergeResponse.statusText, error: '' }));
        toastr.error(`Character not saved. Error: ${json.message}. Field: ${json.error}`);
        return;
    }
    const { canonical_card_version } = await mergeResponse.json();
    acknowledgeLegacyCharacterWrite(data.avatar, data.expected_card_json, canonical_card_version, { favorite: newFavState });
    const current = context.state.characters.find((item: any) => item?.avatar === data.avatar);
    if (current) {
        if (current === character) current.canonical_card_version = canonical_card_version;
        current.fav = newFavState;
        current.data ??= {};
        current.data.extensions ??= {};
        current.data.extensions.fav = newFavState;
        void context.syncReactCharacterLibraryToolbarState();
    }
}

export function deleteCharacters(characterKey: string | string[], deleteChats = false): Promise<any> {
    return requireCharacterLifecycleShellContext().deleteCharacter(characterKey, { deleteChats: deleteChats });
}
