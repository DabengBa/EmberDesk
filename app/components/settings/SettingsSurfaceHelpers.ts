import { translate } from '../../lib/i18n/index.ts';
import { createSettingsWriteOwner } from '@/lib/settings-write-owner';
import { settingsTabDefinitions } from '@/lib/settings-helpers.js';
import { useQuery } from '@tanstack/react-query';
import type { z } from 'zod';

/** Translates a UI string; the key doubles as the English source text. */
const t = (key: string) => translate(key, null);

export const standaloneSettingsWriteOwner = createSettingsWriteOwner();

function conflictTokenLabel(path: string[]) {
    if (path[0] !== 'oai_settings') return undefined;
    if (path[1] === 'openai_max_tokens') return 'Max Response';
    if (path[1] === 'openai_max_context') return 'Context';
    return undefined;
}

export function conflictLabel(path: string[]) {
    const tokenLabel = conflictTokenLabel(path);
    if (tokenLabel) return t(tokenLabel);
    if (path[0] === 'oai_settings' && path[1] === 'openai_model') return t('Model');
    if (path[0] === 'oai_settings' && path[1] === 'fallback_provider_model') return t('Background model');
    return path.join(' / ');
}

export function conflictValue(path: string[], value: unknown) {
    if (value === undefined) return t('Not set');
    if (typeof value === 'number' && conflictTokenLabel(path)) return `${value / 1000}k`;
    if (typeof value === 'string' && value !== '') return value;
    return JSON.stringify(value);
}

export class MessageError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'MessageError';
    }
}

export function getSchemaErrorMessage(schema: z.ZodTypeAny, values: unknown) {
    const parsed = schema.safeParse(values);
    if (parsed.success) {
        return t('Settings could not be saved.');
    }

    const flattenedErrors = Object.values(parsed.error.flatten().fieldErrors)
        .flat()
        .filter((message): message is string => typeof message === 'string' && message.length > 0);

    return flattenedErrors[0] ?? parsed.error.issues[0]?.message ?? t('Settings could not be saved.');
}

export async function readJsonObject(response: Response, signal?: AbortSignal) {
    const data = await response.json().catch((error: unknown) => {
        if (signal?.aborted) throw signal.reason ?? error;
        return {};
    });
    return typeof data === 'object' && data !== null ? data as Record<string, any> : {};
}

export const SETTINGS_ACTIVE_TAB_KEY = 'emberdesk-settings-active-tab';

export const settingsSections = [
    ['service', 'Service'],
    ['memory', 'Chat memory'],
    ['rendering', 'Message rendering controls'],
    ['interface', 'Interface'],
] as const;

function readStoredSettingsTab() {
    if (typeof window === 'undefined') {
        return null;
    }
    try {
        const stored = window.sessionStorage.getItem(SETTINGS_ACTIVE_TAB_KEY);
        return settingsTabDefinitions.some(tab => tab.id === stored) ? stored : null;
    } catch {
        return null;
    }
}

export function resolveInitialSettingsTab(initialTab?: string | null) {
    if (typeof initialTab === 'string' && settingsTabDefinitions.some(tab => tab.id === initialTab)) {
        return initialTab;
    }
    if (typeof window !== 'undefined') {
        const requestedTab = new URLSearchParams(window.location.search).get('tab');
        if (settingsTabDefinitions.some(tab => tab.id === requestedTab)) {
            return requestedTab as string;
        }
    }
    return readStoredSettingsTab() ?? settingsTabDefinitions[0].id;
}

export function useSettingsCsrfToken() {
    const csrfTokenQuery = useQuery({
        queryKey: ['settings', 'csrf-token'],
        queryFn: async ({ signal }) => {
            const response = await fetch('/csrf-token', { signal });
            if (!response.ok) {
                throw new MessageError(t('Could not obtain a CSRF token.'));
            }

            const data = await readJsonObject(response, signal);
            if (typeof data.token !== 'string' || data.token.length === 0) {
                throw new MessageError(t('Could not obtain a CSRF token.'));
            }

            return data.token;
        },
        retry: false,
        staleTime: Number.POSITIVE_INFINITY,
    });
    const {
        data: csrfToken,
        error: csrfTokenError,
        refetch: refetchCsrfToken,
    } = csrfTokenQuery;

    async function ensureCsrfToken() {
        if (typeof csrfToken === 'string' && csrfToken.length > 0) {
            return csrfToken;
        }

        const result = await refetchCsrfToken();
        if (typeof result.data === 'string' && result.data.length > 0) {
            return result.data;
        }

        throw result.error ?? csrfTokenError ?? new MessageError(t('Could not obtain a CSRF token.'));
    }

    return { ensureCsrfToken };
}
