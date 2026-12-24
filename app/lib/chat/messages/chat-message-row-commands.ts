import { getMessageUid } from './message-uid.ts';

export interface ChatMessageRowCommandsDeps {
    commands: Record<string, (...args: any[]) => any>;
    getChat: () => unknown[];
    isCurrentChat: () => boolean;
}

/** Resolve React row identities at invocation time; legacy commands remain positional. */
export function createChatMessageRowCommands({ commands, getChat, isCurrentChat }: ChatMessageRowCommandsDeps): Record<string, (...args: any[]) => any> {
    const resolve = (uid: unknown): number => {
        if (!isCurrentChat() || typeof uid !== 'string' || !uid) return -1;
        return getChat().findIndex(message => getMessageUid(message) === uid);
    };
    const names = [
        'startMessageEdit', 'updateMessageEdit', 'commitMessageEdit', 'cancelMessageEdit',
        'copyMessage', 'duplicateMessage', 'setMessageReasoningOpen', 'copyMessageReasoning',
        'startMessageReasoningEdit', 'updateMessageReasoningEdit', 'commitMessageReasoningEdit',
        'cancelMessageReasoningEdit', 'deleteMessageReasoning',
    ];
    const rows: Record<string, (...args: any[]) => any> = Object.fromEntries(names.map(name => [name, (uid: string, ...args: any[]) => {
        const index = resolve(uid);
        return index < 0 ? false : commands[name](index, ...args);
    }]));
    rows.deleteMessage = (uid: string) => {
        const index = resolve(uid);
        return index < 0 ? false : commands.deleteMessage(index, true);
    };
    rows.moveMessage = (uid: string, direction: 'up' | 'down' | (string & {})) => {
        const index = resolve(uid);
        if (index < 0 || !['up', 'down'].includes(direction)) return false;
        return commands.moveMessage(index, index + (direction === 'up' ? -1 : 1));
    };
    rows.resolveMessageUid = resolve;
    return rows;
}
