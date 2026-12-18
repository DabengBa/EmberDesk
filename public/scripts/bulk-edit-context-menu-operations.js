'use strict';
import toastr from '/react/login/workspace/notifications.js';

import { requireCharacterLifecycleShellContext } from './character-lifecycle-shell-context.js';
import { eventSource, event_types } from '/react/login/workspace/foundation.js';
import { getRequestHeaders } from '/react/login/workspace/foundation.js';
import { getCharacterPatchVersion } from './character-version.js';
import { acknowledgeLegacyCharacterWrite } from '/react/login/workspace/character-lifecycle.js';

export function duplicateCharacter(characterId) {
    const character = requireCharacterLifecycleShellContext().state.characters[characterId] ?? null;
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

export async function favoriteCharacter(characterId) {
    const context = requireCharacterLifecycleShellContext();
    const character = context.state.characters[characterId] ?? null;
    const newFavState = !character.data.extensions.fav;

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
        mergeResponse.json().then(json => toastr.error(`Character not saved. Error: ${json.message}. Field: ${json.error}`));
        return;
    }
    const { canonical_card_version } = await mergeResponse.json();
    acknowledgeLegacyCharacterWrite(data.avatar, data.expected_card_json, canonical_card_version, { favorite: newFavState });
    const current = context.state.characters.find(item => item?.avatar === data.avatar);
    if (current) {
        if (current === character) current.canonical_card_version = canonical_card_version;
        current.fav = newFavState;
        current.data.extensions.fav = newFavState;
        void context.syncReactCharacterLibraryToolbarState();
    }
}

export function deleteCharacters(characterKey, deleteChats = false) {
    return requireCharacterLifecycleShellContext().deleteCharacter(characterKey, { deleteChats: deleteChats });
}
