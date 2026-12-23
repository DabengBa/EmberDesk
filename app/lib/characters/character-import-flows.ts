import { createCharacterImportRequestOperations } from './character-import-request.ts';

export function createCharacterImportFlowOperations(ports: Record<string, any>, operations: Record<string, any>) {
    const { toastr, t, fetch, getDocument, createFile, getConsole } = ports;
    const { importCharacter, handleUnifiedImport, selectImportedChar } = operations;
    const requestOperations = createCharacterImportRequestOperations(ports, operations);

    async function processDroppedFiles(files: Iterable<File>, data: Map<File, string> = new Map()) {
        const avatarFileNames: string[] = [];
        for (const file of files) {
            if (requestOperations.isImportableCharacterFile(file)) {
                const preservedName = data instanceof Map ? data.get(file) : undefined;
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
                getConsole().error('Could not finish character import follow-up:', error);
                toastr.warning(t`Character saved, but import follow-up could not finish.`);
            }
        }
        return avatarFileNames;
    }

    function openCharacterFilePicker() {
        getDocument().getElementById('character_import_file')?.click();
    }

    async function importSelectedCharacterFiles(files: Iterable<File>) {
        getDocument().getElementById('rm_info_avatar')?.replaceChildren();
        const avatars: string[] = [];
        for (const file of files) {
            const avatar = await importCharacter(file);
            if (avatar !== undefined) avatars.push(avatar);
        }
        if (avatars.length) {
            await handleUnifiedImport(avatars);
            selectImportedChar(avatars.at(-1));
        }
    }

    async function importFromURL(items: Iterable<DataTransferItem>, files: File[]) {
        for (const item of items) {
            if (item.type === 'text/uri-list') {
                const uriList = await new Promise<string>((resolve) => {
                    item.getAsString((list) => { resolve(list); });
                });
                const uris = uriList.split('\n').filter(uri => uri.trim() !== '');
                try {
                    for (const uri of uris) {
                        const request = await fetch(uri);
                        const data = await request.blob();
                        const fileName = request.headers.get('Content-Disposition')?.split('filename=')[1]?.replace(/"/g, '') || uri.split('/').pop() || 'file.png';
                        files.push(createFile([data], fileName, { type: data.type }));
                    }
                } catch (error) {
                    getConsole().error('Failed to import from URL', error);
                }
            }
        }
    }

    async function importExternalCharacterFile(file: File, extraData: Map<File, string> = new Map(), processFiles = processDroppedFiles) {
        const ownerData = new Map<File, string>();
        if (extraData && typeof extraData.forEach === 'function') {
            extraData.forEach((value, key) => ownerData.set(key, value));
        }
        const avatarFileNames = await processFiles([file], ownerData);
        return avatarFileNames.length ? 'character' : 'failed';
    }

    return {
        processDroppedFiles,
        openCharacterFilePicker,
        importSelectedCharacterFiles,
        importFromURL,
        importExternalCharacterFile,
    };
}
