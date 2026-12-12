// Per-owner dependency for the shared external-content facade: the character
// owner installs the processor, and utils.js stays foundational/cycle-free.
let externalCharacterImportProcessor = null;

/**
 * Installs the character owner's external-file processor.
 * @param {(file: File, extraData: Map<File, string>) => Promise<'character' | 'failed'>} processor Owner processor
 * @returns {() => void} Restore closure
 */
export function installExternalCharacterImportProcessor(processor) {
    const previous = externalCharacterImportProcessor;
    externalCharacterImportProcessor = processor;
    return () => {
        if (externalCharacterImportProcessor === processor) {
            externalCharacterImportProcessor = previous;
        }
    };
}

export function resetExternalCharacterImportProcessor() {
    externalCharacterImportProcessor = null;
}

/**
 * Dispatches a downloaded character file to the installed owner.
 * @param {File} file Downloaded character file
 * @param {Map<File, string>} extraData Preserved-name data for the import
 * @returns {Promise<'character' | 'failed'>} External-import result
 */
export async function requestExternalCharacterImport(file, extraData) {
    if (!externalCharacterImportProcessor) return 'failed';
    return await externalCharacterImportProcessor(file, extraData);
}
