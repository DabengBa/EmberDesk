export async function charUpdatePrimaryWorld({ name, characters, getCurrentShellCharacterId, getCharacterWorldDraftIdentity, getCurrentShellMenuType, create_save, createOrEditCharacter, setWorldInfoButtonClass, t, toastr }: Record<string, any>) {
    const characterId = getCurrentShellCharacterId?.();
    const avatar = characters?.[characterId]?.avatar;
    const draftIdentity = getCharacterWorldDraftIdentity?.();
    const characterWorld = typeof document === 'undefined' ? null : document.getElementById('character_world');
    const previousValue = (characterWorld as HTMLInputElement | null)?.value.replace(/\r/g, '');
    if (characterWorld) (characterWorld as HTMLInputElement).value = name ?? '';

    console.debug('Character world selected:', name);

    if (getCurrentShellMenuType() == 'create') {
        create_save.world = name;
        return;
    }

    if (previousValue && !name) {
        try {
            // Dirty hack to remove embedded lorebook from character JSON data.
            const characterJson = typeof document === 'undefined' ? null : document.getElementById('character_json_data');
            const data = JSON.parse(String((characterJson as HTMLInputElement | null)?.value.replace(/\r/g, '')));

            if (data?.data?.character_book) {
                data.data.character_book = undefined;
            }

            if (characterJson) (characterJson as HTMLInputElement).value = JSON.stringify(data);
            toastr.info(t`Embedded lorebook will be removed from this character.`);
        } catch {
            console.error('Failed to parse character JSON data.');
        }
    }

    await createOrEditCharacter();

    if (getCurrentShellCharacterId?.() !== characterId || characters?.[characterId]?.avatar !== avatar || getCurrentShellMenuType() === 'create' || getCharacterWorldDraftIdentity?.() !== draftIdentity) return;
    setWorldInfoButtonClass(undefined, !!name);
}

export function updateAuxBooks({ fileName, computeNext, world_info, getCurrentShellMenuType, create_save, normalizeArray, saveSettingsDebounced }: Record<string, any>) {
    if (getCurrentShellMenuType() === 'create') {
        const current = create_save.extra_books ?? [];
        create_save.extra_books = normalizeArray(computeNext(current));
        return; // no debounced save in create flow
    }

    if (!fileName) return;

    const charLore = world_info.charLore ?? [];
    const idx = charLore.findIndex((e: any) => e.name === fileName);
    const current = idx !== -1 ? (charLore[idx].extraBooks ?? []) : [];
    const next = normalizeArray(computeNext(current));

    if (next.length === 0) {
        if (idx !== -1) charLore.splice(idx, 1);
    } else if (idx === -1) {
        charLore.push({ name: fileName, extraBooks: next });
    } else {
        charLore[idx] = { ...charLore[idx], extraBooks: next };
    }

    Object.assign(world_info, { charLore });
    saveSettingsDebounced();
}
