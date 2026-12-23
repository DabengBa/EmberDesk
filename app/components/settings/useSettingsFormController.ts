import { useForm } from '@tanstack/react-form';
import { translate } from '../../lib/i18n/index.ts';
import { buildSettingsFormDefaults, defaultSettingsFormValues } from '@/lib/settings-helpers.ts';
import { getSchemaErrorMessage } from './SettingsSurfaceHelpers';
import { SettingsRevisionConflictError } from './settings-surface-errors';
import { settingsSchema, toSettingsFormValidator } from './settings-surface-schema';
import type { SettingsFormValues } from './settings-surface-schema';
import type { DisplayedSettingsPayload, DisplayedSettingsPayloadRef } from './useSettingsSaveMutation';

/** Translates a UI string; the key doubles as the English source text. */
const t = (key: string) => translate(key, null);

export function useSettingsFormController(ports: {
    displayPayload: (payload: DisplayedSettingsPayload) => void;
    displayedPayload: DisplayedSettingsPayloadRef;
    hasRevisionConflict: boolean;
    saveMutation: { mutateAsync: (values: SettingsFormValues) => Promise<{ settings: any; settingsRevision: number | null }> };
    setPageError: (message: string) => void;
    setSaveStatus: (status: { kind: 'success' | 'info'; message: string } | null) => void;
}) {
    const { displayPayload, displayedPayload, hasRevisionConflict, saveMutation, setPageError, setSaveStatus } = ports;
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
                displayPayload(committed);
                settingsForm.reset(buildSettingsFormDefaults(committed.settings));
            } catch (error) {
                setSaveStatus(null);
                if (!(error instanceof SettingsRevisionConflictError)) {
                    setPageError(error instanceof Error ? error.message : String(error));
                }
            }
        },
    });
    return settingsForm;
}
