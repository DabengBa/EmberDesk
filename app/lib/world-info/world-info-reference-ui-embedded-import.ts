/** Embedded lorebook import flow shared by reference UI entry points. */
export async function importEmbeddedWorldInfoBook({ skipPopup, character, book, deps }: Record<string, any>) {
    const { characters, toastr, t, world_names, getSanitizedFilename, Popup, convertCharacterBook, setImportedWorldInfoPositions, saveWorldInfo, persistEmbeddedWorldLink, updateWorldInfoList, getWorldInfoShell, selectWorldInfoEditorName } = deps;
    const resolvedCharacter = character ?? characters[(document.querySelector('#import_character_info') as any)?.worldInfoChid];
    const resolvedBook = book ?? resolvedCharacter?.data?.character_book;

    if (!resolvedCharacter?.avatar) return false;
    if (!resolvedBook) {
        toastr.info(t`This character card does not contain embedded World/Lorebook data.`);
        return;
    }

    const requestedName = resolvedBook.name || `${resolvedCharacter.name}'s Lorebook`;
    const resolvedName = await sanitizeEmbeddedBookName(requestedName, { toastr, t, getSanitizedFilename });
    if (resolvedName.error) return false;
    const bookName = resolvedName.value;

    if (!skipPopup) {
        const confirmation = await Popup.show.confirm(t`Are you sure you want to import '${bookName}'?`, world_names.includes(bookName) ? t`It will overwrite the World/Lorebook with the same name.` : '');
        if (!confirmation) {
            return;
        }
    }

    if (!(await convertAndSaveEmbeddedBook(bookName, resolvedBook, { toastr, t, convertCharacterBook, setImportedWorldInfoPositions, saveWorldInfo }))) return false;
    const linked = await linkImportedWorld(bookName, resolvedCharacter, { toastr, t, persistEmbeddedWorldLink });
    await updateWorldInfoList();

    if (world_names.includes(bookName)) {
        //show&draw the WI panel before..
        await getWorldInfoShell().openWorldInfoPanel();
        //..auto-opening the new imported WI
        await selectWorldInfoEditorName(bookName);
    }

    return linked;
}

async function sanitizeEmbeddedBookName(requestedName: any, { toastr, t, getSanitizedFilename }: Record<string, any>) {
    try {
        const value = (await getSanitizedFilename(String(requestedName).trim())).trim();
        if (!value) throw new Error('The sanitized book name is empty');
        return { value };
    } catch (error) {
        console.error('Embedded world name is invalid', error);
        toastr.error(t`Could not import the world '${requestedName}'.`);
        return { error: true };
    }
}

async function convertAndSaveEmbeddedBook(bookName: any, book: any, { toastr, t, convertCharacterBook, setImportedWorldInfoPositions, saveWorldInfo }: Record<string, any>) {
    try {
        const convertedBook = convertCharacterBook(book);
        setImportedWorldInfoPositions(convertedBook.entries);
        await saveWorldInfo(bookName, convertedBook, true);
        return true;
    } catch (error) {
        console.error('Embedded world import failed', error);
        toastr.error(t`Could not import the world '${bookName}'.`);
        return false;
    }
}

async function linkImportedWorld(bookName: any, character: any, { toastr, t, persistEmbeddedWorldLink }: Record<string, any>) {
    try {
        await persistEmbeddedWorldLink(character, bookName);
        toastr.success(t`The world '${bookName}' has been imported and linked to the character successfully.`, t`World/Lorebook imported`);
        return true;
    } catch (error) {
        console.error('Embedded world link failed', error);
        toastr.warning(t`The world '${bookName}' was saved but could not be linked to the character.`);
        return false;
    }
}
