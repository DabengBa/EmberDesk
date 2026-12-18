import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { translate } from '../../lib/i18n/index.ts';
import {
    clearProviderSecretField,
    getUnifiedKeyFieldState,
    saveProviderSecretField,
} from '../../../public/scripts/provider-secret-field-state.js';
import { MessageError, readJsonObject } from './SettingsSurfaceHelpers';

/** Translates a UI string; the key doubles as the English source text. */
const t = (key: string) => translate(key, null);

type ProviderSecretOptions = { key: string; value: string; mode: 'save' | 'clear' };

async function runProviderSecretMutation(options: ProviderSecretOptions, ensureCsrfToken: () => Promise<string>) {
    if (options.mode === 'save') {
        const result = await saveProviderSecretField({
            key: options.key,
            value: options.value,
            writeSecret: async (key: string, value: string) => {
                const csrfToken = await ensureCsrfToken();
                const response = await fetch('/api/secrets/write', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-CSRF-Token': csrfToken,
                    },
                    body: JSON.stringify({
                        key,
                        value,
                        label: 'React Settings',
                    }),
                });

                if (!response.ok) {
                    return null;
                }

                const data = await readJsonObject(response);
                return typeof data.id === 'string' ? data.id : null;
            },
        });

        if (result.status === 'failed') {
            throw new MessageError(t('Provider API key could not be saved.'));
        }

        if (result.status === 'empty') {
            throw new MessageError(t('Enter an API key before saving.'));
        }

        return result;
    }

    return clearProviderSecretField({
        key: options.key,
        deleteSecret: async (key: string) => {
            const csrfToken = await ensureCsrfToken();
            const response = await fetch('/api/secrets/delete', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRF-Token': csrfToken,
                },
                body: JSON.stringify({ key }),
            });

            if (!response.ok) {
                throw new MessageError(t('Provider API key could not be cleared.'));
            }
        },
    });
}

export function useProviderSecretActions(ports: {
    providerSource: 'openai';
    currentSecretKey: string;
    secretsData: Record<string, any> | undefined;
    ensureCsrfToken: () => Promise<string>;
    refetchSecrets: () => Promise<unknown>;
    providerActionBusyRef: { current: boolean };
    providerSecretActionBusyRef: { current: boolean };
    setProviderStatus: (status: string) => void;
    setPageError: (message: string) => void;
    setSaveStatus: (status: { kind: 'success' | 'info'; message: string } | null) => void;
}) {
    const {
        providerSource, currentSecretKey, secretsData, ensureCsrfToken, refetchSecrets,
        providerActionBusyRef, providerSecretActionBusyRef, setProviderStatus, setPageError, setSaveStatus,
    } = ports;
    const [providerSecretInput, setProviderSecretInput] = useState('');
    const [providerSecretActionBusy, setProviderSecretActionBusy] = useState(false);

    const providerSecrets = secretsData?.[currentSecretKey];
    const activeSecret = Array.isArray(providerSecrets) ? providerSecrets.find(secret => secret.active) : undefined;

    const unifiedKeyFieldState = getUnifiedKeyFieldState({
        source: providerSource,
        secretKey: currentSecretKey,
        secretState: secretsData,
        chatCompletionSources: {
            OPENAI: 'openai',
        },
    });

    const providerSecretMutation = useMutation({
        mutationFn: (options: ProviderSecretOptions) => runProviderSecretMutation(options, ensureCsrfToken),
        retry: false,
    });

    async function handleProviderSecretAction(options: {
        key: string;
        mode: 'save' | 'clear';
        value: string;
        successMessage: string;
        clearInput: () => void;
    }) {
        if (providerActionBusyRef.current || providerSecretActionBusyRef.current) return;
        providerSecretActionBusyRef.current = true;
        setProviderSecretActionBusy(true);
        setPageError('');
        setSaveStatus(null);

        try {
            const result = await providerSecretMutation.mutateAsync({
                key: options.key,
                mode: options.mode,
                value: options.value,
            });

            setProviderStatus('no_connection');
            await refetchSecrets();
            if (result.shouldClearInput) {
                options.clearInput();
            }
            setSaveStatus({ kind: 'info', message: options.successMessage });
        } catch (error) {
            setPageError(error instanceof Error ? error.message : String(error));
        } finally {
            providerSecretActionBusyRef.current = false;
            setProviderSecretActionBusy(false);
        }
    }

    return {
        providerSecretInput,
        setProviderSecretInput,
        providerSecretActionBusy,
        activeSecret,
        unifiedKeyPlaceholder: unifiedKeyFieldState.placeholder,
        handleProviderSecretAction,
    };
}
