type WorkspaceUiContextPorts = {

    installChatRecovery(): void;
    installOpenAIContext(context: Record<string, unknown>): void;
    installPresetManagerContext(context: Record<string, unknown>): void;
    installPromptManagerDomain(factory: unknown, substitute: (...args: any[]) => unknown): void;
    installToolBindingsServiceFactory(factory: unknown): void;
    createPromptManagerDomain: unknown;
    createToolBindingsService: unknown;
    getAbortStatusCheck(): unknown;
    getMainApi(): unknown;
    getName1(): unknown;
    getName2(): unknown;
    getExtensionPromptRoles(): unknown;
    getExtensionPromptTypes(): unknown;
    getSystemMessageTypes(): unknown;
    getExtensionPrompt(...args: any[]): unknown;
    getExtensionPromptMaxDepth(...args: any[]): unknown;
    getMediaDisplay(...args: any[]): unknown;
    getMediaIndex(...args: any[]): unknown;
    saveSettingsDebounced(...args: any[]): unknown;
    setOnlineStatus: (...args: any[]) => unknown;
    substituteParams(...args: any[]): unknown;
    withGeneratingModel(...args: any[]): unknown;
    getCharacters(): unknown;
    getThisChid(): unknown;
    saveSettings(...args: any[]): unknown;
};

export function installWorkspaceUiContexts(ports: WorkspaceUiContextPorts): void {

    ports.installChatRecovery();

    const substituteParams: (...args: any[]) => unknown = (...args) => ports.substituteParams(...args);
    ports.installOpenAIContext({
        get abortStatusCheck() { return ports.getAbortStatusCheck(); },
        get main_api() { return ports.getMainApi(); },
        get name1() { return ports.getName1(); },
        get name2() { return ports.getName2(); },
        get extension_prompt_roles() { return ports.getExtensionPromptRoles(); },
        get extension_prompt_types() { return ports.getExtensionPromptTypes(); },
        get system_message_types() { return ports.getSystemMessageTypes(); },
        getExtensionPrompt: (...args: any[]) => ports.getExtensionPrompt(...args),
        getExtensionPromptMaxDepth: (...args: any[]) => ports.getExtensionPromptMaxDepth(...args),
        getMediaDisplay: (...args: any[]) => ports.getMediaDisplay(...args),
        getMediaIndex: (...args: any[]) => ports.getMediaIndex(...args),
        saveSettingsDebounced: (...args: any[]) => ports.saveSettingsDebounced(...args),
        setOnlineStatus: (...args: any[]) => ports.setOnlineStatus(...args),
        substituteParams,
        withGeneratingModel: (...args: any[]) => ports.withGeneratingModel(...args),
    });
    ports.installPresetManagerContext({
        get main_api() { return ports.getMainApi(); },
        get characters() { return ports.getCharacters(); },
        get this_chid() { return ports.getThisChid(); },
        saveSettings: (...args: any[]) => ports.saveSettings(...args),
    });
    ports.installPromptManagerDomain(ports.createPromptManagerDomain, substituteParams);
    ports.installToolBindingsServiceFactory(ports.createToolBindingsService);
}
