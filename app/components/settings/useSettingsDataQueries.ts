import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { translate } from '../../lib/i18n/index.ts';
import { MessageError, readJsonObject } from './SettingsSurfaceHelpers';

/** Translates a UI string; the key doubles as the English source text. */
const t = (key: string) => translate(key, null);

export function useSettingsDataQueries(ensureCsrfToken: () => Promise<string>) {
    const settingsQuery = useQuery({
        queryKey: ['settings', 'page'],
        queryFn: async ({ signal }) => {
            let csrfToken: string;
            try {
                csrfToken = await ensureCsrfToken();
            } catch (error) {
                if (signal.aborted) throw signal.reason ?? error;
                throw error;
            }
            signal.throwIfAborted();
            const response = await fetch('/api/settings/get', {
                method: 'POST',
                signal,
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRF-Token': csrfToken,
                },
                body: '{}',
            });

            if (!response.ok) {
                throw new MessageError(t('Could not load settings.'));
            }

            return readJsonObject(response, signal);
        },
        retry: false,
    });

    const secretsQuery = useQuery({
        queryKey: ['settings', 'provider-secrets'],
        queryFn: async ({ signal }) => {
            let csrfToken: string;
            try {
                csrfToken = await ensureCsrfToken();
            } catch (error) {
                if (signal.aborted) throw signal.reason ?? error;
                throw error;
            }
            signal.throwIfAborted();
            const response = await fetch('/api/secrets/read', {
                method: 'POST',
                signal,
                headers: {
                    'X-CSRF-Token': csrfToken,
                },
            });

            if (!response.ok) {
                throw new MessageError(t('Could not read the provider secret status.'));
            }

            return readJsonObject(response, signal);
        },
        retry: false,
    });

    return { settingsQuery, secretsQuery };
}

export function useSettingsPayloadSummary(settingsData: Record<string, any> | undefined) {
    return useMemo(() => {
        if (!settingsData) {
            return [];
        }

        return [
            { label: t('OpenAI presets'), value: Array.isArray(settingsData.openai_setting_names) ? settingsData.openai_setting_names.length : 0 },
        ];
    }, [settingsData]);
}
