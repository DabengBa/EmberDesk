import * as requestContext from '../../../public/scripts/request-context.js';
import { requireChatOpsShellContext } from '../../../public/scripts/chat-ops-shell-context.js';

export const getRequestHeaders = (...args) => requestContext.getRequestHeaders(...args);

export function shell() {
    return requireChatOpsShellContext();
}

export const state = new Proxy({}, {
    get: (_, key) => shell().state[key],
    set: (_, key, value) => {
        shell().state[key] = value;
        return true;
    },
    has: (_, key) => key in shell().state,
    ownKeys: () => Reflect.ownKeys(shell().state),
    getOwnPropertyDescriptor: (_, key) => Object.getOwnPropertyDescriptor(shell().state, key),
});

export const publishChatEvent = (...args) => shell().publishChatEvent?.(...args);

export const compressRequest = (...args) => shell().compressRequest(...args);

export const cancelDebouncedChatSave = (...args) => shell().cancelDebouncedChatSave(...args);

export const cancelDebouncedMetadataSave = (...args) => shell().cancelDebouncedMetadataSave(...args);

export const closeMessageEditor = (...args) => shell().closeMessageEditor(...args);

export const getChatMessageCommands = (...args) => shell().getChatMessageCommands(...args);

export const delay = (...args) => shell().delay(...args);

export const deleteMainChatMessageListScrollSnapshot = (...args) => shell().deleteMainChatMessageListScrollSnapshot(...args);

export const equalsIgnoreCaseAndAccents = (...args) => shell().equalsIgnoreCaseAndAccents(...args);

export const getChatResult = (...args) => shell().getChatResult(...args);

export const getCurrentChatId = (...args) => shell().getCurrentChatId(...args);

export const getMainChatReactVisibleWindow = (...args) => shell().getMainChatReactVisibleWindow(...args);

export const hasMainChatMessageListScrollRestore = (...args) => shell().hasMainChatMessageListScrollRestore(...args);

export const humanizedDateTime = (...args) => shell().humanizedDateTime(...args);

export const mountReactMainChatMessageListPanel = (...args) => shell().mountReactMainChatMessageListPanel(...args);

export const persistMainChatMessageListScrollSnapshotBeforeClear = (...args) => shell().persistMainChatMessageListScrollSnapshotBeforeClear(...args);

export const queueMainChatMessageListScrollRestore = (...args) => shell().queueMainChatMessageListScrollRestore(...args);

export const saveTokenCache = (...args) => shell().saveTokenCache(...args);

export const select_rm_characters = (...args) => shell().select_rm_characters(...args);

export const setActiveCharacter = (...args) => shell().setActiveCharacter(...args);

export const setCharacterId = (...args) => shell().setCharacterId(...args);

export const setCharacterName = (...args) => shell().setCharacterName(...args);

export const sortMoments = (...args) => shell().sortMoments(...args);

export const t = (...args) => shell().t(...args);

export const timestampToMoment = (...args) => shell().timestampToMoment(...args);

export const unshallowCharacter = (...args) => shell().unshallowCharacter(...args);

export const uuidv4 = (...args) => shell().uuidv4(...args);

export const waitUntilCondition = (...args) => shell().waitUntilCondition(...args);

export const Popup = new Proxy(function () {}, {
    get: (_, key) => shell().Popup[key],
    construct: (_, args) => new (shell().Popup)(...args),
});
