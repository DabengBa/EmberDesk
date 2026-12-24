import { getRequestHeaders } from '../../request-context.ts';
import { SECRET_KEYS, secret_state, deleteSecret } from '../secrets.ts';
import { openAIContext, oai_settings } from './openai-context.ts';

export let model_list = [];

let providerConnectionService: any;

// The cached Vite bundle supplies the same TS implementation used by /settings.
export function installProviderConnectionService(service: any) {
    providerConnectionService ??= service;
}

function committedProviderInput() {
    return { customUrl: oai_settings.custom_url ?? '', openaiModel: oai_settings.openai_model ?? '', hasSavedSecret: Boolean((secret_state as Record<string, any>)[SECRET_KEYS.OPENAI]) };
}

function matchesCommittedProvider(input: any) {
    const current = committedProviderInput();
    return input.customUrl.trim() === current.customUrl.trim()
        && input.openaiModel.trim() === current.openaiModel.trim()
        && input.hasSavedSecret === current.hasSavedSecret;
}

async function runProviderAction(kind: any, input = committedProviderInput()) {
    if (!providerConnectionService) throw new Error('Provider service is not installed');
    const wasCommitted = matchesCommittedProvider(input);
    try {
        const result = await providerConnectionService[kind](input, {
            fetch, requestHeaders: getRequestHeaders, signal: openAIContext.abortStatusCheck.signal,
        });
        if (wasCommitted && matchesCommittedProvider(input)) {
            // Discovery must not silently replace the configured model.
            if (result.models) model_list = result.models;
            openAIContext.setOnlineStatus(result.status);
        }
        return result;
    } catch (error) {
        if (wasCommitted && matchesCommittedProvider(input)) {
            openAIContext.setOnlineStatus('no_connection');
        }
        throw error;
    }
}

export function connectProviderConnection(input?: any) {
    return runProviderAction('connectProvider', input);
}

export function testProviderConnection(input: any) {
    return runProviderAction('testProviderConnection', input);
}

export function reconnectOpenAi() {
    if (openAIContext.main_api == 'openai') {
        openAIContext.setOnlineStatus('no_connection');
        void (connectProviderConnection as (...a: any[]) => any)().catch((error: any) => console.warn('Provider reconnect failed:', error.message));
    }
}

export function initOpenAI() {
    // Retired provider contract: the fallback model reuses the primary key, so the
    // dedicated fallback secret must not linger. Lazy cleanup once per session.
    if ((secret_state as Record<string, any>).api_key_openai_fallback) {
        void (deleteSecret as (...a: any[]) => any)('api_key_openai_fallback');
    }
}
