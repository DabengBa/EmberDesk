
/**
 * Message edit-text and delete-mode orchestration.
 *
 * Chat remains the compatibility authority: this owner mutates the message
 * object supplied by the shell and never remounts or rewrites React-owned rows.
 * Contextual regex, macro substitution and framing stay injected so the shell
 * remains the source of truth for those runtime ports.
 */
export function createMessageEditDeleteCommands(ports) {
    const {
        getChat,
        regexPlacement,
        regexEdit,
        extractMessageBias,
        substitute,
        removeMacros,
        closeMessageEditor,
        isGenerating,
        getBulkDeleteController,
        translate,
        getMetadata = () => undefined,
    } = ports;

    function isNarrator(message) {
        return message?.extra?.type === 'narrator';
    }

    function applyMessageEditText(messageId, inputText) {
        const chat = getChat();
        const message = chat[messageId];
        if (!message) {
            return null;
        }

        const metadataBefore = getMetadata();
        const chatBefore = chat;
        let text = String(inputText ?? '');


        let placement;
        if (message.is_user) {
            placement = regexPlacement.USER_INPUT;
        } else if (isNarrator(message)) {
            placement = regexPlacement.SLASH_COMMAND;
        } else {
            placement = regexPlacement.AI_OUTPUT;
        }

        // Narrator messages have no character override; regex depth and
        // isEdit behavior remain in the injected engine.
        text = regexEdit(text, placement, {
            characterOverride: isNarrator(message) ? undefined : message.name,
            isEdit: true,
        }).trim();

        const bias = substitute(extractMessageBias(text));
        text = substitute(text);
        if (bias) {
            text = removeMacros(text);
        }

        // A slow regex/macro port must not commit a stale chat's edit.
        if (getChat() !== chatBefore || getMetadata() !== metadataBefore) {
            return null;
        }
        if (chat[messageId] !== message) {
            return null;
        }

        message.mes = text;
        message.extra ??= {};
        if (message.is_system || message.is_user || isNarrator(message)) {
            message.extra.bias = bias ?? null;
        } else {
            message.extra.bias = null;
        }
        metadataBefore.tainted = true;

        return { text, mes: message, bias };
    }

    function openMessageDelete() {
        closeMessageEditor();
        if (isGenerating()) {
            return false;
        }
        getBulkDeleteController()?.open(translate`Select a message to delete it and every message after it.`);
        return true;
    }

    return { applyMessageEditText, openMessageDelete };
}
