export function createCharacterImportTagOperations(ports: Record<string, any>) {
    const {
        getCharacters,
        getCharactersList,
        importTags,
        tag_import_setting,
        getThisChid,
        select_rm_info,
        scanImportedCharacter,
        showUnifiedImportConfirm,
        applyImportChoices,
        buildSkipAllChoices,
        getConsole,
    } = ports;

    async function importCharactersTags(avatarFileNames: string[], { importSetting = null }: { importSetting?: unknown } = {}) {
        await getCharacters();
        const effectiveSetting = importSetting ?? tag_import_setting.ASK;
        if (effectiveSetting === tag_import_setting.NONE) return;
        const characters = getCharactersList() as Array<{ avatar?: string }>;
        for (let i = 0; i < avatarFileNames.length; i++) {
            const importedCharacter = characters.find(character => character.avatar === avatarFileNames[i]);
            await importTags(importedCharacter, { importSetting: effectiveSetting });
        }
    }

    async function handleUnifiedImport(avatarFileNames: string[]) {
        await getCharacters();
        const characters = getCharactersList() as Array<{ avatar?: string; data?: { character_book?: unknown } }>;

        const scanResults = avatarFileNames.map(av => {
            const ch = characters.find(c => c.avatar === av);
            if (!ch) {
                getConsole().warn(`[unified-import] Character not found after refresh: ${av}`);
                return null;
            }
            return { ...scanImportedCharacter(ch), character: ch, book: ch.data?.character_book };
        }).filter(Boolean) as Array<{ hasAnyContent?: boolean; character: unknown; book?: unknown; avatar?: string }>;

        let tagImportSetting: unknown = null;
        if (scanResults.some(r => r.hasAnyContent)) {
            const importChoices = await showUnifiedImportConfirm(scanResults);
            const effectiveChoices = importChoices ?? buildSkipAllChoices();
            for (const result of scanResults) {
                try {
                    await applyImportChoices(result.character, effectiveChoices, result.book);
                } catch (e) {
                    getConsole().error(`[unified-import] Failed to apply choices for ${result.avatar}`, e);
                }
            }
            tagImportSetting = effectiveChoices.tagImportSetting;
        }
        await importCharactersTags(avatarFileNames, { importSetting: tagImportSetting });
    }

    function selectImportedChar(charId: unknown) {
        let oldSelectedChar: string | null = null;
        if (getThisChid() !== undefined) {
            oldSelectedChar = getCharactersList()[getThisChid()].avatar;
        }
        select_rm_info('char_import_no_toast', charId, oldSelectedChar);
    }

    return { importCharactersTags, handleUnifiedImport, selectImportedChar };
}
