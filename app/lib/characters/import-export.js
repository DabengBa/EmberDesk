import { createCharacterImportTagOperations } from './character-import-tags.js';
import { createCharacterImportOperation } from './character-import-core.js';
import { createCharacterImportFlowOperations } from './character-import-flows.js';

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
    const operationPorts = {
        ...ports,
        getDocument: () => globalThis.document,
        createFormData: () => new globalThis.FormData(),
        createFile: (...args) => new globalThis.File(...args),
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
