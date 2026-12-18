import { useMutation } from '@tanstack/react-query';
import { translate } from '../../lib/i18n/index.ts';
import {
    buildSettingsFormDefaults,
    buildSettingsSavePayload,
    getValueAtPath,
    hasSettingsFormConflict,
    parseSettingsPayload,
    rebaseChatCompletionSettings,
    saveSettingsToRuntime,
} from '@/lib/settings-helpers.js';
import { settingsChanges } from '../../../public/scripts/settings-document-changes.js';
import { withWorkspaceTabHeader } from '../../../public/scripts/workspace-realtime.js';
import { MessageError } from './SettingsSurfaceHelpers';
import { SettingsRevisionConflictError } from './settings-surface-errors';
import type { SettingsFormValues } from './settings-surface-schema';
import type { RuntimePort } from '@/compat/runtime-port';
import type { SettingsWriteOwner } from '@/lib/settings-write-owner';

/** Translates a UI string; the key doubles as the English source text. */
const t = (key: string) => translate(key, null);

export type DisplayedSettingsPayload = Pick<NonNullable<ReturnType<typeof parseSettingsPayload>>, 'settings' | 'settingsRevision'>;
export type DisplayedSettingsPayloadRef = { current: DisplayedSettingsPayload | null };

type RefetchSettings = () => Promise<{ data?: Record<string, any> }>;

async function performSettingsSave(ports: {
    parsedPayload: DisplayedSettingsPayload;
    values: SettingsFormValues;
    runtime: RuntimePort | undefined;
    writeOwner: SettingsWriteOwner;
    csrfToken: string;
    refetchSettings: RefetchSettings;
    setHasRevisionConflict: (value: boolean) => void;
}) {
    const { parsedPayload, values, runtime, writeOwner, csrfToken, refetchSettings, setHasRevisionConflict } = ports;
    return writeOwner.runWrite(async () => {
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
}

export function useSettingsSaveMutation(ports: {
    runtime: RuntimePort | undefined;
    writeOwner: SettingsWriteOwner;
    displayedPayload: DisplayedSettingsPayloadRef;
    ensureCsrfToken: () => Promise<string>;
    refetchSettings: RefetchSettings;
    setHasRevisionConflict: (value: boolean) => void;
    setSaveStatus: (status: { kind: 'success' | 'info'; message: string } | null) => void;
}) {
    const { runtime, writeOwner, displayedPayload, ensureCsrfToken, refetchSettings, setHasRevisionConflict, setSaveStatus } = ports;
    return useMutation({
        mutationFn: async (values: SettingsFormValues) => {
            const parsedPayload = displayedPayload.current;
            if (!parsedPayload) {
                throw new MessageError(t('Settings have not finished loading.'));
            }
            if (runtime?.hasSettingsConflict?.()) {
                throw new MessageError(t('Choose which settings values to keep before saving.'));
            }

            const csrfToken = await ensureCsrfToken();
            const { savedPayload, revision } = await performSettingsSave({
                parsedPayload,
                values,
                runtime,
                writeOwner,
                csrfToken,
                refetchSettings,
                setHasRevisionConflict,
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
}
