// Per-owner dependency for the shared external-content facade: the character
// owner installs the processor, and utils.js stays foundational/cycle-free.
export type ExternalCharacterImportProcessor = (file: File, extraData: Map<File, string>) => Promise<'character' | 'failed'>;

let externalCharacterImportProcessor: ExternalCharacterImportProcessor | null = null;

/**
 * Installs the character owner's external-file processor.
 */
export function installExternalCharacterImportProcessor(processor: ExternalCharacterImportProcessor): () => void {
    const previous = externalCharacterImportProcessor;
    externalCharacterImportProcessor = processor;
    return () => {
        if (externalCharacterImportProcessor === processor) {
            externalCharacterImportProcessor = previous;
        }
    };
}

/**
 * Dispatches a downloaded character file to the installed owner.
 */
export async function requestExternalCharacterImport(file: File, extraData: Map<File, string>): Promise<'character' | 'failed'> {
    if (!externalCharacterImportProcessor) return 'failed';
    return await externalCharacterImportProcessor(file, extraData);
}
