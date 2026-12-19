import { expect, vi, test } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createWorkspaceSettingsOwner } from '../app/compat/workspace-settings.ts';
import { changeMainApi } from '../app/lib/settings/connection.ts';
import { createGenerationParamsController } from '../app/lib/settings/generation-params.ts';

// The provider VM slices used here exercise the pure provider functions; the
// migrated state bindings below are supplied by the real app-side owner.
function stripExportBindings(source) {
    return source
        .replace(/^export\s*\{[^}]*\}\s*from\s*['"][^'"]+['"];?\s*$/gm, '')
        .replaceAll('export ', '');
}

function providerScope(extra = {}) {
    const owner = createWorkspaceSettingsOwner();
    return {
        scope: vm.createContext({
            ...extra,
            get main_api() { return owner.getMainApi(); },
            setMainApi: value => owner.setMainApi(value),
            structuredClone,
            AbortController,
        }),
        owner,
    };
}

test('provider owns the original defaults and live generation settings', () => {
    const source = readFileSync(new URL('../app/lib/generation/openai/openai-context.js', import.meta.url), 'utf8');
    const root = readFileSync(new URL('../app/lib/settings/runtime.js', import.meta.url), 'utf8');
    const start = source.indexOf('export let amount_gen');
    const end = source.indexOf('export function installOpenAIContext', start);
    expect(start).toBeGreaterThan(-1);
    const { scope, owner } = providerScope();
    vm.runInContext(stripExportBindings(source.slice(start, end)) + '\nglobalThis.api = { get amount() { return amount_gen; }, get context() { return max_context; }, get api() { return main_api; }, setAmountGen, setMaxContext, setMainApi };', scope);
    expect([scope.api.amount, scope.api.context, scope.api.api]).toEqual([80, 2048, undefined]);
    scope.api.setAmountGen(13);
    scope.api.setMaxContext(4096);
    scope.api.setMainApi('openai');
    expect([scope.api.amount, scope.api.context, scope.api.api]).toEqual([13, 4096, 'openai']);
    expect(owner.getMainApi()).toBe('openai');
    expect(root).toMatch(/import \{[\s\S]*?amount_gen,[\s\S]*?max_context,[\s\S]*?\} from '\.\.\/generation\/openai\/openai\.js';/);
    expect(root).toMatch(/import \{[\s\S]*?main_api,[\s\S]*?\} from '\.\.\/\.\.\/compat\/workspace-settings\.ts';/);
    expect(changeMainApi.toString()).toContain('ports.setMainApi(selectedVal)');
    expect(createGenerationParamsController.toString()).toContain('ports.setAmountGen(preset.genamt)');
    expect(createGenerationParamsController.toString()).toContain('ports.setMaxContext(preset.max_length)');

});

test('provider initialization does not bind retired preset textareas or Azure inputs', () => {
    const source = readFileSync(new URL('../app/lib/generation/openai/openai-connection.js', import.meta.url), 'utf8');
    const initialization = source.slice(source.indexOf('export function initOpenAI()'));
    expect(/\$\(['"]#azure_(?:base_url|deployment_name|api_version)['"]\)/.test(initialization)).toBe(false);
    expect(initialization).not.toContain('\'#openai_settings .autoSetHeight\'');
    const panel = readFileSync(new URL('../app/components/ai-config/AiConfigPanel.tsx', import.meta.url), 'utf8');
    expect(panel).not.toContain('<textarea');
    expect(panel).not.toContain('autoHeightText');
    expect(initialization).toContain('deleteSecret(\'api_key_openai_fallback\')');
});

test('retired provider feature flag elements are not written; capability APIs remain exported', () => {
    const source = readFileSync(new URL('../app/lib/generation/openai/openai-parameters.js', import.meta.url), 'utf8');
    expect(source.includes('element.dataset.ccToggle')).toBe(false);
    expect(source).toContain('export function isImageInliningSupported()');
    expect(source).toContain('export function isAudioInliningSupported()');
    expect(source).toContain('export function isVideoInliningSupported()');
});

test('the provider runtime uses the currently installed shell state, including a replaced abort controller', async () => {
    const contextSource = readFileSync(new URL('../app/lib/generation/openai/openai-context.js', import.meta.url), 'utf8');
    const connectionSource = readFileSync(new URL('../app/lib/generation/openai/openai-connection.js', import.meta.url), 'utf8');
    expect(/from\s+['"]\.\.\/script\.js['"]/.test(contextSource)).toBe(false);
    const contextStart = contextSource.indexOf('export let openAIContext;');
    const contextEnd = contextSource.indexOf('export const presetDialogs', contextStart);
    expect(contextStart).toBeGreaterThan(-1);
    const start = connectionSource.indexOf('let providerConnectionService;');
    const end = connectionSource.length;
    expect(start).toBeGreaterThan(-1);
    const { scope, owner } = providerScope({
        oai_settings: { custom_url: 'http://saved/v1', openai_model: 'saved', chat_completion_source: 'openai' },
        secret_state: {}, SECRET_KEYS: { OPENAI: 'openai' }, getRequestHeaders: () => ({}),
        fetch: vi.fn(), model_list: [], console,
    });
    vm.runInContext(stripExportBindings(contextSource.slice(contextStart, contextEnd))
        + stripExportBindings(connectionSource.slice(start, end))
        + '\nglobalThis.api = { installOpenAIContext, installProviderConnectionService, connectProviderConnection, reconnectOpenAi };', scope);
    const initialController = owner.getAbortStatusCheck();
    let mainApi = 'other';
    const setOnlineStatus = vi.fn();
    scope.api.installOpenAIContext({
        get abortStatusCheck() { return owner.getAbortStatusCheck(); },
        get main_api() { return mainApi; },
        setOnlineStatus,
    });
    const connectProvider = vi.fn().mockResolvedValue({ status: 'online', models: [] });
    scope.api.installProviderConnectionService({ connectProvider });
    await scope.api.connectProviderConnection();
    expect(connectProvider.mock.calls[0][1].signal).toBe(initialController.signal);
    owner.replaceStatusCheck('reconnect');
    expect(initialController.signal.aborted).toBe(true);
    const replacedController = owner.getAbortStatusCheck();
    await scope.api.connectProviderConnection();
    expect(connectProvider.mock.calls[1][1].signal).toBe(replacedController.signal);
    scope.api.reconnectOpenAi();
    expect(connectProvider).toHaveBeenCalledTimes(2);
    mainApi = 'openai';
    scope.api.reconnectOpenAi();
    expect(connectProvider).toHaveBeenCalledTimes(3);
});
