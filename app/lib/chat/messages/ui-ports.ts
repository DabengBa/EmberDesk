import type {
    Popup,
    PopupContent,
    PopupOptions,
    PopupType,
    PopupValue,
    POPUP_RESULT,
    POPUP_TYPE,
} from '../../dialogs/popup.ts';
import type { DragAndDropHandler } from '../../dom/dragdrop.ts';

export interface ChatMessageUiPorts {
    callGenericPopup: (content: PopupContent, type: PopupType, inputValue?: string | null, popupOptions?: PopupOptions) => Promise<PopupValue>;
    Popup: typeof Popup;
    POPUP_RESULT: typeof POPUP_RESULT;
    POPUP_TYPE: typeof POPUP_TYPE;
    isFrontendContent: (text?: string | null) => boolean;
    getMessageTimeStamp: () => string;
    humanizedDateTime: (timestamp?: number) => string;
    DragAndDropHandler: typeof DragAndDropHandler;
}

function createUnregisteredPortConstructor<T>(name: string): T {
    return function UnregisteredChatMessageUiPort() {
        throw new Error(`Chat message ${name} port is not registered.`);
    } as unknown as T;
}

const chatMessageUiPorts: ChatMessageUiPorts = {
    callGenericPopup: async () => null,
    Popup: createUnregisteredPortConstructor<typeof Popup>('Popup'),
    POPUP_RESULT: {
        AFFIRMATIVE: 1,
        NEGATIVE: 0,
        CANCELLED: null,
        CUSTOM1: 1001,
        CUSTOM2: 1002,
        CUSTOM3: 1003,
        CUSTOM4: 1004,
        CUSTOM5: 1005,
        CUSTOM6: 1006,
        CUSTOM7: 1007,
        CUSTOM8: 1008,
        CUSTOM9: 1009,
    },
    POPUP_TYPE: { TEXT: 1, CONFIRM: 2, INPUT: 3, DISPLAY: 4, CROP: 5 },
    isFrontendContent: () => false,
    getMessageTimeStamp: () => '',
    humanizedDateTime: () => '',
    DragAndDropHandler: createUnregisteredPortConstructor<typeof DragAndDropHandler>('DragAndDropHandler'),
};

export function registerChatMessageUiPorts(partial: Partial<ChatMessageUiPorts> = {}): void {
    Object.assign(chatMessageUiPorts, partial);
}

export function getChatMessageUiPorts(): ChatMessageUiPorts {
    return chatMessageUiPorts;
}
