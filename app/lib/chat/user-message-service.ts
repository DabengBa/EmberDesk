export interface UserMessageServiceDeps {
    regexUserInput: (text: string) => string;
    timestamp: () => string;
    substitute: (text: string) => string;
    uuid: () => string;
    removeMacros: (text: string) => string;
    getChat: () => Array<Record<string, any>>;
    getComposerSnapshot: () => { contextKey: unknown; contextRevision: unknown };
    populateAttachment: (message: Record<string, any>, isCurrent: () => boolean) => Promise<unknown>;
    taint: () => void;
    save: (isCurrent: () => boolean) => Promise<unknown>;
    emitSent: (chatId: number) => Promise<unknown>;
    reload: () => Promise<unknown>;
    addMessage: (message: Record<string, any>) => void;
    emitRendered: (chatId: number) => Promise<unknown>;
}

/**
 * User-message construction and the guarded attachment/save/publication sequence.
 * The caller owns the canonical SQLite write port; this owner only sequences it.
 */
export function createUserMessageService(deps: UserMessageServiceDeps) {
    async function buildUserMessage(
        messageText: string,
        messageBias?: string | null,
        { compact = false, name }: { compact?: boolean; name?: string } = {},
    ): Promise<Record<string, any>> {
        messageText = deps.regexUserInput(messageText);
        const message: Record<string, any> = {
            name,
            is_user: true,
            is_system: false,
            send_date: deps.timestamp(),
            mes: deps.substitute(messageText),
            extra: { id: deps.uuid(), isSmallSys: compact },
        };
        if (messageBias) {
            message.extra.bias = messageBias;
            message.mes = deps.removeMacros(message.mes);
        }
        return message;
    }

    async function sendMessageAsUser(
        messageText: string,
        messageBias?: string | null,
        insertAt: number | null = null,
        compact = false,
        name?: string,
        { signal }: { signal?: AbortSignal } = {},
    ): Promise<Record<string, any> | undefined> {
        const submittedChat = deps.getChat();
        const { contextKey, contextRevision } = deps.getComposerSnapshot();
        const isCurrent = () => {
            const current = deps.getComposerSnapshot();
            return deps.getChat() === submittedChat && current.contextKey === contextKey && current.contextRevision === contextRevision && !signal?.aborted;
        };
        const message = await buildUserMessage(messageText, messageBias, { compact, name });
        if (!isCurrent()) return;
        await deps.populateAttachment(message, isCurrent);
        if (!isCurrent()) return;
        deps.taint();
        if (typeof insertAt === 'number' && insertAt >= 0 && insertAt <= submittedChat.length) {
            submittedChat.splice(insertAt, 0, message);
            await deps.save(isCurrent);
            if (!isCurrent()) return message;
            await deps.emitSent(insertAt);
            if (!isCurrent()) return message;
            await deps.reload();
            if (!isCurrent()) return message;
            await deps.emitRendered(insertAt);
        } else {
            submittedChat.push(message);
            await deps.save(isCurrent);
            if (!isCurrent()) return message;
            const chatId = submittedChat.length - 1;
            await deps.emitSent(chatId);
            if (!isCurrent()) return message;
            deps.addMessage(message);
            await deps.emitRendered(chatId);
        }
        return message;
    }

    return { buildUserMessage, sendMessageAsUser };
}
