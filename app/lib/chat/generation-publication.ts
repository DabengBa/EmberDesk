export interface PublishQuietToLoudOptions<TMessage = Record<string, any>> {
    reply: string;
    ownsRun: () => boolean;
    getChat: () => TMessage[];
    transform: (reply: string) => string | Promise<string>;
    createMessage: (text: string) => TMessage;
    markTainted: () => void;
    emitSent: (index: number) => unknown | Promise<unknown>;
    render: (message: TMessage) => void;
    emitRendered: (index: number) => unknown | Promise<unknown>;
    save: (isCurrent: () => boolean) => unknown | Promise<unknown>;
}

/**
 * Quiet-to-loud publication uses the caller's single save port and a live
 * ownership predicate. It mutates only the supplied chat projection.
 */
export async function publishQuietToLoud<TMessage = Record<string, any>>({
    reply,
    ownsRun,
    getChat,
    transform,
    createMessage,
    markTainted,
    emitSent,
    render,
    emitRendered,
    save,
}: PublishQuietToLoudOptions<TMessage>): Promise<void> {
    const chat = getChat();
    const isCurrent = () => ownsRun() && getChat() === chat;
    if (!isCurrent()) return;
    const text = await transform(reply);
    if (!isCurrent()) return;
    const message = createMessage(text);
    markTainted();
    chat.push(message);
    const index = chat.length - 1;
    await emitSent(index);
    if (!isCurrent()) return;
    render(message);
    await emitRendered(index);
    if (!isCurrent()) return;
    await save(isCurrent);
}
