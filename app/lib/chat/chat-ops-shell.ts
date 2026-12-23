import type { Popup as PopupClass } from '../dialogs/popup.ts';
import * as requestContext from '../request-context.ts';
import { requireChatOpsShellContext } from './ops-shell-context.ts';

export const getRequestHeaders = (...args: Parameters<typeof requestContext.getRequestHeaders>) => requestContext.getRequestHeaders(...args);

export function shell(): Record<string, any> {
    return requireChatOpsShellContext();
}

export const state: Record<string, any> = new Proxy({} as Record<string, any>, {
    get: (_, key) => shell().state[key],
    set: (_, key, value) => {
        shell().state[key] = value;
        return true;
    },
    has: (_, key) => key in shell().state,
    ownKeys: () => Reflect.ownKeys(shell().state),
    getOwnPropertyDescriptor: (_, key) => Object.getOwnPropertyDescriptor(shell().state, key),
});

export const publishChatEvent = (...args: any[]) => shell().publishChatEvent?.(...args);

export const compressRequest = (...args: any[]) => shell().compressRequest(...args);

export const cancelDebouncedChatSave = (...args: any[]) => shell().cancelDebouncedChatSave(...args);

export const cancelDebouncedMetadataSave = (...args: any[]) => shell().cancelDebouncedMetadataSave(...args);

export const closeMessageEditor = (...args: any[]) => shell().closeMessageEditor(...args);

export const getChatMessageCommands = (...args: any[]) => shell().getChatMessageCommands(...args);

export const delay = (...args: any[]) => shell().delay(...args);

export const deleteMainChatMessageListScrollSnapshot = (...args: any[]) => shell().deleteMainChatMessageListScrollSnapshot(...args);

export const equalsIgnoreCaseAndAccents = (...args: any[]) => shell().equalsIgnoreCaseAndAccents(...args);

export const getChatResult = (...args: any[]) => shell().getChatResult(...args);

export const getCurrentChatId = (...args: any[]) => shell().getCurrentChatId(...args);

export const getMainChatReactVisibleWindow = (...args: any[]) => shell().getMainChatReactVisibleWindow(...args);

export const hasMainChatMessageListScrollRestore = (...args: any[]) => shell().hasMainChatMessageListScrollRestore(...args);

export const humanizedDateTime = (...args: any[]) => shell().humanizedDateTime(...args);

export const mountReactMainChatMessageListPanel = (...args: any[]) => shell().mountReactMainChatMessageListPanel(...args);

export const persistMainChatMessageListScrollSnapshotBeforeClear = (...args: any[]) => shell().persistMainChatMessageListScrollSnapshotBeforeClear(...args);

export const queueMainChatMessageListScrollRestore = (...args: any[]) => shell().queueMainChatMessageListScrollRestore(...args);

export const saveTokenCache = (...args: any[]) => shell().saveTokenCache(...args);

export const select_rm_characters = (...args: any[]) => shell().select_rm_characters(...args);

export const setActiveCharacter = (...args: any[]) => shell().setActiveCharacter(...args);

export const setCharacterId = (...args: any[]) => shell().setCharacterId(...args);

export const setCharacterName = (...args: any[]) => shell().setCharacterName(...args);

export const sortMoments = (...args: any[]) => shell().sortMoments(...args);

export const t = (...args: any[]): string => shell().t(...args);

export const timestampToMoment = (...args: any[]) => shell().timestampToMoment(...args);

export const unshallowCharacter = (...args: any[]) => shell().unshallowCharacter(...args);

export const uuidv4 = (...args: any[]): string => shell().uuidv4(...args);

export const waitUntilCondition = (...args: any[]) => shell().waitUntilCondition(...args);

export const Popup = new Proxy(function () {}, {
    get: (_, key) => shell().Popup[key],
    construct: (_, args) => new (shell().Popup)(...args),
}) as unknown as typeof PopupClass;
