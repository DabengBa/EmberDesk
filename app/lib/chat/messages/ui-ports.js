function createUnregisteredPortConstructor(name) {
    return function UnregisteredChatMessageUiPort() {
        throw new Error(`Chat message ${name} port is not registered.`);
    };
}

const chatMessageUiPorts = {
    callGenericPopup: async () => null,
    Popup: createUnregisteredPortConstructor('Popup'),
    POPUP_RESULT: { AFFIRMATIVE: 1, NEGATIVE: 0 },
    POPUP_TYPE: { TEXT: 1, CONFIRM: 2 },
    isFrontendContent: () => false,
    getMessageTimeStamp: () => '',
    humanizedDateTime: () => '',
    DragAndDropHandler: createUnregisteredPortConstructor('DragAndDropHandler'),
};

export function registerChatMessageUiPorts(partial = {}) {
    Object.assign(chatMessageUiPorts, partial);
}

export function getChatMessageUiPorts() {
    return chatMessageUiPorts;
}
