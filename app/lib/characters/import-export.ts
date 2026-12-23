import { createCharacterImportTagOperations } from './character-import-tags.ts';
import { createCharacterImportOperation } from './character-import-core.ts';
import { createCharacterImportFlowOperations } from './character-import-flows.ts';

// Character import / drop / URL / tag-orchestration domain. Pure orchestration:
// every dependency on live shell state arrives through the `ports` object.

export type CharacterImportExportPorts = Record<string, any>;

/**
 * Creates the character import/export operations over injected ports.
 */
export function createCharacterImportExportOperations(ports: CharacterImportExportPorts) {
    const operationPorts = {
        ...ports,
        getDocument: () => globalThis.document,
        createFormData: () => new globalThis.FormData(),
        createFile: (...args: ConstructorParameters<typeof File>) => new globalThis.File(...args),
        createInputEvent: () => new globalThis.Event('input', { bubbles: true }),
        getConsole: () => globalThis.console,
    };

    const tagOperations = createCharacterImportTagOperations(operationPorts);
    const importCharacter = createCharacterImportOperation(operationPorts, tagOperations);
    const flowOperations = createCharacterImportFlowOperations(operationPorts, {
        ...tagOperations,
        importCharacter,
    });

    return {
        ...tagOperations,
        ...flowOperations,
        importCharacter,
    };
}
