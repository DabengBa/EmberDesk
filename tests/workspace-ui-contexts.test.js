import { expect, jest, test } from '@jest/globals';
import { installWorkspaceUiContexts } from '../app/lib/workspace-ui-contexts.ts';

test('workspace UI contexts are installed in order with live getters and forwarding', () => {
    let currentMainApi = 'openai';
    const getExtensionPrompt = jest.fn((...args) => ['extension', ...args]);
    const substituteParams = jest.fn((...args) => ['substituted', ...args]);
    const calls = [];
    const ports = {

        installChatRecovery: value => calls.push(['recovery', value]),
        installOpenAIContext: value => calls.push(['openai', value]),
        installPresetManagerContext: value => calls.push(['presets', value]),
        installPromptManagerDomain: (factory, substitute) => calls.push(['prompt', factory, substitute]),
        installToolBindingsServiceFactory: factory => calls.push(['tools', factory]),
        createPromptManagerDomain: () => 'prompt-domain',
        createToolBindingsService: () => 'tool-bindings',
        getAbortStatusCheck: () => 'abort',
        getMainApi: () => currentMainApi,
        getName1: () => 'User',
        getName2: () => 'Assistant',
        getExtensionPromptRoles: () => ['role'],
        getExtensionPromptTypes: () => ['type'],
        getSystemMessageTypes: () => ['system'],
        getExtensionPrompt,
        getExtensionPromptMaxDepth: (...args) => ['depth', ...args],
        getMediaDisplay: (...args) => ['display', ...args],
        getMediaIndex: (...args) => ['index', ...args],
        saveSettingsDebounced: (...args) => ['debounced', ...args],
        setOnlineStatus: (...args) => ['online', ...args],
        substituteParams,
        withGeneratingModel: (...args) => ['model', ...args],
        getCharacters: () => ['character'],
        getThisChid: () => 3,
        saveSettings: (...args) => ['saved', ...args],
    };
    installWorkspaceUiContexts(ports);

    expect(calls.map(([kind]) => kind)).toEqual([
        'recovery', 'openai', 'presets', 'prompt', 'tools',
    ]);
    expect(calls[0][1]).toBeUndefined();

    const openai = calls[1][1];
    expect(openai.abortStatusCheck).toBe('abort');
    expect(openai.main_api).toBe('openai');
    currentMainApi = 'changed';
    expect(openai.main_api).toBe('changed');
    expect(openai.name1).toBe('User');
    expect(openai.name2).toBe('Assistant');
    expect(openai.extension_prompt_roles).toEqual(['role']);
    expect(openai.extension_prompt_types).toEqual(['type']);
    expect(openai.system_message_types).toEqual(['system']);
    expect(openai.getExtensionPrompt('prompt')).toEqual(['extension', 'prompt']);
    expect(getExtensionPrompt).toHaveBeenCalledWith('prompt');
    expect(openai.getExtensionPromptMaxDepth(1)).toEqual(['depth', 1]);
    expect(openai.getMediaDisplay('media')).toEqual(['display', 'media']);
    expect(openai.getMediaIndex(2)).toEqual(['index', 2]);
    expect(openai.saveSettingsDebounced('settings')).toEqual(['debounced', 'settings']);
    expect(openai.setOnlineStatus('online')).toEqual(['online', 'online']);
    expect(openai.substituteParams('macro')).toEqual(['substituted', 'macro']);
    expect(substituteParams).toHaveBeenCalledWith('macro');
    expect(openai.withGeneratingModel('model')).toEqual(['model', 'model']);

    const presets = calls[2][1];
    expect(presets.main_api).toBe('changed');
    expect(presets.characters).toEqual(['character']);
    expect(presets.this_chid).toBe(3);
    expect(presets.saveSettings('settings')).toEqual(['saved', 'settings']);

    expect(calls[3][1]).toBe(ports.createPromptManagerDomain);
    expect(calls[3][2]('prompt')).toEqual(['substituted', 'prompt']);
    expect(calls[4][1]).toBe(ports.createToolBindingsService);
});
