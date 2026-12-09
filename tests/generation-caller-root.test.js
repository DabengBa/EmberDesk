import { expect, jest, test } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { buildRawGenerationPrompt, createGenerationCallerService } from '../app/lib/generation/caller.ts';
import { createGenerationRuntimeControls } from '../public/scripts/generation-shell-context.js';
import { createGenerationDispatch } from '../app/lib/generation/dispatch.js';
import { installGenerationCompatFacade, resetGenerationCompatFacadeForTests, Generate, generateQuietPrompt, generateRawData, generateRaw, stopGeneration } from '../app/compat/workspace-generation-compat.js';
import * as generation from '../app/compat/workspace-generation-compat.js';

const source = readFileSync(new URL('../app/lib/generation/runtime.js', import.meta.url), 'utf8');

function shellFixture() {
    const listeners = new Map();
    const state = {
        AbortController, console, buildRawGenerationPrompt, createGenerationCallerService,
        event_types: { GENERATION_STOPPED: 'stop', CHAT_COMPLETION_PROMPT_READY: 'prompt', CHAT_COMPLETION_SETTINGS_READY: 'settings' },
        eventSource: {
            on: (key, handler) => listeners.set(key, handler), once: (key, handler) => listeners.set(key, handler),
            removeListener: (key, handler) => { if (listeners.get(key) === handler) listeners.delete(key); },
            emit: jest.fn(async key => listeners.get(key)?.()),
        },
        main_api: 'openai', name2: 'Alice', oai_settings: { openai_max_tokens: 200 }, amount_gen: 80,
        getCurrentChatId: () => 'chat-a', substituteParams: text => text.replaceAll('{{char}}', 'Alice'),
        sendOpenAIRequest: jest.fn(async () => ({ text: 'reply' })),
        generationRuntimeControls: createGenerationRuntimeControls({ load: jest.fn(), readIdentity: jest.fn(), installAttempt: jest.fn() }),
        streamingProcessor: null, abortController: null,
        workspaceGeneration: { canStop: () => false, cancel: jest.fn() },
        mountReactMainChatMessageListPanel: jest.fn(),
    };
    const start = source.indexOf('const generationCaller = createGenerationCallerService({');
    const end = source.indexOf('const generationDispatch =', start);
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    const service = runInNewContext(`${source.slice(start, end)}; generationCaller;`, state);
    state.generationCaller = service;
    state.generationDispatch = createGenerationDispatch({ caller: service, workspace: state.workspaceGeneration });
    const wrappers = {};
    for (const name of ['createRawPrompt']) {
        const match = source.match(new RegExp(`export (?:async )?function ${name}\\([^\\n]*\\) \\{\\n[\\s\\S]*?\\n}`));
        expect(match).not.toBeNull();
        wrappers[name] = runInNewContext(`(${match[0].replace('export ', '')})`, state);
    }
    const facade = installGenerationCompatFacade(service, state.generationDispatch);
    Object.assign(wrappers, {
        Generate, generateQuietPrompt, generateRawData, generateRaw, stopGeneration,
    });
    expect(facade.Generate).not.toBe(Generate);
    expect(facade.generateQuietPrompt).not.toBe(generateQuietPrompt);
    expect(facade.generateRawData).not.toBe(generateRawData);
    expect(facade.generateRaw).not.toBe(generateRaw);
    expect(facade.stopGeneration).not.toBe(stopGeneration);
    return { state, service, wrappers, listeners };
}

function resetFacade() {
    resetGenerationCompatFacadeForTests();
}

test('composer submission shares a single in-flight guard and releases it after failure', async () => {
    resetFacade();
    const submit = jest.fn().mockRejectedValueOnce(new Error('send failed')).mockResolvedValueOnce(true);
    generation.installGenerationCompatFacade({}, { submitComposerMessage: submit }, { composerSnapshot: () => ({ value: 'draft' }) });
    const first = generation.sendTextareaMessage();
    await generation.sendTextareaMessage({ value: 'duplicate' });
    await expect(first).rejects.toThrow('send failed');
    await expect(generation.sendTextareaMessage({ value: 'retry' })).resolves.toBeUndefined();
    expect(submit.mock.calls).toEqual([[{ value: 'draft' }], [{ value: 'retry' }]]);
});

test('stop is a synchronous no-op before the workspace installs generation', () => {
    resetFacade();
    expect(stopGeneration()).toBe(false);
});

test('the production raw wrapper uses the single caller and live shell ports', async () => {
    const { state, wrappers, service, listeners } = shellFixture();
    state.name2 = 'Bob';
    state.getCurrentChatId = () => 'chat-b';
    await wrappers.generateRawData({ prompt: '{{char}}', responseLength: 12 });
    expect(state.sendOpenAIRequest).toHaveBeenCalledTimes(1);
    expect(state.sendOpenAIRequest.mock.calls[0][1]).toEqual([{ role: 'user', content: 'Alice' }]);
    expect(state.sendOpenAIRequest.mock.calls[0][3].trace).toEqual({ type: 'quiet', chatId: 'chat-b', charName: 'Bob' });
    expect(state.oai_settings.openai_max_tokens).toBe(200);
    expect(service.TempResponseLength.isCustomized()).toBe(false);
    expect(listeners.size).toBe(0);
});

test('the installed generation facade preserves dispatch and caller result shapes', async () => {
    const { wrappers } = shellFixture();
    await expect(wrappers.generateRawData({ prompt: 'raw' })).resolves.toMatchObject({ text: 'reply' });
});

test('the facade stop keeps the raw dispatch result instead of normalizing it', async () => {
    resetFacade();
    const { state, wrappers } = shellFixture();
    const workspacePromise = Promise.resolve('workspace');
    state.generationDispatch.stopGeneration = jest.fn(() => workspacePromise);
    expect(wrappers.stopGeneration()).toBe(workspacePromise);
    expect(state.generationDispatch.stopGeneration).toHaveBeenCalledTimes(1);
});

test('the production stop wrapper stays synchronous before a React bundle is available', () => {
    resetFacade();
    const { state, wrappers } = shellFixture();
    const controller = new AbortController();
    state.abortController = controller;
    state.hideStopButton = jest.fn();
    state.rememberMainChatStreamingTransportVisibleTerminal = jest.fn();
    expect(wrappers.stopGeneration()).toBe(true);
    expect(controller.signal.aborted).toBe(true);
    expect(state.mountReactMainChatMessageListPanel).toHaveBeenCalledTimes(1);
});

test('raw prompt construction preserves substitution, array identity and compatibility arguments', () => {
    const { wrappers } = shellFixture();
    const prompt = [{ role: 'user', content: '{{char}}' }];
    expect(wrappers.createRawPrompt(prompt, 'openai', true, true, ' system ', '{{char}}')).toBe(prompt);
    expect(prompt).toEqual([{ role: 'system', content: 'system' }, { role: 'user', content: 'Alice' }, { role: 'assistant', content: 'Alice' }]);
    expect(wrappers.createRawPrompt('  hello  ', 'openai')).toEqual([{ role: 'user', content: 'hello' }]);
    expect(() => wrappers.createRawPrompt([], 'openai')).toThrow('No messages provided');
});
