export interface MessageOperationsShell {
    mountReactMainChatMessageListPanel: () => unknown;
    scrollChatToBottom: (options?: { waitForFrame?: boolean }) => unknown;
}

export interface AddOneMessageOptions {
    insertAfter?: number | null;
    scroll?: boolean;
    insertBefore?: number | null;
}

export function createMessageOperations(shell: MessageOperationsShell) {
    function addOneMessage<T>(message: T, options: AddOneMessageOptions = {}): T {
        const { insertAfter = null, scroll = true, insertBefore = null } = options;
        void shell.mountReactMainChatMessageListPanel();
        if (insertAfter == null && insertBefore == null && scroll) {
            shell.scrollChatToBottom({ waitForFrame: true });
        }
        return message;
    }

    return { addOneMessage };
}
