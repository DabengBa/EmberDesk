import { useState } from 'react';
import { translate } from '../../lib/i18n/index.ts';
import { connectProvider, ProviderConnectionError, testProviderConnection } from '@/lib/provider-connection-service';
import type { RuntimePort } from '@/lib/settings/runtime-port';

/** Translates a UI string; the key doubles as the English source text. */
const t = (key: string) => translate(key, null);

export function useSettingsProviderActions(ports: {
    runtime: RuntimePort | undefined;
    settingsForm: { state: { isPristine?: boolean; values: { providers: { customUrl: string; openaiModel: string } } } };
    currentSecretKey: string;
    secretsData: Record<string, any> | undefined;
    ensureCsrfToken: () => Promise<string>;
    providerActionBusyRef: { current: boolean };
    providerSecretActionBusyRef: { current: boolean };
    setPageError: (message: string) => void;
    setSaveStatus: (status: { kind: 'success' | 'info'; message: string } | null) => void;
}) {
    const {
        runtime, settingsForm, currentSecretKey, secretsData, ensureCsrfToken,
        providerActionBusyRef, providerSecretActionBusyRef, setPageError, setSaveStatus,
    } = ports;
    const [providerStatus, setProviderStatus] = useState('no_connection');
    const [providerActionBusy, setProviderActionBusy] = useState<'connect' | 'test' | null>(null);
    const providerStatusLabel = t(providerStatus === 'online' ? 'Connected' : providerStatus === 'error' ? 'Connection failed' : 'Not connected');
    const canRunProviderActions = !runtime || Boolean(
        runtime.commands && typeof runtime.commands.connectProvider === 'function'
        && typeof runtime.commands.testProviderConnection === 'function',
    );

    async function handleProviderAction(kind: 'connect' | 'test') {
        if (providerActionBusyRef.current || providerSecretActionBusyRef.current) return;
        const command = kind === 'connect' ? runtime?.commands.connectProvider : runtime?.commands.testProviderConnection;
        if (runtime && typeof command !== 'function') return;
        const values = settingsForm.state.values.providers;
        const input = {
            customUrl: values.customUrl,
            openaiModel: values.openaiModel,
            hasSavedSecret: Boolean(currentSecretKey && secretsData?.[currentSecretKey]),
        };
        const isCurrentDraft = () => {
            const current = settingsForm.state.values.providers;
            return current.customUrl === input.customUrl && current.openaiModel === input.openaiModel;
        };
        providerActionBusyRef.current = true;
        setProviderActionBusy(kind);
        setPageError('');
        setSaveStatus(null);
        try {
            const dependencies = {
                fetch,
                requestHeaders: async () => ({
                    'Content-Type': 'application/json',
                    'X-CSRF-Token': await ensureCsrfToken(),
                }),
            };
            const result = runtime && command
                ? await command(input)
                : await (kind === 'connect' ? connectProvider(input, dependencies) : testProviderConnection(input, dependencies));
            if (!isCurrentDraft()) return;
            if (kind === 'connect') setProviderStatus(result.status);
            const baseMessage = kind === 'test' ? t('Received a reply from the API.')
                : result.models === null ? t('Connected.')
                    : translate('Connected. The endpoint returned ${0} models.', null).replace('${0}', String(result.models.length));
            const draftHint = settingsForm.state.isPristine === false
                ? ` ${t('Save changes to apply this connection.')}`
                : '';
            setSaveStatus({
                kind: 'info',
                message: `${baseMessage}${draftHint}`,
            });
        } catch (error) {
            if (!isCurrentDraft()) return;
            if (kind === 'connect') setProviderStatus('error');
            setPageError(error instanceof ProviderConnectionError ? t(error.message) : t('Provider action failed.'));
        } finally {
            providerActionBusyRef.current = false;
            setProviderActionBusy(null);
        }
    }

    return { providerStatus, setProviderStatus, providerStatusLabel, providerActionBusy, canRunProviderActions, handleProviderAction };
}
