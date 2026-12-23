export interface ChatResultOperationsPorts {
    getChatState: () => { chat: Array<Record<string, any>>; thisChid: number | string | undefined };
    getCharacterState: () => { characters: Array<Record<string, any>> };
    setCharacterName: (name: string) => void;
    getFirstMessage: (selectedText?: string, options?: { recordGreetingIdentity?: boolean }) => Record<string, any>;
    saveChatConditional: () => Promise<unknown>;
    printMessages: () => Promise<unknown>;
    selectCharacter: (chid: number | string | undefined, options?: { switchMenu?: boolean }) => void;
    emitEvent: (eventType: string, ...args: unknown[]) => Promise<unknown>;
    getCurrentChatId: () => string | null | undefined;
    eventTypes: {
        CHAT_CHANGED: string;
        CHAT_CREATED: string;
        MESSAGE_RECEIVED: string;
        CHARACTER_MESSAGE_RENDERED: string;
    };
}

export function createChatResultOperations(ports: ChatResultOperationsPorts) {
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

    async function getChatResult({ switchMenu = true, reconciledChatVersion }: { switchMenu?: boolean; reconciledChatVersion?: number | null } = {}): Promise<void> {
        const { chat, thisChid } = getChatState();
        setCharacterName(getCharacterState().characters[Number(thisChid)].name);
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

export interface GreetingOptionLike {
    index: number;
    text: string;
}

export interface FirstMessageFactoryPorts {
    getCharacterState: () => { characters: Array<Record<string, any>>; thisChid: number | string | undefined; name2: string };
    getRegexedString: (text: string, placement: number) => string;
    regexPlacement: { AI_OUTPUT: number };
    getMessageTimeStamp: () => string;
    buildGreetingOptions: (character: Record<string, any> | undefined) => GreetingOptionLike[];
}

export function createFirstMessageFactory(ports: FirstMessageFactoryPorts) {
    const {
        getCharacterState,
        getRegexedString,
        regexPlacement,
        getMessageTimeStamp,
        buildGreetingOptions,
    } = ports;

    function getFirstMessage(
        selectedText?: string,
        { recordGreetingIdentity = false }: { recordGreetingIdentity?: boolean } = {},
    ): Record<string, any> {
        const { characters, thisChid, name2 } = getCharacterState();
        const character = thisChid !== undefined ? characters[Number(thisChid)] : undefined;
        const firstMes = selectedText ?? character?.first_mes ?? '';
        const alternateGreetings = character?.data?.alternate_greetings;

        const message: Record<string, any> = {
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
            const option = buildGreetingOptions(character).find(item => item.index === greetingIndex);
            if (option) message.extra.greeting_identity = { index: option.index, text: option.text, rendered: message.mes };
        }

        return message;
    }

    return { getFirstMessage };
}
