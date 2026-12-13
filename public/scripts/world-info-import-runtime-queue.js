/** File preparation and conflict prescan for a World Info batch import. */
export const WORLD_INFO_IMPORT_BATCH_FILE_LIMIT = 50;
export const WORLD_INFO_IMPORT_ACCEPTED_EXTENSIONS = ['.json', '.lorebook', '.png'];

export function createWorldInfoImportQueue({ getWorldNames, getSanitizedFilename, equalsIgnoreCaseAndAccents, createWorldInfoImportResult }) {
    function getWorldInfoImportBaseName(file) {
        const fileName = file?.name ?? '';
        const extensionIndex = fileName.lastIndexOf('.');
        return extensionIndex > 0 ? fileName.slice(0, extensionIndex) : fileName;
    }

    function findExistingWorldInfoName(name) {
        return getWorldNames()?.find(existingName => equalsIgnoreCaseAndAccents(existingName, name)) ?? null;
    }

    async function getWorldInfoImportTargetName(file) {
        return getSanitizedFilename(getWorldInfoImportBaseName(file));
    }

    function isWorldInfoImportFileSupported(file) {
        const fileName = file?.name?.toLowerCase?.() ?? '';
        return WORLD_INFO_IMPORT_ACCEPTED_EXTENSIONS.some(extension => fileName.endsWith(extension));
    }

    function prepareWorldInfoImportQueue(files) {
        const selectedFiles = Array.from(files ?? []).filter(Boolean);
        const supportedFiles = selectedFiles.filter(isWorldInfoImportFileSupported);
        const unsupportedFiles = selectedFiles.filter(file => !isWorldInfoImportFileSupported(file));
        const queue = supportedFiles.slice(0, WORLD_INFO_IMPORT_BATCH_FILE_LIMIT);
        const overflowFiles = supportedFiles.slice(WORLD_INFO_IMPORT_BATCH_FILE_LIMIT);
        const skippedResults = [
            ...unsupportedFiles.map(file => createWorldInfoImportResult('skipped', file, null, { reason: 'unsupported-extension' })),
            ...overflowFiles.map(file => createWorldInfoImportResult('skipped', file, null, { reason: 'batch-limit' })),
        ];
        return { selectedFiles, queue, unsupportedFiles, overflowFiles, skippedResults };
    }

    async function getWorldInfoBatchImportConflicts(files) {
        const conflicts = [];
        for (const file of files) {
            const targetName = await getWorldInfoImportTargetName(file);
            const existingName = findExistingWorldInfoName(targetName);
            if (existingName) conflicts.push({ file, targetName, existingName });
        }
        return conflicts;
    }

    return {
        getWorldInfoImportBaseName,
        findExistingWorldInfoName,
        prepareWorldInfoImportQueue,
        getWorldInfoBatchImportConflicts,
    };
}
