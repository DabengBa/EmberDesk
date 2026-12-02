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
