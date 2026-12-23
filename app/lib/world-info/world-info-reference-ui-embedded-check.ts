/** Embedded book discovery prompt for the world-info reference shell. */
export function checkEmbeddedWorldBook({ chid, prompt, characters, accountStorage, importControl, callGenericPopup, POPUP_TYPE, world_names, importEmbeddedWorldInfo }: Record<string, any>) {
    if (importControl) importControl.style.display = 'none';

    if (chid === undefined) {
        return false;
    }

    const character = characters[chid];
    const book = character?.data?.character_book;
    if (!book) {
        return false;
    }

    if (importControl) {
        importControl.worldInfoChid = chid;
        importControl.style.display = '';
    }

    if (!prompt) {
        return true;
    }

    return promptEmbeddedWorldImport({
        chid, character, book, characters, accountStorage, callGenericPopup,
        POPUP_TYPE, world_names, importEmbeddedWorldInfo,
    });
}

function promptEmbeddedWorldImport({ chid, character, book, characters, accountStorage, callGenericPopup, POPUP_TYPE, world_names, importEmbeddedWorldInfo }: Record<string, any>) {
    // Only show the alert once per character
    const checkKey = `AlertWI_${characters[chid].avatar}`;
    const worldName = character.data?.extensions?.world;
    if (accountStorage.getItem(checkKey) || (worldName && world_names.includes(worldName))) {
        return true;
    }

    accountStorage.setItem(checkKey, 'true');
    const html = `<h3>This character has an embedded World/Lorebook.</h3>
                    <h3>Would you like to import it now?</h3>
                    <div class="m-b-1">If you want to import it later, select "Import Card Lore" in the "More..." dropdown menu on the character panel.</div>`;
    callGenericPopup(html, POPUP_TYPE.CONFIRM, '', { okButton: 'Yes' }).then((result: any) => {
        if (result) {
            void importEmbeddedWorldInfo(true, character, book);
        }
    });
    return true;
}
