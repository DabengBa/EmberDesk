export function createMessageOperations(shell) {
    function addOneMessage(message, options = {}) {
        const { insertAfter = null, scroll = true, insertBefore = null, forceId = null } = options;
        void shell.mountReactMainChatMessageListPanel();
        if (!insertAfter && !insertBefore && scroll) {
            shell.scrollChatToBottom({ waitForFrame: true });
        }
        return message;
    }

    return { addOneMessage };
}
