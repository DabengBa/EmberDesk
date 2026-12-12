import * as stylex from '@stylexjs/stylex';
import { useForm } from '@tanstack/react-form';

// Zod `z.coerce.*` fields widen the StandardSchema `input` to `unknown`, which TS 7
// strictly rejects against the form's number-typed default values. The runtime coercion
// is correct, so at the call site we bridge the schema into the validator slot. The
// package only exposes the async `FormValidateOrFn` (not the sync `FormValidateFn` the
// `validators` slot expects), hence the structural bridge.
type SettingsFormValidator = (props: { value: typeof defaultSettingsFormValues }) => any;
const toSettingsFormValidator = (schema: unknown): SettingsFormValidator => schema as SettingsFormValidator;
import { useMutation, useQuery } from '@tanstack/react-query';
import { startTransition, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { z } from 'zod';
import {
    clearProviderSecretField,
    getUnifiedKeyFieldState,
    saveProviderSecretField,
} from '../../../public/scripts/provider-secret-field-state.js';
import { SettingField } from '@/components/settings/SettingField';
import { SettingsSection } from '@/components/settings/SettingsSection';
import { settingsStyles } from '@/styles/settings-surface.styles';
import { settingsDrawerStyles } from '@/styles/workspace-panels.styles';
import { SettingsTabs } from '@/components/settings/SettingsTabs';
import { translate, useTranslated } from '@/compat/i18n.js';
import { readStoredUiLocale, setUiLocale, uiLocaleOptions } from '../../../public/scripts/ui-locale.js';
import type { RuntimePort, SettingsConflictChoice, SettingsConflictRow } from '@/compat/runtime-port';
import { equalSettingsValues, settingsChanges } from '../../../public/scripts/settings-document-changes.js';
import { withWorkspaceTabHeader } from '../../../public/scripts/workspace-realtime.js';
import { createSettingsWriteOwner } from '@/lib/settings-write-owner';
import { connectProvider, ProviderConnectionError, testProviderConnection } from '@/lib/provider-connection-service';
import {
    buildSettingsFormDefaults,
    buildSettingsSavePayload,
    defaultSettingsFormValues,
    getValueAtPath,
    parseSettingsPayload,
    providerSecretKeyBySource,
    rebaseChatCompletionSettings,
    settingsCoverage,
    settingsTabDefinitions,
    saveSettingsToRuntime,
    hasSettingsFormConflict,
} from '@/lib/settings-helpers.js';

const SAVE_STATUS_TIMEOUT_MS = 4000;
let standaloneSettingsWriteOwner: ReturnType<typeof createSettingsWriteOwner> | undefined;

/** Translates a UI string; the key doubles as the English source text. */
const t = (key: string) => translate(key, null);

function conflictTokenLabel(path: string[]) {
    if (path[0] !== 'oai_settings') return undefined;
    if (path[1] === 'openai_max_tokens') return 'Max Response';
    if (path[1] === 'openai_max_context') return 'Context';
    return undefined;
}

function conflictLabel(path: string[]) {
    const tokenLabel = conflictTokenLabel(path);
    if (tokenLabel) return t(tokenLabel);
    if (path[0] === 'oai_settings' && path[1] === 'openai_model') return t('Model');
    if (path[0] === 'oai_settings' && path[1] === 'fallback_provider_model') return t('Background model');
    return path.join(' / ');
}

function conflictValue(path: string[], value: unknown) {
    if (value === undefined) return t('Not set');
    if (typeof value === 'number' && conflictTokenLabel(path)) return `${value / 1000}k`;
    if (typeof value === 'string' && value !== '') return value;
    return JSON.stringify(value);
}

const settingsSchema = z.object({
    providers: z.object({
        openaiModel: z.string(),
        customUrl: z.string(),
        fallbackProviderModel: z.string(),
    }),
    memory: z.object({
        enabled: z.boolean(),
        keepTurns: z.number().int().min(1),
        role: z.enum(['system', 'user', 'assistant']),
        prompt: z.string(),
        wrap: z.string(),
        maxTokens: z.number().int().min(1),
    }),
    rendering: z.object({
        frontendFramesEnabled: z.boolean(),
        frontendFramesAutoTurns: z.number().int().min(1),
        frontendFramesDepth: z.number().int().min(0),
        frontendFramesDepthIgnoreHidden: z.boolean(),
        frontendFramesCollapseCodeBlock: z.enum(['all', 'none']),
        frontendFramesSkipHighlight: z.boolean(),

    }),
});

class MessageError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'MessageError';
    }
}

class SettingsRevisionConflictError extends MessageError {}

function getSchemaErrorMessage(schema: z.ZodTypeAny, values: unknown) {
    const parsed = schema.safeParse(values);
    if (parsed.success) {
        return t('Settings could not be saved.');
    }

    const flattenedErrors = Object.values(parsed.error.flatten().fieldErrors)
        .flat()
        .filter((message): message is string => typeof message === 'string' && message.length > 0);

    return flattenedErrors[0] ?? parsed.error.issues[0]?.message ?? t('Settings could not be saved.');
}

async function readJsonObject(response: Response) {
    const data = await response.json().catch(() => ({}));
    return typeof data === 'object' && data !== null ? data as Record<string, any> : {};
}

export type SettingsSurfaceVariant = 'page' | 'drawer';

