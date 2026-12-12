// Character import / drop / URL / tag-orchestration domain, extracted from the
// classic composition root (`public/script.js`). Pure orchestration: every
// dependency on live shell state arrives through the `ports` object so this
// module stays free of `public/scripts` imports (single module instances).

/**
 * Creates the character import/export operations over injected ports.
 * @param {object} ports Live-shell ports. Getter ports read state lazily at
 * call time; function ports are the classic helpers this orchestration needs.
 * @returns {object} The import/export operations.
 */
export function createCharacterImportExportOperations(ports) {
    const {
        toastr,
        t,
        fetch,
        getRequestHeaders,
        scanImportedCharacter,
        showUnifiedImportConfirm,
        applyImportChoices,
        buildSkipAllChoices,
        importTags,
        tag_import_setting,
        getCharacters,
        getCharactersList,
        getThisChid,
        getName1,
        getIsSendPress,
        getThumbnailUrl,
        select_rm_info,
        resetCharacterSearch,
    } = ports;

    /**
     * Imports supported files dropped into the app window.
     * @param {File[]} files Array of files to process
     * @param {Map<File, string>} [data] Extra data to pass to the import function
     * @returns {Promise<string[]>} Saved avatar filenames
     */
    async function processDroppedFiles(files, data = new Map()) {
        const allowedMimeTypes = [
            'application/json',
            'image/png',
            'application/yaml',
            'application/x-yaml',
            'text/yaml',
            'text/x-yaml',
        ];

        const allowedExtensions = [
            'charx',
            'byaf',
        ];

        const avatarFileNames = [];
        for (const file of files) {
            const extension = file.name.split('.').pop().toLowerCase();
            if (allowedMimeTypes.some(x => file.type.startsWith(x)) || allowedExtensions.includes(extension)) {
                const preservedName = data instanceof Map && data.get(file);
                const avatarFileName = await importCharacter(file, { preserveFileName: preservedName });
                if (avatarFileName !== undefined) {
                    avatarFileNames.push(avatarFileName);
                }
            } else {
                toastr.warning(t`Unsupported file type: ` + file.name);
            }
        }

        if (avatarFileNames.length > 0) {
            try {
                await handleUnifiedImport(avatarFileNames);
                if (!(data instanceof Map && data.size)) selectImportedChar(avatarFileNames[avatarFileNames.length - 1]);
            } catch (error) {
                console.error('Could not finish character import follow-up:', error);
                toastr.warning(t`Character saved, but import follow-up could not finish.`);
            }
        }
        return avatarFileNames;
    }

    /**
     * Imports tags for the given characters
     * @param {string[]} avatarFileNames character avatar filenames whose tags are to import
     * @param {object} [options]
     * @param {string} [options.importSetting] Override tag import setting
     */
    async function importCharactersTags(avatarFileNames, { importSetting = null } = {}) {
        await getCharacters();
        const effectiveSetting = importSetting ?? tag_import_setting.ASK;
        if (effectiveSetting === tag_import_setting.NONE) return;
        const characters = getCharactersList();
        for (let i = 0; i < avatarFileNames.length; i++) {
            const importedCharacter = characters.find(character => character.avatar === avatarFileNames[i]);
            await importTags(importedCharacter, { importSetting: effectiveSetting });
        }
    }

    /**
     * Show unified import confirmation dialog and apply choices for imported characters.
     * @param {string[]} avatarFileNames character avatar filenames
     */
    async function handleUnifiedImport(avatarFileNames) {
        await getCharacters();
        const characters = getCharactersList();

        const scanResults = avatarFileNames.map(av => {
            const ch = characters.find(c => c.avatar === av);
            if (!ch) {
                console.warn(`[unified-import] Character not found after refresh: ${av}`);
                return null;
            }
            return { ...scanImportedCharacter(ch), character: ch, book: ch.data?.character_book };
        }).filter(Boolean);

        let tagImportSetting = null;
        if (scanResults.some(r => r.hasAnyContent)) {
            const importChoices = await showUnifiedImportConfirm(scanResults);
            const effectiveChoices = importChoices ?? buildSkipAllChoices();
            for (const result of scanResults) {
                try {
                    await applyImportChoices(result.character, effectiveChoices, result.book);
                } catch (e) {
                    console.error(`[unified-import] Failed to apply choices for ${result.avatar}`, e);
                }
            }
            tagImportSetting = effectiveChoices.tagImportSetting;
        }
        await importCharactersTags(avatarFileNames, { importSetting: tagImportSetting });
    }

    /**
     * Selects the given imported char
     * @param {string} charId char to select
     */
    function selectImportedChar(charId) {
        let oldSelectedChar = null;
        if (getThisChid() !== undefined) {
            oldSelectedChar = getCharactersList()[getThisChid()].avatar;
        }
        select_rm_info('char_import_no_toast', charId, oldSelectedChar);
    }

    /**
     * Imports a character from a file.
     * @param {File} file File to import
     * @param {object} [options] - Options
     * @param {string} [options.preserveFileName] Whether to preserve original file name
     * @param {Boolean} [options.importTags=false] Whether to import tags
     * @returns {Promise<string | undefined>}
     */
    async function importCharacter(file, { preserveFileName = '', importTags = false } = {}) {
        if (getIsSendPress()) {
            toastr.error(t`Cannot import characters while generating. Stop the request and try again.`, t`Import aborted`);
            throw new Error('Cannot import character while generating');
        }

        const ext = file.name.match(/\.(\w+)$/);
        if (!ext || !(['json', 'png', 'yaml', 'yml', 'charx', 'byaf'].includes(ext[1].toLowerCase()))) {
            return;
        }

        const characters = getCharactersList();
        const exists = preserveFileName ? characters.find(character => character.avatar === preserveFileName) : undefined;

        const format = ext[1].toLowerCase();
        const formatInput = document.getElementById('character_import_file_type');
        if (formatInput) formatInput.value = format;
        const formData = new FormData();
        formData.append('avatar', file);
        formData.append('file_type', format);
        formData.append('user_name', getName1());
        if (preserveFileName) formData.append('preserved_name', preserveFileName);

        let avatarFileName;
        try {
            const result = await fetch('/api/characters/import', {
                method: 'POST',
                body: formData,
                headers: getRequestHeaders({ omitContentType: true }),
                cache: 'no-cache',
            });

            if (!result.ok) {
                throw new Error(`Failed to import character: ${result.statusText}`);
            }

            const data = await result.json();

            if (data.error) {
                throw new Error(`Server returned an error: ${data.error}`);
            }

            if (data.file_name !== undefined) {
                avatarFileName = `${data.file_name}.png`;
                const replacementIgnored = data.report?.ignored?.includes('replacement-target-not-found');
                const replaced = !replacementIgnored && (exists || preserveFileName === avatarFileName);

                // Refresh existing thumbnail
                if (replaced && getThisChid() !== undefined) {
                    await fetch(getThumbnailUrl('avatar', avatarFileName), { cache: 'reload' });
                }

                resetCharacterSearch?.();
                const searchInput = document.getElementById(['character', 'search', 'bar'].join('_'));
                if (searchInput && searchInput.value !== '') {
                    searchInput.value = '';
                    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
                }

                if (replaced) {
                    toastr.success(t`Character Replaced: ${String(data.file_name).replace('.png', '')}`);
                } else {
                    toastr.success(t`Character Created: ${String(data.file_name).replace('.png', '')}`);
                }
                if (replacementIgnored) {
                    toastr.warning(t`The replacement target was not found. A new character was created.`, t`Character import`);
                }
                const auxiliaryMedia = data.report?.auxiliaryMedia;
                if (auxiliaryMedia?.unconfirmed) {
                    toastr.warning(t`The CharX auxiliary media import could not be confirmed.`, t`Character import`);
                } else if (auxiliaryMedia?.skipped || auxiliaryMedia?.failed) {
                    toastr.warning(t`CharX auxiliary media: ${auxiliaryMedia.imported} imported, ${auxiliaryMedia.skipped} skipped, ${auxiliaryMedia.failed} failed.`, t`Character import`);
                }
                if (data.report?.scenarios?.conflicts > 0) {
                    toastr.warning(t`BYAF: ${data.report.scenarios.conflicts} chat scenario(s) skipped due to a conflict. Existing chats were kept.`, t`Character import`);
                }
                const failedScenarios = data.report?.scenarios?.failed;
                if (Array.isArray(failedScenarios) && failedScenarios.length) {
                    const details = failedScenarios.map(({ name, reason }) => reason === 'conflict'
                        ? t`${name}: a chat with that name already exists`
                        : t`${name}: could not be saved`).join('; ');
                    toastr.warning(t`BYAF chat scenarios skipped: ${details}`, t`Character import`, { escapeHtml: true });
                }
                const failedBackgrounds = data.report?.backgrounds?.failed;
                if (Array.isArray(failedBackgrounds) && failedBackgrounds.length) {
                    const details = failedBackgrounds.map(({ name }) => t`${name}: could not be saved`).join('; ');
                    toastr.warning(t`BYAF backgrounds skipped: ${details}`, t`Character import`, { escapeHtml: true });
                }
                if (importTags) {
                    await importCharactersTags([avatarFileName]);
                    selectImportedChar(data.file_name);
                }
            }
        } catch (error) {
            console.error('Error importing character', error);
            if (avatarFileName) toastr.warning(t`Character saved, but import follow-up could not finish.`);
            else toastr.error(t`The file is likely invalid or corrupted.`, t`Could not import character`);
        }
        return avatarFileName;
    }

    function openCharacterFilePicker() {
        document.getElementById('character_import_file')?.click();
    }

    async function importSelectedCharacterFiles(files) {
        document.getElementById('rm_info_avatar')?.replaceChildren();
        const avatars = [];
        for (const file of files) {
            const avatar = await importCharacter(file);
            if (avatar !== undefined) avatars.push(avatar);
        }
        if (avatars.length) {
            await handleUnifiedImport(avatars);
            selectImportedChar(avatars.at(-1));
        }
    }

    async function importFromURL(items, files) {
        for (const item of items) {
            if (item.type === 'text/uri-list') {
                const uriList = await new Promise((resolve) => {
                    item.getAsString((uriList) => { resolve(uriList); });
                });
                const uris = uriList.split('\n').filter(uri => uri.trim() !== '');
                try {
                    for (const uri of uris) {
                        const request = await fetch(uri);
                        const data = await request.blob();
                        const fileName = request.headers.get('Content-Disposition')?.split('filename=')[1]?.replace(/"/g, '') || uri.split('/').pop() || 'file.png';
                        const file = new File([data], fileName, { type: data.type });
                        files.push(file);
                    }
                } catch (error) {
                    console.error('Failed to import from URL', error);
                }
            }
        }
    }

    /**
     * Imports a downloaded external character file and returns the status used
     * by the shared external-content facade.
     * @param {File} file Downloaded character file
     * @param {Map<File, string>} [extraData] Preserved-name data for the import
     * @returns {Promise<'character' | 'failed'>} External-import result
     */
    async function importExternalCharacterFile(file, extraData = new Map(), processFiles = processDroppedFiles) {
        const ownerData = new Map();
        if (extraData && typeof extraData.forEach === 'function') {
            extraData.forEach((value, key) => ownerData.set(key, value));
        }
        const avatarFileNames = await processFiles([file], ownerData);
        return avatarFileNames.length ? 'character' : 'failed';
    }

    return {
        processDroppedFiles,
        importCharactersTags,
        handleUnifiedImport,
        selectImportedChar,
        importCharacter,
        openCharacterFilePicker,
        importSelectedCharacterFiles,
        importFromURL,
        importExternalCharacterFile,
    };
}
