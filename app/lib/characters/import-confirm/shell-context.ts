export interface ImportConfirmPorts {
    getWorldNames?: () => string[];
    isScopedScriptsAllowed?: (character: any) => boolean;
    callGenericPopup?: (...args: any[]) => Promise<any>;
    POPUP_RESULT?: Record<string, any>;
    POPUP_TYPE?: Record<string, any>;
    importEmbeddedWorldInfo?: (force: boolean, character: any, book: any) => Promise<unknown> | unknown;
    allowScopedScripts?: (character: any) => void;
    [key: string]: any;
}

let importConfirmPorts: ImportConfirmPorts = {};

export function registerImportConfirmPorts(ports: ImportConfirmPorts | null | undefined): void {
    if (!ports || typeof ports !== 'object') return;
    importConfirmPorts = { ...importConfirmPorts, ...ports };
}

export function getImportConfirmPorts(): ImportConfirmPorts {
    return importConfirmPorts;
}
