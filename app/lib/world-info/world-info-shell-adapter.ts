import { getWorldInfoShellEventSourceProperty, requireWorldInfoShellContext } from './world-info-shell-context.ts';

function getWorldInfoShell() {
    return requireWorldInfoShellContext();
}

function saveSettings() {
    return getWorldInfoShell().saveSettings();
}

function getRequestHeaders(options: any) {
    return getWorldInfoShell().getRequestHeaders(options);
}

function getCurrentShellCharacterId() {
    return getWorldInfoShell().getCurrentCharacterId();
}

function getCurrentShellMenuType() {
    return getWorldInfoShell().getMenuType();
}

function saveCharacterDebounced() {
    return getWorldInfoShell().saveCharacterDebounced();
}

function saveMetadata() {
    return getWorldInfoShell().saveMetadata();
}

function getCurrentChatId() {
    return getWorldInfoShell().getCurrentChatId();
}

function createOrEditCharacter() {
    return getWorldInfoShell().createOrEditCharacter();
}

function getOneCharacter(avatar: any) {
    return getWorldInfoShell().getOneCharacter(avatar);
}

function select_selected_character(chid: any, options: any) {
    return getWorldInfoShell().selectSelectedCharacter(chid, options);
}

const eventSource: Record<string, any> = new Proxy({}, {
    get(_target, property) {
        return getWorldInfoShellEventSourceProperty(property);
    },
});

const event_types: Record<string, any> = new Proxy({}, {
    get(_target, property) {
        return getWorldInfoShell().eventTypes[property];
    },
});

const chat_metadata: Record<string, any> = new Proxy({}, {
    get(_target, property) {
        return getWorldInfoShell().getChatMetadata()[property];
    },
    set(_target, property, value) {
        getWorldInfoShell().getChatMetadata()[property] = value;
        return true;
    },
    deleteProperty(_target, property) {
        delete getWorldInfoShell().getChatMetadata()[property];
        return true;
    },
    has(_target, property) {
        return property in getWorldInfoShell().getChatMetadata();
    },
    ownKeys() {
        return Reflect.ownKeys(getWorldInfoShell().getChatMetadata());
    },
    getOwnPropertyDescriptor(_target, property) {
        return Object.getOwnPropertyDescriptor(getWorldInfoShell().getChatMetadata(), property) ?? {
            configurable: true,
            enumerable: true,
            writable: true,
            value: undefined,
        };
    },
});

const characters = new Proxy([], {
    get(_target, property) {
        return getWorldInfoShell().getCharacters()[property];
    },
    set(_target, property, value) {
        getWorldInfoShell().getCharacters()[property] = value;
        return true;
    },
    has(_target, property) {
        return property in getWorldInfoShell().getCharacters();
    },
    ownKeys() {
        return Reflect.ownKeys(getWorldInfoShell().getCharacters());
    },
    getOwnPropertyDescriptor(_target, property) {
        return Object.getOwnPropertyDescriptor(getWorldInfoShell().getCharacters(), property) ?? {
            configurable: true,
            enumerable: true,
            writable: true,
            value: undefined,
        };
    },
});

const create_save = new Proxy({}, {
    get(_target, property) {
        return getWorldInfoShell().getCreateSave()[property];
    },
    set(_target, property, value) {
        getWorldInfoShell().getCreateSave()[property] = value;
        return true;
    },
    has(_target, property) {
        return property in getWorldInfoShell().getCreateSave();
    },
    ownKeys() {
        return Reflect.ownKeys(getWorldInfoShell().getCreateSave());
    },
    getOwnPropertyDescriptor(_target, property) {
        return Object.getOwnPropertyDescriptor(getWorldInfoShell().getCreateSave(), property) ?? {
            configurable: true,
            enumerable: true,
            writable: true,
            value: undefined,
        };
    },
});

export { getWorldInfoShell, saveSettings, getRequestHeaders, getCurrentShellCharacterId, getCurrentShellMenuType, saveCharacterDebounced, saveMetadata, getCurrentChatId, createOrEditCharacter, getOneCharacter, select_selected_character, eventSource, event_types, chat_metadata, characters, create_save };
