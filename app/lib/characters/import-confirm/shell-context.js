let importConfirmPorts = {};

export function registerImportConfirmPorts(ports) {
    importConfirmPorts = { ...importConfirmPorts, ...ports };
}

export function getImportConfirmPorts() {
    return importConfirmPorts;
}
