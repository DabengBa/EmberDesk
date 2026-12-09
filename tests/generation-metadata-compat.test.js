import { afterEach, expect, jest, test } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as generation from '../app/compat/workspace-generation-compat.js';

afterEach(() => generation.resetGenerationCompatFacadeForTests());

test('metadata preserves the preinstall fallback and forwards live context with aggregate argument semantics', () => {
    generation.resetGenerationCompatFacadeForTests();
    expect(generation.getGeneratingApi()).toBe('');
    expect(generation.getGeneratingModel()).toBe('');

    let api = 'openai';
    let model = 'preset';
    const getGeneratingApi = jest.fn(() => api);
    const getGeneratingModel = jest.fn((...args) => args.length ? args[0].model : model);
    generation.installGenerationCompatFacade({}, {}, { getGeneratingApi, getGeneratingModel });
    expect(generation.getGeneratingApi()).toBe('openai');
    expect(generation.getGeneratingModel()).toBe('preset');
    generation.getGeneratingModel(undefined);
    expect(getGeneratingModel.mock.calls[1]).toEqual([]);
    expect(generation.getGeneratingModel({ model: 'context' })).toBe('context');
    api = 'other';
    model = 'attempt';
    expect(generation.getGeneratingApi()).toBe('other');
    expect(generation.getGeneratingModel()).toBe('attempt');
});

test('facade installations without metadata ports retain empty fallback', () => {
    generation.resetGenerationCompatFacadeForTests();
    generation.installGenerationCompatFacade({}, {});
    expect(generation.getGeneratingApi()).toBe('');
    expect(generation.getGeneratingModel()).toBe('');
});

test('shell metadata callbacks preserve live provider and active attempt model', () => {
    const source = readFileSync(new URL('../app/lib/generation/runtime.js', import.meta.url), 'utf8');
    const start = source.indexOf('export function getGeneratingApi() {');
    const end = source.indexOf('export function setExternalAbortController', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const state = { main_api: 'openai', oai_settings: { chat_completion_source: 'openai' }, generatingAttemptModel: null, getChatCompletionModel: () => 'preset' };
    const callbacks = runInNewContext(`${source.slice(start, end).replaceAll('export function', 'function')}; ({ getGeneratingApi, getGeneratingModel })`, state);
    generation.resetGenerationCompatFacadeForTests();
    generation.installGenerationCompatFacade({}, {}, callbacks);
    expect(generation.getGeneratingApi()).toBe('openai');
    expect(generation.getGeneratingModel()).toBe('preset');
    state.oai_settings.chat_completion_source = 'custom';
    state.generatingAttemptModel = 'active-attempt';
    expect(generation.getGeneratingApi()).toBe('custom');
    expect(generation.getGeneratingModel({})).toBe('active-attempt');
    state.oai_settings.chat_completion_source = '';
    expect(generation.getGeneratingApi()).toBe('openai');
    state.main_api = 'other';
    expect(generation.getGeneratingApi()).toBe('other');
    expect(generation.getGeneratingModel()).toBe('');
});

test('native tool cards read metadata from the generation compatibility entry', () => {
    const source = readFileSync(new URL('../public/scripts/tool-calling.js', import.meta.url), 'utf8');
    expect(source).toContain('import { getGeneratingApi, getGeneratingModel } from \'/react/login/workspace/generation-compat.js\'');
    expect(source).toContain('api: getGeneratingApi()');
    expect(source).toContain('model: pipelineMeta ? null : getGeneratingModel()');
    expect(source).not.toMatch(/getWorkspaceGenerating(?:Api|Model)/);
});

