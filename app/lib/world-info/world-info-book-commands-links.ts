import { world_info } from './world-info-state.ts';
import { getCharacterPatchVersion } from '../characters/version.ts';

export async function updateWorldInfoLinks({ oldName, newName, characters, getRequestHeaders, getCurrentShellCharacterId, showLocalDialog, t, saveSettingsDebounced, getOneCharacter, select_selected_character, setWorldInfoButtonClass, toastr }: Record<string, any>) {
    const existingCharLores = (world_info as Record<string, any>).charLore?.filter((e: any) => e.extraBooks.includes(oldName));
    if (existingCharLores && existingCharLores.length > 0) {
        existingCharLores.forEach((charLore: any) => {
            const tempCharLore = charLore.extraBooks.filter((e: any) => e !== oldName);
            tempCharLore.push(newName);
            charLore.extraBooks = tempCharLore;
        });
        saveSettingsDebounced();
    }

    // find all characters using the old lorebook name as their primary world
    const linkedChIDs: any[] = [];
    characters.forEach((character: any, chid: any) => {
        if (character.data?.extensions?.world === oldName) {
            linkedChIDs.push(chid);
        }
    });

    if (!linkedChIDs.length) {
        return;
    }

    const updatePastLinksConfirm = (await showLocalDialog({ scope: 'world-info', title: t`World/Lorebook renamed!`, message: t`Auxiliary Lorebook links have been updated. Would you like to update primary lorebook links for ${linkedChIDs.length} character(s) as well?`, actions: [{ id: 'update', label: t`Update`, variant: 'primary' }, { id: 'cancel', label: t`Cancel` }] }))?.action === 'update';

    if (updatePastLinksConfirm) {
        let activeCharacterUpdated = false;

        for (const chid of linkedChIDs) {
            const character = characters[chid];

            try {
                // /merge-attributes API call to update the file on the backend silently
                const response = await fetch('/api/characters/merge-attributes', {
                    method: 'POST',
                    headers: getRequestHeaders(),
                    body: JSON.stringify({
                        avatar: character.avatar,
                        expected_card_json: await getCharacterPatchVersion(character),
                        data: {
                            extensions: {
                                world: newName,
                            },
                        },
                    }),
                });

                if (!response.ok) {
                    throw new Error(`Merge API returned ${response.status}`);
                }

                // used to update the data in the browser's memory
                await getOneCharacter(character.avatar);

                // Flag if the currently open character was affected
                if (String(chid) === String(getCurrentShellCharacterId())) {
                    activeCharacterUpdated = true;
                }

                toastr.success(`Successfully updated link for ${character.name}.`);
            } catch (e) {
                toastr.error(`Failed to update link for ${character.name}.`);
                console.error(`Backend update for character ${character.name} failed:`, e);
            }
        }

        // update the UI fields
        // only required if the currently selected character was changed
        if (activeCharacterUpdated) {
            select_selected_character(getCurrentShellCharacterId(), { switchMenu: false });
            setWorldInfoButtonClass(getCurrentShellCharacterId(), true);
        }
    }
}
