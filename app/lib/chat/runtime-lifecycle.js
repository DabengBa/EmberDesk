export function installChatRuntime(runtime, { globalObject = globalThis } = {}) {
    const previous = globalObject.__emberDeskChatRuntime;
    globalObject.__emberDeskChatRuntime = runtime;
    return () => {
        if (globalObject.__emberDeskChatRuntime === runtime) {
            if (previous === undefined) delete globalObject.__emberDeskChatRuntime;
            else globalObject.__emberDeskChatRuntime = previous;
        }
    };
}

export function getInstalledChatRuntime({ globalObject = globalThis } = {}) {
    return globalObject.__emberDeskChatRuntime;
}

export function createChatCompatibilityBindings(ports) {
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

    function delegate(type, selector, handler) {
        documentPort.addEventListener(type, event => {
            if (type === 'click' && event.button >= 1) return;
            const target = event.target instanceof ElementPort ? event.target : event.target?.parentElement;
            const match = target?.closest(selector);
            if (!match || (type === 'click' && match.disabled === true)) return;
            return handler.call(match, event);
        });
    }

    const bindChatActions = () => {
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

    const bindHistoryDrop = () => {
        new DragAndDropHandler('#select_chat_popup', async (_, event) => {
            const input = documentPort.getElementById('chat_import_file');
            if (!(input instanceof HTMLInputElementPort)) return;
            input.files = event.originalEvent.dataTransfer.files;
            await runHistoryRowCommand('importFiles', input);
        });
    };

    return { bindChatActions, bindHistoryDrop };
}
