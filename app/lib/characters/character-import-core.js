import { createCharacterImportRequestOperations } from './character-import-request.js';

export function createCharacterImportOperation(ports, tagOperations) {
    const { toastr, t, getIsSendPress, getCharactersList, getConsole } = ports;
    const requestOperations = createCharacterImportRequestOperations(ports, tagOperations);

    async function importCharacter(file, { preserveFileName = '', importTags = false } = {}) {
        if (getIsSendPress()) {
            toastr.error(t`Cannot import characters while generating. Stop the request and try again.`, t`Import aborted`);
            throw new Error('Cannot import character while generating');
        }

        const format = requestOperations.getCharacterImportFormat(file.name);
        if (!format) {
            return;
        }

        const characters = getCharactersList();
        const exists = preserveFileName ? characters.find(character => character.avatar === preserveFileName) : undefined;
        const formData = requestOperations.buildCharacterImportFormData(file, format, preserveFileName);

        let avatarFileName;
        try {
            const data = await requestOperations.requestCharacterImport(formData);
            if (data.file_name !== undefined) {
                avatarFileName = `${data.file_name}.png`;
                await requestOperations.reportCharacterImportResult({
                    data,
                    avatarFileName,
                    exists,
                    preserveFileName,
                    importTags,
                });
            }
        } catch (error) {
            getConsole().error('Error importing character', error);
            if (avatarFileName) toastr.warning(t`Character saved, but import follow-up could not finish.`);
            else toastr.error(t`The file is likely invalid or corrupted.`, t`Could not import character`);
        }
        return avatarFileName;
    }

    return importCharacter;
}
