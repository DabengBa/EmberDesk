import { getWorkspaceSettingsOwner } from '../../stores/workspace-settings-store';
import { syncWorkspaceSessionOnlineStatus } from '../workspace-route-sync';
import { toSafeString } from '../utils/string.ts';

export function publishOnlineStatus(value: unknown, refreshChat: () => void, notify: (status: string) => void): void {
    const owner = getWorkspaceSettingsOwner();
    const previousStatus = owner.getOnlineStatus();
    const status = toSafeString(value ?? 'no_connection');
    owner.setOnlineStatus(status);
    syncWorkspaceSessionOnlineStatus(status);
    refreshChat();
    if (previousStatus !== owner.getOnlineStatus()) notify(owner.getOnlineStatus());
}

/** Main-API selection UI helper. */
export function changeMainApi(ports: {
    document: Document;
    getMainApi(): string | undefined;
    setMainApi(value: string): void;
    setOnlineStatus: (value: string) => void;
    validateDisabledSamplers: () => void;
    setupChatCompletionPromptManager: (settings: unknown) => void;
    forceCharacterEditorTokenize: () => void;
    oaiSettings: unknown;
}, api: string | null = null): void {
    const selectedVal = api ?? ports.getMainApi() ?? 'openai';
    const apiElements = {
        openai: {
            apiStreaming: ports.document.getElementById('NULL_SELECTOR'),
            apiSettings: ports.document.getElementById('openai_settings'),
            apiPresets: ports.document.getElementById('openai_api-presets'),
            apiRanges: ports.document.getElementById('range_block_openai'),
        },
    } as Record<string, Record<string, HTMLElement | null>>;

    for (const apiName in apiElements) {
        if (selectedVal === apiName) continue;
        for (const element of Object.values(apiElements[apiName])) if (element) element.style.display = 'none';
    }
    const activeItem = apiElements[selectedVal];
    if (activeItem) {
        for (const element of Object.values(activeItem)) if (element) element.style.display = 'block';
        if (selectedVal === 'openai' && activeItem.apiPresets) activeItem.apiPresets.style.display = 'flex';
    }

    ports.setMainApi(selectedVal);
    ports.setOnlineStatus('no_connection');
    ports.validateDisabledSamplers();
    ports.setupChatCompletionPromptManager(ports.oaiSettings);
    ports.forceCharacterEditorTokenize();
}
