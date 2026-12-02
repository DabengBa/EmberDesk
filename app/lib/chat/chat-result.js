export function createChatResultOperations(ports) {
    const {
        getChatState,
        getCharacterState,
        setCharacterName,
        getFirstMessage,
        saveChatConditional,
        printMessages,
        selectCharacter,
        emitEvent,
        getCurrentChatId,
        eventTypes,
    } = ports;

    async function getChatResult({ switchMenu = true, reconciledChatVersion } = {}) {
        const { chat, thisChid, name2 } = getChatState();
        setCharacterName(getCharacterState().characters[thisChid].name);
        let freshChat = false;
        if (chat.length === 0) {
            const message = getFirstMessage(undefined, { recordGreetingIdentity: true });
            if (message.mes) {
                chat.push(message);
                freshChat = true;
            }
            // Make sure the chat appears on the server
            await saveChatConditional();
        }
        await printMessages();
        selectCharacter(thisChid, { switchMenu });

        await emitEvent(eventTypes.CHAT_CHANGED, getCurrentChatId(), reconciledChatVersion);
        if (freshChat) await emitEvent(eventTypes.CHAT_CREATED);

        if (chat.length === 1) {
            const chat_id = (chat.length - 1);
            await emitEvent(eventTypes.MESSAGE_RECEIVED, chat_id, 'first_message');
            await emitEvent(eventTypes.CHARACTER_MESSAGE_RENDERED, chat_id, 'first_message');
        }
    }

    return { getChatResult };
}

export function createFirstMessageFactory(ports) {
    const {
        getCharacterState,
        getRegexedString,
        regexPlacement,
        getMessageTimeStamp,
        buildGreetingOptions,
    } = ports;

    function getFirstMessage(selectedText, { recordGreetingIdentity = false } = {}) {
        const { characters, thisChid, name2 } = getCharacterState();
        const firstMes = selectedText ?? characters[thisChid]?.first_mes ?? '';
        const alternateGreetings = characters[thisChid]?.data?.alternate_greetings;

        const message = {
            name: name2,
            is_user: false,
            is_system: false,
            send_date: getMessageTimeStamp(),
            mes: getRegexedString(firstMes, regexPlacement.AI_OUTPUT),
            extra: {},
        };

        let greetingIndex = 0;
        if (!message.mes && Array.isArray(alternateGreetings) && alternateGreetings.length > 0) {
            message.mes = getRegexedString(alternateGreetings[0], regexPlacement.AI_OUTPUT);
            greetingIndex = 1;
        }

        // Unlike explicit selection metadata, this does not suppress the new-chat picker.
        if (recordGreetingIdentity && message.mes) {
            const option = buildGreetingOptions(characters[thisChid]).find(item => item.index === greetingIndex);
            if (option) message.extra.greeting_identity = { index: option.index, text: option.text, rendered: message.mes };
        }

        return message;
    }

    return { getFirstMessage };
}
