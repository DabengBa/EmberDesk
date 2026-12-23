// Runtime UI ports for dialog, popup, drag-and-drop, and panel command helpers.
const uiPorts: Record<string, any> = {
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

export function registerWorldInfoUiPorts(ports: any) {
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

function requireUiPort(name: any) {
    const port = uiPorts[name];
    if (typeof port !== 'function') {
        throw new Error(`World Info ${name} port is not registered.`);
    }
    return port;
}

export function extractDataFromPng(...args: any[]) {
    return requireUiPort('extractDataFromPng')(...args);
}

export function checkOverwriteExistingData(...args: any[]) {
    return requireUiPort('checkOverwriteExistingData')(...args);
}

export function callGenericPopup(...args: any[]) {
    return requireUiPort('callGenericPopup')(...args);
}

export function showLocalDialog(...args: any[]) {
    return requireUiPort('showLocalDialog')(...args);
}

export function beginLocalDialogOperation(...args: any[]) {
    return requireUiPort('beginLocalDialogOperation')(...args);
}

export function createWorkspacePanelCommandPort(...args: any[]) {
    return requireUiPort('createWorkspacePanelCommandPort')(...args);
}

export const POPUP_TYPE = uiPorts.POPUP_TYPE;

export const Popup: any = new Proxy(function PopupProxy() {}, {
    construct(_target, args, newTarget): any {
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

export const DragAndDropHandler: any = new Proxy(function DragAndDropHandlerProxy() {}, {
    construct(_target, args, newTarget): any {
        if (!uiPorts.DragAndDropHandler) throw new Error('World Info DragAndDropHandler port is not registered.');
        return Reflect.construct(uiPorts.DragAndDropHandler, args, newTarget === DragAndDropHandler ? uiPorts.DragAndDropHandler : newTarget);
    },
    get(_target, prop, receiver) {
        return uiPorts.DragAndDropHandler ? Reflect.get(uiPorts.DragAndDropHandler, prop, receiver) : undefined;
    },
});
