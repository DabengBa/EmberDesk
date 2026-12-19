// Runtime UI ports for legacy-owned dialog, popup, drag-and-drop, and panel command helpers
// until those modules migrate out of public/scripts/ in Phases 3C/3D/4.
const uiPorts = {
    extractDataFromPng: null,
    checkOverwriteExistingData: null,
    DragAndDropHandler: null,
    callGenericPopup: null,
    Popup: null,
    POPUP_TYPE: {},
    showLocalDialog: null,
    beginLocalDialogOperation: null,
    createWorkspacePanelCommandPort: null,
};

export function registerWorldInfoUiPorts(ports) {
    if (!ports || typeof ports !== 'object') return;
    if ('extractDataFromPng' in ports) uiPorts.extractDataFromPng = ports.extractDataFromPng;
    if ('checkOverwriteExistingData' in ports) uiPorts.checkOverwriteExistingData = ports.checkOverwriteExistingData;
    if ('DragAndDropHandler' in ports) uiPorts.DragAndDropHandler = ports.DragAndDropHandler;
    if ('callGenericPopup' in ports) uiPorts.callGenericPopup = ports.callGenericPopup;
    if ('Popup' in ports) uiPorts.Popup = ports.Popup;
    if ('POPUP_TYPE' in ports && ports.POPUP_TYPE) Object.assign(uiPorts.POPUP_TYPE, ports.POPUP_TYPE);
    if ('showLocalDialog' in ports) uiPorts.showLocalDialog = ports.showLocalDialog;
    if ('beginLocalDialogOperation' in ports) uiPorts.beginLocalDialogOperation = ports.beginLocalDialogOperation;
    if ('createWorkspacePanelCommandPort' in ports) uiPorts.createWorkspacePanelCommandPort = ports.createWorkspacePanelCommandPort;
}

function requireUiPort(name) {
    const port = uiPorts[name];
    if (typeof port !== 'function') {
        throw new Error(`World Info ${name} port is not registered.`);
    }
    return port;
}

export function extractDataFromPng(...args) {
    return requireUiPort('extractDataFromPng')(...args);
}

export function checkOverwriteExistingData(...args) {
    return requireUiPort('checkOverwriteExistingData')(...args);
}

export function callGenericPopup(...args) {
    return requireUiPort('callGenericPopup')(...args);
}

export function showLocalDialog(...args) {
    return requireUiPort('showLocalDialog')(...args);
}

export function beginLocalDialogOperation(...args) {
    return requireUiPort('beginLocalDialogOperation')(...args);
}

export function createWorkspacePanelCommandPort(...args) {
    return requireUiPort('createWorkspacePanelCommandPort')(...args);
}

export const POPUP_TYPE = uiPorts.POPUP_TYPE;

export const Popup = new Proxy(function PopupProxy() {}, {
    construct(_target, args, newTarget) {
        if (!uiPorts.Popup) throw new Error('World Info Popup port is not registered.');
        return Reflect.construct(uiPorts.Popup, args, newTarget === Popup ? uiPorts.Popup : newTarget);
    },
    get(_target, prop, receiver) {
        return uiPorts.Popup ? Reflect.get(uiPorts.Popup, prop, receiver) : undefined;
    },
    apply(_target, thisArg, args) {
        if (!uiPorts.Popup) throw new Error('World Info Popup port is not registered.');
        return Reflect.apply(uiPorts.Popup, thisArg, args);
    },
});

export const DragAndDropHandler = new Proxy(function DragAndDropHandlerProxy() {}, {
    construct(_target, args, newTarget) {
        if (!uiPorts.DragAndDropHandler) throw new Error('World Info DragAndDropHandler port is not registered.');
        return Reflect.construct(uiPorts.DragAndDropHandler, args, newTarget === DragAndDropHandler ? uiPorts.DragAndDropHandler : newTarget);
    },
    get(_target, prop, receiver) {
        return uiPorts.DragAndDropHandler ? Reflect.get(uiPorts.DragAndDropHandler, prop, receiver) : undefined;
    },
});
