export interface ChatMessageUiPorts {
    callGenericPopup: (content: any, type: number, inputValue?: string | null, popupOptions?: Record<string, any>) => Promise<any>;
    Popup: (new (...args: any[]) => any) & { show?: any };
    POPUP_RESULT: {
        AFFIRMATIVE: number;
        NEGATIVE: number;
        CANCELLED?: number | null;
        CUSTOM1?: number;
        CUSTOM2?: number;
        CUSTOM3?: number;
        CUSTOM4?: number;
        [key: string]: number | null | undefined;
    };
    POPUP_TYPE: {
        TEXT: number;
        CONFIRM: number;
        INPUT: number;
        DISPLAY: number;
        CROP: number;
        [key: string]: number | undefined;
    };
    isFrontendContent: (text?: string | null) => boolean;
    getMessageTimeStamp: () => string;
    humanizedDateTime: (timestamp?: number) => string;
    DragAndDropHandler: new (...args: any[]) => any;
}

function createUnregisteredPortConstructor(name: string): new (...args: any[]) => any {
    return function UnregisteredChatMessageUiPort() {
        throw new Error(`Chat message ${name} port is not registered.`);
    } as unknown as new (...args: any[]) => any;
}

const chatMessageUiPorts: ChatMessageUiPorts = {
    callGenericPopup: async () => null,
    Popup: createUnregisteredPortConstructor('Popup'),
    POPUP_RESULT: { AFFIRMATIVE: 1, NEGATIVE: 0 },
    POPUP_TYPE: { TEXT: 1, CONFIRM: 2, INPUT: 3, DISPLAY: 4, CROP: 5 },
    isFrontendContent: () => false,
    getMessageTimeStamp: () => '',
    humanizedDateTime: () => '',
    DragAndDropHandler: createUnregisteredPortConstructor('DragAndDropHandler'),
};

export function registerChatMessageUiPorts(partial: Partial<ChatMessageUiPorts> = {}): void {
    Object.assign(chatMessageUiPorts, partial);
}

export function getChatMessageUiPorts(): ChatMessageUiPorts {
    return chatMessageUiPorts;
}
