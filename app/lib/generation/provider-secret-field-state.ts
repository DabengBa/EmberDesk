import { hasFallbackProviderSettings } from './facade.ts';

export function getFallbackProviderStatus(settings: any) {
    return hasFallbackProviderSettings(settings)
        ? { state: 'ready', text: 'Ready', ready: true }
        : { state: 'disabled', text: 'Disabled', ready: false };
}

export function resolveProviderSecretKeyForSettings({ secretKey }: any) {
    return secretKey;
}

export function getUnifiedKeyFieldState({
    source,
    secretKey,
    secretState,
    chatCompletionSources,
}: Record<string, any>) {
    if (secretKey && secretState?.[secretKey]) {
        const label = Array.isArray(secretState[secretKey])
            ? (secretState[secretKey].find(secret => secret.active)?.label || '')
            : '';
        return {
            placeholder: label ? `Saved (${label})` : 'Saved',
            value: '',
        };
    }

    const placeholders = {
        [chatCompletionSources.OPENAI]: 'sk-...',
    };

    return {
        placeholder: placeholders[source] || 'Enter API key',
        value: '',
    };
}

export async function saveProviderSecretField({ key, value, writeSecret }: any) {
    const trimmedValue = String(value ?? '').trim();
    if (!trimmedValue) {
        return { status: 'empty', id: null, shouldClearInput: false };
    }

    const id = await writeSecret(key, trimmedValue);
    if (!id) {
        return { status: 'failed', id: null, shouldClearInput: false };
    }

    return { status: 'saved', id, shouldClearInput: true };
}

export async function clearProviderSecretField({ key, deleteSecret }: any) {
    await deleteSecret(key);
    return { status: 'cleared', shouldClearInput: true };
}

export function toggleSecretInputMask(inputElement: any, triggerElement: any) {
    inputElement?.classList.toggle('api-key-masked');
    triggerElement?.classList.toggle('fa-eye-slash');
    triggerElement?.classList.toggle('fa-eye');
}