export type SettingsSurfaceProps = {
    variant?: SettingsSurfaceVariant;
    initialTab?: string | null;
    onDirtyStateChange?: (dirty: boolean) => void;
    runtime?: RuntimePort;
};

const SETTINGS_ACTIVE_TAB_KEY = 'emberdesk-settings-active-tab';
const settingsSections = [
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

function resolveInitialSettingsTab(initialTab?: string | null) {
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

export function SettingsSurface({
    variant = 'page',
    initialTab = null,
    onDirtyStateChange,
    runtime,
}: SettingsSurfaceProps) {
    useTranslated('');
    const writeOwner = useMemo(() => runtime?.getSettingsWriteOwner?.()
        ?? (standaloneSettingsWriteOwner ??= createSettingsWriteOwner()), [runtime]);
    const isCompact = variant === 'drawer';
    const scrollPaneRef = useRef<HTMLDivElement>(null);
    const [activeTab, setActiveTab] = useState(() => resolveInitialSettingsTab(initialTab));
    const [isSettingsFormLoaded, setIsSettingsFormLoaded] = useState(false);
    const [pageError, setPageError] = useState('');
    const [saveStatus, setSaveStatus] = useState<{ kind: 'success' | 'info'; message: string } | null>(null);
    const [hasRevisionConflict, setHasRevisionConflict] = useState(false);
    const [hasRuntimeConflict, setHasRuntimeConflict] = useState(() => runtime?.hasSettingsConflict?.() ?? false);
    const [conflictRows, setConflictRows] = useState<SettingsConflictRow[]>(() => runtime?.getSettingsConflictRows?.() ?? []);
    const [conflictChoices, setConflictChoices] = useState<SettingsConflictChoice[]>([]);
    const [resolvingConflict, setResolvingConflict] = useState(false);
    const [resolutionStatus, setResolutionStatus] = useState<'error' | 'changed' | null>(null);
    useEffect(() => {
        const update = () => {
            const rows = runtime?.getSettingsConflictRows?.() ?? [];
            setHasRuntimeConflict(runtime?.hasSettingsConflict?.() ?? false);
            if (!runtime?.hasSettingsConflict?.()) setResolutionStatus(null);
            setConflictRows(rows);
            setConflictChoices(current => current.filter(choice => rows.some(row => row.id === choice.id
                && equalSettingsValues(row.mine, choice.mine) && equalSettingsValues(row.saved, choice.saved))));
        };
        window.addEventListener('emberdesk:runtime-settings-conflict', update);
        update();
        return () => window.removeEventListener('emberdesk:runtime-settings-conflict', update);
    }, [runtime]);
    const [showDiagnostics, setShowDiagnostics] = useState(false);
    const [providerSecretInput, setProviderSecretInput] = useState('');
    const [providerActionBusy, setProviderActionBusy] = useState<'connect' | 'test' | null>(null);
    const providerActionBusyRef = useRef(false);
    const [providerSecretActionBusy, setProviderSecretActionBusy] = useState(false);
    const providerSecretActionBusyRef = useRef(false);
    const [uiLocale] = useState(() => readStoredUiLocale());

    // Subscribe once for every string in this tree: the standalone bundle and
    // the workspace drawer can both render before locale data lands, so the
    // surface re-renders when it arrives instead of freezing the first locale.
    const [, bumpLocale] = useReducer(value => value + 1, 0);
    useEffect(() => {
        const handler = () => bumpLocale();
        document.addEventListener('i18n:applied', handler);
        return () => document.removeEventListener('i18n:applied', handler);
    }, []);

    const [providerStatus, setProviderStatus] = useState('no_connection');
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
            setSaveStatus({
                kind: 'info',
                message: kind === 'test' ? t('Received a reply from the API.')
                    : result.models === null ? t('Connected.')
                        : translate('Connected. The endpoint returned ${0} models.', null).replace('${0}', String(result.models.length)),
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

    const openSettingsTab = useCallback((tabId: string) => {
        if (settingsTabDefinitions.some(tab => tab.id === tabId)) {
            try {
                window.sessionStorage.setItem(SETTINGS_ACTIVE_TAB_KEY, tabId);
            } catch {
                // sessionStorage may be unavailable in private contexts
            }
        }
        // Dense tab bodies are non-urgent; leave the shell responsive while they mount.
        startTransition(() => {
            setActiveTab(current => (current === tabId ? current : tabId));
        });
    }, []);

    useEffect(() => {
        if (!isCompact) {
            return;
        }
        openSettingsTab(resolveInitialSettingsTab(initialTab));
    }, [initialTab, isCompact, openSettingsTab]);

    const csrfTokenQuery = useQuery({
        queryKey: ['settings', 'csrf-token'],
        queryFn: async () => {
            const response = await fetch('/csrf-token');
            if (!response.ok) {
                throw new MessageError(t('Could not obtain a CSRF token.'));
            }

            const data = await readJsonObject(response);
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

    const settingsQuery = useQuery({
        queryKey: ['settings', 'page'],
        queryFn: async () => {
            const csrfToken = await ensureCsrfToken();
            const response = await fetch('/api/settings/get', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRF-Token': csrfToken,
                },
                body: '{}',
            });

            if (!response.ok) {
                throw new MessageError(t('Could not load settings.'));
            }

            return readJsonObject(response);
        },
        retry: false,
    });
    const {
        data: settingsData,
        error: settingsQueryError,
        refetch: refetchSettings,
    } = settingsQuery;

    const secretsQuery = useQuery({
        queryKey: ['settings', 'provider-secrets'],
        queryFn: async () => {
            const csrfToken = await ensureCsrfToken();
            const response = await fetch('/api/secrets/read', {
                method: 'POST',
                headers: {
                    'X-CSRF-Token': csrfToken,
                },
            });

            if (!response.ok) {
                throw new MessageError(t('Could not read the provider secret status.'));
            }

            return readJsonObject(response);
        },
        retry: false,
    });
    const {
        data: secretsData,
        error: secretsQueryError,
        refetch: refetchSecrets,
    } = secretsQuery;

    const parsedPayload = useMemo(
        () => (settingsData ? parseSettingsPayload(settingsData) : null),
        [settingsData],
    );
    const displayedPayload = useRef<Pick<NonNullable<typeof parsedPayload>, 'settings' | 'settingsRevision'> | null>(null);

    const settingsForm = useForm({
        canSubmitWhenInvalid: true,
        defaultValues: defaultSettingsFormValues,
        validators: {
            onChange: toSettingsFormValidator(settingsSchema),
            onSubmit: toSettingsFormValidator(settingsSchema),
        },
        onSubmitInvalid: ({ value }) => {
            setSaveStatus(null);
            setPageError(getSchemaErrorMessage(settingsSchema, value));
        },
        onSubmit: async ({ value }) => {
            if (!displayedPayload.current) {
                setPageError(t('Settings have not finished loading.'));
                return;
            }

            if (hasRevisionConflict) {
                return;
            }

            setPageError('');
            setSaveStatus(null);

            try {
                const committed = await saveMutation.mutateAsync(value);
                // Saved values become the new baseline; without this the form
                // stays dirty and the close path wrongly prompts for unsaved
                // changes.
                displayedPayload.current = committed;
                settingsForm.reset(buildSettingsFormDefaults(committed.settings));
            } catch (error) {
                setSaveStatus(null);
                if (!(error instanceof SettingsRevisionConflictError)) {
                    setPageError(error instanceof Error ? error.message : String(error));
                }
            }
        },
    });


    const saveMutation = useMutation({
        mutationFn: async (values: typeof defaultSettingsFormValues) => {
            const parsedPayload = displayedPayload.current;
            if (!parsedPayload) {
                throw new MessageError(t('Settings have not finished loading.'));
            }
            if (runtime?.hasSettingsConflict?.()) {
                throw new MessageError(t('Choose which settings values to keep before saving.'));
            }

            const csrfToken = await ensureCsrfToken();
            const { savedPayload, revision } = await writeOwner.runWrite(async () => {
                const baselineFormValues = buildSettingsFormDefaults(parsedPayload.settings);
                const runtimeBaseline = runtime?.getSettingsSnapshot();
                const buildPayload = (base: typeof parsedPayload.settings, revision: typeof parsedPayload.settingsRevision) =>
                    buildSettingsSavePayload(base, values, {
                        settingsRevision: revision,
                        baselineFormValues,
                    });
                const payload = buildPayload(parsedPayload.settings, parsedPayload.settingsRevision);
                const editedPaths: string[][] = settingsChanges(parsedPayload.settings, payload).map(change => change.path);
                const postSettings = (nextPayload: typeof payload) => {
                    if (runtime?.hasSettingsConflict?.()) {
                        throw new MessageError(t('Choose which settings values to keep before saving.'));
                    }
                    return fetch('/api/settings/save', {
                        method: 'POST',
                        headers: withWorkspaceTabHeader({
                            'Content-Type': 'application/json',
                            'X-CSRF-Token': csrfToken,
                        }),
                        body: JSON.stringify(nextPayload),
                    });
                };
                const { response, payload: savedPayload } = await writeOwner.saveForm({
                    payload,
                    post: postSettings,
                    rebase: async () => {
                        const refreshed = await refetchSettings();
                        if (refreshed.data) {
                            const refreshedPayload = parseSettingsPayload(refreshed.data);
                            return writeOwner.rebaseForm({
                                base: parsedPayload.settings,
                                local: payload,
                                remote: refreshedPayload.settings,
                                values,
                                baseline: baselineFormValues,
                                revision: refreshedPayload.settingsRevision,
                                provider: document => getValueAtPath(document, 'oai_settings') ?? {},
                                rebaseProvider: rebaseChatCompletionSettings,
                                formDefaults: buildSettingsFormDefaults,
                                formConflict: hasSettingsFormConflict,
                                buildPayload: buildSettingsSavePayload,
                            });
                        }
                        return null;
                    },
                });

                if (!response.ok) {
                    if (response.status === 409) {
                        setHasRevisionConflict(true);
                        throw new SettingsRevisionConflictError(t('Settings were updated in another session; the local draft is still kept. Reload the current settings, merge, and save again.'));
                    }
                    throw new MessageError(t('Settings could not be saved.'));
                }

                const result = await response.clone().json().catch(() => null);
                const revision = Number.isSafeInteger(result?.settings_revision) ? result.settings_revision : undefined;
                await saveSettingsToRuntime(savedPayload, runtime, runtimeBaseline, revision, editedPaths);
                return { savedPayload, revision };
            });
            await refetchSettings();
            setHasRevisionConflict(false);
            setSaveStatus({ kind: 'success', message: t('Saved') });
            try {
                window.sessionStorage.setItem('emberdesk-settings-saved-at', String(Date.now()));
                window.sessionStorage.setItem('emberdesk-settings-revision', String(revision ?? ''));
            } catch {
                // sessionStorage may be unavailable in private contexts
            }
            return { settings: savedPayload, settingsRevision: revision ?? null };
        },
        retry: false,
    });

    const providerSource = 'openai' as const;
    const currentSecretKey = providerSecretKeyBySource[providerSource];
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
        mutationFn: async (options: { key: string; value: string; mode: 'save' | 'clear' }) => {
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
        },
        retry: false,
    });

    useEffect(() => {
        if (!parsedPayload || hasRevisionConflict) {
            return;
        }

        if (!settingsForm.state.isPristine) {
            // A background refetch must not clobber an in-progress draft. A
            // dirty form is by definition already loaded, so no state update.
            return;
        }

        const nextDefaults = buildSettingsFormDefaults(parsedPayload.settings);
        displayedPayload.current = parsedPayload;
        settingsForm.reset(nextDefaults, { keepDefaultValues: true });
        setPageError('');
        setIsSettingsFormLoaded(true);
    }, [hasRevisionConflict, parsedPayload, settingsForm]);

    const isSettingsFormReady = isSettingsFormLoaded && parsedPayload !== null;


    useEffect(() => {
        if (!saveStatus) {
            return;
        }

        const timeoutId = window.setTimeout(() => {
            setSaveStatus(null);
        }, SAVE_STATUS_TIMEOUT_MS);

        return () => window.clearTimeout(timeoutId);
    }, [saveStatus]);

    const payloadSummary = useMemo(() => {
        if (!settingsData) {
            return [];
        }

        return [
            { label: t('OpenAI presets'), value: Array.isArray(settingsData.openai_setting_names) ? settingsData.openai_setting_names.length : 0 },
        ];
    }, [settingsData]);

    const isBusy = saveMutation.isPending || secretsQuery.isPending || providerSecretActionBusy;
    const hasPendingSecretInput = providerSecretInput.trim().length > 0;
    const hasUnsavedChanges = !settingsForm.state.isPristine || hasPendingSecretInput;

    useEffect(() => {
        onDirtyStateChange?.(hasUnsavedChanges);
        return () => onDirtyStateChange?.(false);
    }, [hasUnsavedChanges, onDirtyStateChange]);

    useEffect(() => {
        if (variant !== 'drawer') return;
        const discardDraft = () => {
            if (parsedPayload) {
                displayedPayload.current = parsedPayload;
                settingsForm.reset(buildSettingsFormDefaults(parsedPayload.settings), { keepDefaultValues: true });
            }
            setProviderSecretInput('');
            setHasRevisionConflict(false);
            setProviderStatus('no_connection');
            setSaveStatus(null);
            setPageError('');
            saveMutation.reset();
            onDirtyStateChange?.(false);
        };
        window.addEventListener('emberdesk:discard-settings-draft', discardDraft);
        return () => window.removeEventListener('emberdesk:discard-settings-draft', discardDraft);
    }, [variant, parsedPayload, settingsForm, saveMutation, onDirtyStateChange]);

    function clearTransientState() {
        saveMutation.reset();
        setProviderStatus('no_connection');
        setSaveStatus(null);
        setPageError('');
    }

    async function reloadCurrentSettings() {
        setPageError('');
        setSaveStatus(null);
        saveMutation.reset();

        const result = await refetchSettings();
        if (result.error || !result.data) {
            setPageError(result.error instanceof Error ? result.error.message : t('Could not reload the current settings.'));
            return;
        }

        const refreshedPayload = parseSettingsPayload(result.data);
        displayedPayload.current = refreshedPayload;
        settingsForm.reset(buildSettingsFormDefaults(refreshedPayload.settings), { keepDefaultValues: true });
        setHasRevisionConflict(false);
    }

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

    return (
        <main
            className={`settings-page ${stylex.props(settingsStyles.page, isCompact && settingsStyles.pageOverlay, isCompact && settingsDrawerStyles.settingsPage).className ?? ''}`}
            data-settings-surface={variant}
            data-doc-id="page.settings"
        >
            <div {...stylex.props(settingsStyles.layout, isCompact && settingsStyles.layoutOverlay)}>
                <section {...stylex.props(settingsStyles.mainPanel, isCompact && settingsStyles.mainPanelOverlay)}>
                    {isCompact ? null : (
                    <header {...stylex.props(settingsStyles.pageHeader)}>
                        <div {...stylex.props(settingsStyles.pageHeaderRow)}>
                            <div>
                                <h1 {...stylex.props(settingsStyles.pageTitle)}>{t('Settings')}</h1>
                            </div>
                            <div {...stylex.props(settingsStyles.headerActions)}>
                                <button
                                    type="button"
                                    {...stylex.props(settingsStyles.button, settingsStyles.buttonSecondary)}
                                    aria-expanded={showDiagnostics}
                                    aria-controls="settings-diagnostics"
                                    onClick={() => setShowDiagnostics(value => !value)}
                                >
                                    {t('Diagnostics')}
                                </button>
                                <a
                                    {...stylex.props(settingsStyles.button, settingsStyles.buttonSecondary, settingsStyles.workspaceLink)}
                                    className={`settings-workspace-link ${stylex.props(settingsStyles.button, settingsStyles.buttonSecondary, settingsStyles.workspaceLink).className ?? ''}`}
                                    href="/"
                                    data-doc-id="page.chat_workspace"
                                >
                                    {t('Back to workspace')}
                                </a>
                            </div>
                        </div>
                    </header>
                    )}

                    <SettingsTabs
                        tabs={settingsTabDefinitions}
                        activeTab={activeTab}
                        onChange={openSettingsTab}
                        showDescription={!isCompact}
                    />

                    {isCompact && isSettingsFormReady && <nav aria-label={t('Settings sections')} {...stylex.props(settingsStyles.sectionNav)}>
                        {settingsSections.map(([id, label]) => (
                            <a key={id} href={`#settings-section-${id}`} {...stylex.props(settingsStyles.sectionLink)} onClick={event => {
                                const pane = scrollPaneRef.current;
                                const target = pane?.querySelector<HTMLElement>(event.currentTarget.hash);
                                if (!pane || !target) return;
                                event.preventDefault();
                                target.querySelector('h2')?.focus({ preventScroll: true });
                                const top = target.getBoundingClientRect().top - pane.getBoundingClientRect().top + pane.scrollTop;
                                pane.scrollTo({ top, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
                            }}>{t(label)}</a>
                        ))}
                    </nav>}

                    <div {...stylex.props(settingsStyles.stack, isCompact && settingsStyles.stackOverlay)}>
                        {settingsQuery.isPending && (
                            <div {...stylex.props(settingsStyles.status, settingsStyles.statusInfo)} role="status">
                                {t('Loading current settings...')}
                            </div>
                        )}

                        {settingsQuery.isError && !settingsQuery.isPending ? (
                            <div {...stylex.props(settingsStyles.status, settingsStyles.statusError)} role="alert">
                                <p>{t('Settings failed to load.')}</p>
                                <p>{settingsQueryError instanceof Error ? settingsQueryError.message : t('Check the service and try again.')}</p>
                                <button
                                    type="button"
                                    {...stylex.props(settingsStyles.button, settingsStyles.buttonSecondary)}
                                    onClick={() => void refetchSettings()}
                                    disabled={settingsQuery.isFetching}
                                >
                                    {t('Reload settings')}
                                </button>
                            </div>
                        ) : null}

                        {secretsQuery.isError && !secretsQuery.isPending ? (
                            <div {...stylex.props(settingsStyles.status, settingsStyles.statusError)} role="alert">
                                <p>{t('Secret status could not be read. Regular settings fields are still editable.')}</p>
                                <p>{secretsQueryError instanceof Error ? secretsQueryError.message : t('Try again later.')}</p>
                                <button
                                    type="button"
                                    {...stylex.props(settingsStyles.button, settingsStyles.buttonSecondary)}
                                    onClick={() => void refetchSecrets()}
                                    disabled={secretsQuery.isFetching}
                                >
                                    {t('Retry secret status')}
                                </button>
                            </div>
                        ) : null}

                        {pageError && (
                            <div {...stylex.props(settingsStyles.status, settingsStyles.statusError)} role="alert">
                                {pageError}
                            </div>
                        )}

                        {hasRuntimeConflict && (
                            <section {...stylex.props(settingsStyles.status, settingsStyles.statusError, settingsStyles.conflictPanel)} aria-label={t('Settings conflict')} data-testid="runtime-settings-recovery">
                                <h3 {...stylex.props(settingsStyles.sectionTitle)}>{t('Settings conflict')}</h3>
                                {conflictRows.map(row => (
                                    <fieldset key={row.id} {...stylex.props(settingsStyles.conflictRow)} data-testid={`settings-conflict-${row.path.join('.')}`} disabled={resolvingConflict}>
                                        <legend>{conflictLabel(row.path)}</legend>
                                        {(['mine', 'saved'] as const).map(use => (
                                            <div key={use}>
                                                <label>
                                                    <input type="radio" name={`conflict-${row.id}`}
                                                        checked={conflictChoices.some(choice => choice.id === row.id && choice.use === use)}
                                                        onChange={() => setConflictChoices(current => [...current.filter(choice => choice.id !== row.id), { ...row, use }])}
                                                    />
                                                    {t(use === 'mine' ? 'Use mine' : 'Use saved')}: <code {...stylex.props(settingsStyles.conflictValue)}>{conflictValue(row.path, row[use])}</code>
                                                </label>
                                            </div>
                                        ))}
                                    </fieldset>
                                ))}
                                {resolutionStatus === 'error' && <p role="alert">{t('Settings could not be saved.')}</p>}
                                {resolutionStatus === 'changed' && <output>{t('Some values changed. Choose again for the fields without a selection.')}</output>}
                                {conflictRows.length > 0 && (
                                    <button type="button" {...stylex.props(settingsStyles.button, settingsStyles.buttonPrimary)}
                                        disabled={resolvingConflict || conflictChoices.length !== conflictRows.length}
                                        onClick={async () => {
                                            setResolvingConflict(true);
                                            setResolutionStatus(null);
                                            try {
                                                await runtime?.resolveSettingsConflict?.(conflictChoices);
                                                if (runtime?.hasSettingsConflict?.()) setResolutionStatus('changed');
                                                else if (settingsForm.state.isPristine) await refetchSettings();
                                            } catch {
                                                setResolutionStatus('error');
                                            } finally {
                                                setResolvingConflict(false);
                                            }
                                        }}>
                                        {t('Apply choices')}
                                    </button>
                                )}
                                <button type="button" {...stylex.props(settingsStyles.button, settingsStyles.buttonSecondary)} onClick={() => runtime?.downloadSettingsRecovery?.()}>
                                    {t('Download runtime settings only')}
                                </button>
                            </section>
                        )}

                        {hasRevisionConflict && (
                            <div {...stylex.props(settingsStyles.status, settingsStyles.statusError)} role="alert">
                                <p>{t('This draft is based on an outdated revision and has not been lost. Reloading discards the local draft and shows the currently saved settings.')}</p>
                                <button
                                    type="button"
                                    {...stylex.props(settingsStyles.button, settingsStyles.buttonSecondary)}
                                    onClick={() => void reloadCurrentSettings()}
                                    disabled={isBusy}
                                >
                                    {t('Reload current settings')}
                                </button>
                            </div>
                        )}

                        {saveStatus && (
                            <output
                                className={`settings-status settings-status--success ${stylex.props(settingsStyles.status, settingsStyles.statusSuccess).className ?? ''}`}
                                aria-live="polite"
                            >
                                {saveStatus.kind === 'success' && hasRuntimeConflict
                                    ? t('Settings form saved; runtime changes remain unsaved.')
                                    : saveStatus.message}
                            </output>
                        )}

                        {isSettingsFormReady ? (
                        <form
                            {...stylex.props(settingsStyles.form, isCompact && settingsStyles.stackOverlay)}
                            onSubmit={(event) => {
                                event.preventDefault();
                                event.stopPropagation();
                                void settingsForm.handleSubmit();
                            }}
                        >
                            <div ref={scrollPaneRef} className={`settings-tab-panel ${stylex.props(settingsStyles.sectionStack, isCompact && settingsStyles.tabPanelOverlay).className ?? ''}`}>

                            {activeTab === 'providers' ? (
                                <SettingsSection
                                    id="settings-section-service"
                                    title={t('Service')}
                                    status={<span role="status" {...stylex.props(settingsStyles.statusLabel)}>
                                        <span aria-hidden="true" {...stylex.props(settingsStyles.statusDot, providerStatus === 'online' && settingsStyles.statusDotConnected, providerStatus === 'error' && settingsStyles.statusDotError)} />
                                        {providerStatusLabel}
                                    </span>}
                                >
                                    <SettingField
                                        form={settingsForm}
                                        name="providers.customUrl"
                                        layout="wide"
                                        label={t('Endpoint URL')}
                                        placeholder="https://api.openai.com/v1"
                                        disabled={isBusy}
                                        onValueChange={clearTransientState}
                                    />
                                    <div {...stylex.props(settingsStyles.spanAll, settingsStyles.serviceGroup)}>
                                        <div {...stylex.props(settingsStyles.headingRow)}>
                                            <label htmlFor="provider-secret-input" {...stylex.props(settingsStyles.fieldLabel)}>API Key</label>
                                            {activeSecret && <span {...stylex.props(settingsStyles.statusLabel)}>
                                                <span aria-hidden="true" {...stylex.props(settingsStyles.statusDot, settingsStyles.statusDotConnected)} />
                                                {t('Saved')}{typeof activeSecret.value === 'string' ? ` · ${activeSecret.value.replaceAll('*', '•')}` : ''}
                                            </span>}
                                        </div>

                                        <div {...stylex.props(settingsStyles.inlineActions)}>
                                            <input
                                                type="password"
                                                id="provider-secret-input"
                                                name="provider-secret-input"

                                                {...stylex.props(settingsStyles.input, settingsStyles.inlineActionsInput)}
                                                placeholder={activeSecret ? t('Enter API key') : unifiedKeyFieldState.placeholder}
                                                value={providerSecretInput}
                                                disabled={providerSecretActionBusy || providerActionBusy !== null}
                                                onChange={event => {
                                                    setProviderSecretInput(event.target.value);
                                                    setSaveStatus(null);
                                                    setPageError('');
                                                }}
                                            />
                                            <button
                                                type="button"
                                                {...stylex.props(settingsStyles.button)}
                                                disabled={!providerSecretInput.trim() || providerSecretActionBusy || providerActionBusy !== null}
                                                onClick={() => {
                                                    void handleProviderSecretAction({
                                                        key: currentSecretKey,
                                                        mode: 'save',
                                                        value: providerSecretInput,
                                                        successMessage: t('Provider API key saved.'),
                                                        clearInput: () => setProviderSecretInput(''),
                                                    });
                                                }}
                                            >
                                                {t('Save key')}
                                            </button>
                                            {activeSecret && <button
                                                type="button"
                                                {...stylex.props(settingsStyles.button, settingsStyles.buttonSecondary, settingsStyles.clearSecret)}
                                                disabled={providerSecretActionBusy || providerActionBusy !== null}
                                                onClick={() => {
                                                    void handleProviderSecretAction({
                                                        key: currentSecretKey,
                                                        mode: 'clear',
                                                        value: '',
                                                        successMessage: t('Provider API key cleared.'),
                                                        clearInput: () => setProviderSecretInput(''),
                                                    });
                                                }}
                                            >
                                                {t('Clear key')}
                                            </button>}
                                        </div>
                                    </div>

                                    <SettingField
                                        form={settingsForm}
                                        name="providers.openaiModel"
                                        label={t('Model')}
                                        placeholder="gpt-5.2"
                                        disabled={isBusy}
                                        onValueChange={clearTransientState}
                                    />
                                    <SettingField
                                        form={settingsForm}
                                        name="providers.fallbackProviderModel"
                                        label={t('Background model')}
                                        placeholder="gpt-4.1-mini"
                                        disabled={isBusy}
                                        onValueChange={clearTransientState}
                                    />
                                    {canRunProviderActions ? (
                                        <div {...stylex.props(settingsStyles.spanAll, settingsStyles.serviceGroup, settingsStyles.inlineActions)}>
                                            <settingsForm.Subscribe selector={state => state.isPristine}>{isPristine => (
                                                <button
                                                    type="button"
                                                    id="provider-connect-button"
                                                    {...stylex.props(settingsStyles.button, isPristine ? settingsStyles.buttonPrimary : settingsStyles.buttonSecondary)}
                                                    disabled={providerActionBusy !== null || providerSecretActionBusy}
                                                    onClick={() => { void handleProviderAction('connect'); }}
                                                >
                                                    {t(providerActionBusy === 'connect' ? 'Connecting…' : 'Connect')}
                                                </button>
                                            )}</settingsForm.Subscribe>
                                                <button
                                                    type="button"
                                                    id="provider-test-button"
                                                    {...stylex.props(settingsStyles.button, settingsStyles.buttonSecondary)}
                                                    disabled={providerActionBusy !== null || providerSecretActionBusy}
                                                    onClick={() => { void handleProviderAction('test'); }}
                                                >
                                                    {t(providerActionBusy === 'test' ? 'Testing…' : 'Test')}
                                                </button>
                                        </div>
                                    ) : null}
                                </SettingsSection>
                            ) : null}


                            {activeTab === 'providers' ? (
                                <SettingsSection
                                    id="settings-section-memory"
                                    title={t('Chat memory')}
                                >
                                    <SettingField
                                        form={settingsForm}
                                        name="memory.enabled"
                                        label={t('Summarize earlier conversation turns')}
                                        description={t('When enabled, turns older than the recent window are summarized into text in the background. Original messages are kept and can be expanded from the summary card.')}
                                        variant="toggle"
                                        disabled={isBusy}
                                        onValueChange={clearTransientState}
                                    />
                                    <div {...stylex.props(settingsStyles.spanAll, settingsStyles.grid, settingsStyles.memoryShortFields)}>
                                    <SettingField
                                        form={settingsForm}
                                        name="memory.keepTurns"
                                        label={t('Recent turns kept in full')}
                                        variant="number"
                                        min={1}
                                        step={1}
                                        disabled={isBusy}
                                        onValueChange={clearTransientState}
                                    />
                                    <SettingField
                                        form={settingsForm}
                                        name="memory.maxTokens"
                                        label={t('Max tokens per summary')}
                                        variant="number"
                                        min={1}
                                        step={1}
                                        disabled={isBusy}
                                        onValueChange={clearTransientState}
                                    />
                                    <SettingField
                                        form={settingsForm}
                                        name="memory.role"
                                        label={t('Summary injection role')}
                                        variant="select"
                                        options={[
                                            { value: 'system', label: t('System (narration recap)') },
                                            { value: 'assistant', label: t('Assistant (the character remembers)') },
                                            { value: 'user', label: t('User') },
                                        ]}
                                        disabled={isBusy}
                                        onValueChange={clearTransientState}
                                    />
                                    </div>
                                    <SettingField
                                        form={settingsForm}
                                        name="memory.prompt"
                                        label={t('Summary prompt')}
                                        variant="textarea"
                                        placeholder={t('You are a chat log summarizer…')}
                                        disabled={isBusy}
                                        onValueChange={clearTransientState}
                                    />
                                    <SettingField
                                        form={settingsForm}
                                        name="memory.wrap"
                                        variant="textarea"
                                        label={t('Summary wrapper template')}
                                        labelBadge="{{summary}}"
                                        placeholder={`${t('[Earlier recap]')}\n{{summary}}`}
                                        disabled={isBusy}
                                        onValueChange={clearTransientState}
                                    />
                                </SettingsSection>
                            ) : null}

                            {activeTab === 'providers' ? (
                                <SettingsSection
                                    id="settings-section-rendering"
                                    title={t('Message rendering')}
                                >
                                    <SettingField
                                        form={settingsForm}
                                        name="rendering.frontendFramesEnabled"
                                        label={t('Enable Frontend Frames')}
                                        description={t('Runs scripts embedded in cards.')}
                                        variant="toggle"
                                        disabled={isBusy}
                                        onValueChange={clearTransientState}
                                    />
                                    <SettingField
                                        form={settingsForm}
                                        name="rendering.frontendFramesAutoTurns"
                                        label={t('Auto-render HTML (recent turns)')}
                                        layout="inline-number"
                                        variant="number"
                                        min={1}
                                        step={1}
                                        disabled={isBusy}
                                        onValueChange={clearTransientState}
                                    />
                                    <SettingField
                                        form={settingsForm}
                                        name="rendering.frontendFramesDepth"
                                        label={t('Render depth')}
                                        description={t('0 = all')}
                                        layout="inline-number"
                                        variant="number"
                                        min={0}
                                        step={1}
                                        disabled={isBusy}
                                        onValueChange={clearTransientState}
                                    />
                                    <SettingField
                                        form={settingsForm}
                                        name="rendering.frontendFramesDepthIgnoreHidden"
                                        label={t('Depth counting ignores hidden messages')}
                                        variant="toggle"
                                        disabled={isBusy}
                                        onValueChange={clearTransientState}
                                    />
                                    <SettingField
                                        form={settingsForm}
                                        name="rendering.frontendFramesCollapseCodeBlock"
                                        label={t('Collapse ordinary code blocks')}
                                        variant="select"
                                        options={[
                                            { value: 'all', label: t('Ordinary code blocks') },
                                            { value: 'none', label: t('Never') },
                                        ]}
                                        disabled={isBusy}
                                        onValueChange={clearTransientState}
                                    />
                                    <SettingField
                                        form={settingsForm}
                                        name="rendering.frontendFramesSkipHighlight"
                                        label={t('Skip syntax highlighting for frame blocks')}
                                        variant="toggle"
                                        disabled={isBusy}
                                        onValueChange={clearTransientState}
                                    />

                                </SettingsSection>
                            ) : null}

                            <section id="settings-section-interface" {...stylex.props(settingsStyles.section, settingsStyles.interfaceRow)}>
                                <div>
                                    <h2 id="settings-ui-language-label" tabIndex={-1} {...stylex.props(settingsStyles.sectionTitle)}>{t('Language')}</h2>
                                    <span id="settings-ui-language-note" {...stylex.props(settingsStyles.fieldDescription)}>{t('Reloads on change')}</span>
                                </div>
                                <select
                                    id="settings-ui-language"
                                    aria-labelledby="settings-ui-language-label"
                                    aria-describedby="settings-ui-language-note"
                                    {...stylex.props(settingsStyles.input, settingsStyles.select, settingsStyles.languageSelect)}
                                    value={uiLocale}
                                    onChange={event => setUiLocale(event.target.value)}
                                >
                                    {uiLocaleOptions.map(option => (
                                        <option key={option.id} value={option.id}>{option.label}</option>
                                    ))}
                                </select>
                            </section>
                            </div>

                            <div {...stylex.props(settingsStyles.saveBar, isCompact && settingsStyles.saveBarOverlay)}>
                                <div {...stylex.props(settingsStyles.saveBarNote)}>
                                    {isCompact ? (
                                    <button
                                        type="button"
                                        {...stylex.props(settingsStyles.button, settingsStyles.buttonSecondary)}
                                        aria-expanded={showDiagnostics}
                                        aria-controls="settings-diagnostics"
                                        onClick={() => setShowDiagnostics(value => !value)}
                                    >
                                        {t('Diagnostics')}
                                    </button>
                                    ) : null}
                                </div>
                                <settingsForm.Subscribe selector={state => state.isPristine}>
                                    {isPristine => (
                                        <button
                                            type="submit"
                                            {...stylex.props(settingsStyles.button, settingsStyles.saveButton)}
                                            disabled={isBusy || settingsQuery.isPending || settingsQuery.isFetching || isPristine || hasRevisionConflict}
                                        >
                                            {t(saveMutation.isPending ? 'Saving...' : isPristine ? 'Save after changes' : isCompact ? 'Save settings changes' : 'Save settings')}
                                        </button>
                                    )}
                                </settingsForm.Subscribe>
                            </div>
                        </form>
                        ) : null}
                    </div>
                </section>

                {showDiagnostics && (
                <aside {...stylex.props(settingsStyles.side)} id="settings-diagnostics">
                    <section {...stylex.props(settingsStyles.sidePanel)}>
                        <h2 {...stylex.props(settingsStyles.sectionTitle)}>{t('Payload summary')}</h2>
                        <div {...stylex.props(settingsStyles.metrics)}>
                            {payloadSummary.map(item => (
                                <div key={item.label} {...stylex.props(settingsStyles.metric)}>
                                    <div {...stylex.props(settingsStyles.metricLabel)}>{item.label}</div>
                                    <div {...stylex.props(settingsStyles.metricValue)}>{item.value}</div>
                                </div>
                            ))}
                        </div>
                    </section>

                    <section {...stylex.props(settingsStyles.sidePanel)}>
                        <h2 {...stylex.props(settingsStyles.sectionTitle)}>{t('Field ownership')}</h2>
                        <div {...stylex.props(settingsStyles.diagnosticsBody)}>
                            <div>
                                {Object.entries(settingsCoverage.reactOwned as Record<string, string[]>).map(([tabId, paths]) => (
                                    <div key={tabId} {...stylex.props(settingsStyles.diagnosticsGroup)}>
                                        <h3 {...stylex.props(settingsStyles.diagnosticsTitle)}>{translate(settingsTabDefinitions.find(tab => tab.id === tabId)?.labelKey ?? '')}</h3>
                                        <ul {...stylex.props(settingsStyles.diagnosticsList)}>
                                            {paths.map((coveragePath: string) => (
                                                <li key={coveragePath}>{coveragePath}</li>
                                            ))}
                                        </ul>
                                    </div>
                                ))}
                            </div>

                            <div {...stylex.props(settingsStyles.diagnosticsGroup)}>
                                <h3 {...stylex.props(settingsStyles.diagnosticsTitle)}>{t('Legacy fields')}</h3>
                                <ul {...stylex.props(settingsStyles.diagnosticsList)}>
                                        {settingsCoverage.legacyOwned.map(path => (
                                        <li key={path}>{path}</li>
                                    ))}
                                </ul>
                            </div>
                        </div>
                    </section>
                </aside>
                )}
            </div>
        </main>
    );
}
