interface ChatRuntimeGlobal {
    __emberDeskChatRuntime?: unknown;
}

export function installChatRuntime<TRuntime>(
    runtime: TRuntime,
    { globalObject = globalThis as unknown as ChatRuntimeGlobal }: { globalObject?: ChatRuntimeGlobal } = {},
): () => void {
    const previous = globalObject.__emberDeskChatRuntime;
    globalObject.__emberDeskChatRuntime = runtime;
    return () => {
        if (globalObject.__emberDeskChatRuntime === runtime) {
            if (previous === undefined) delete globalObject.__emberDeskChatRuntime;
            else globalObject.__emberDeskChatRuntime = previous;
        }
    };
}

export function getInstalledChatRuntime({
    globalObject = globalThis as unknown as ChatRuntimeGlobal,
}: { globalObject?: ChatRuntimeGlobal } = {}): unknown {
    return globalObject.__emberDeskChatRuntime;
}

export interface ChatCompatibilityBindingsPorts {
    document: Document;
    Element: typeof Element;
    DragAndDropHandler: new (selector: string, onDrop: (files: File[], event: { originalEvent?: { dataTransfer?: { files?: FileList | null } | null } }) => void | Promise<void>) => unknown;
    HTMLInputElement: typeof HTMLInputElement;
    openAlternateGreetings: (this: Element, event: Event) => unknown;
    loadEarlierChatMessages: () => Promise<unknown>;
    getCharacterLibraryPopup: (element: Element) => { completeAffirmative: () => Promise<unknown> } | null | undefined;
    openCharacterLibrary: () => unknown;
    runHistoryRowCommand: (command: string, ...args: unknown[]) => unknown;
}

export function createChatCompatibilityBindings(ports: ChatCompatibilityBindingsPorts) {
    const {
        document: documentPort,
        Element: ElementPort,
        DragAndDropHandler,
        HTMLInputElement: HTMLInputElementPort,
        openAlternateGreetings,
        loadEarlierChatMessages,
        getCharacterLibraryPopup,
        openCharacterLibrary,
        runHistoryRowCommand,
    } = ports;

    function delegate(type: string, selector: string, handler: (this: Element, event: Event) => unknown): void {
        documentPort.addEventListener(type, event => {
            if (type === 'click' && (event as MouseEvent).button >= 1) return;
            const rawTarget = event.target;
            const target = rawTarget instanceof ElementPort ? rawTarget : (rawTarget as Node | null)?.parentElement;
            const match = target?.closest(selector);
            if (!match || (type === 'click' && (match as HTMLButtonElement).disabled === true)) return;
            return handler.call(match, event);
        });
    }

    const bindChatActions = (): void => {
        delegate('click', '.open_alternate_greetings', openAlternateGreetings);
        // Compatibility fallback click path. React MainChatShowMoreOwnerPortal owns the
        // primary load-more control when the message-list panel is mounted (capture phase).
        delegate('click', '#show_more_messages', async function (event) {
            event.stopPropagation();
            event.preventDefault();
            await loadEarlierChatMessages();
        });
        delegate('click', '.open_characters_library', async function () {
            const popup = getCharacterLibraryPopup(this);
            await popup?.completeAffirmative();
            await openCharacterLibrary();
        });
    };

    const bindHistoryDrop = (): void => {
        new DragAndDropHandler('#select_chat_popup', async (_, event) => {
            const input = documentPort.getElementById('chat_import_file');
            if (!(input instanceof HTMLInputElementPort)) return;
            input.files = event.originalEvent?.dataTransfer?.files ?? null;
            await runHistoryRowCommand('importFiles', input);
        });
    };

    return { bindChatActions, bindHistoryDrop };
}
