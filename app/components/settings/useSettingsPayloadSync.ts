import { useEffect, useLayoutEffect, useState } from 'react';
import { translate } from '../../lib/i18n/index.ts';
import { buildSettingsFormDefaults, parseSettingsPayload } from '@/lib/settings-helpers.js';
import type { DisplayedSettingsPayload } from './useSettingsSaveMutation';

/** Translates a UI string; the key doubles as the English source text. */
const t = (key: string) => translate(key, null);

type SettingsFormPort = {
    state: { isPristine: boolean };
    reset: (values: any, options?: { keepDefaultValues?: boolean }) => void;
};

type SaveStatus = { kind: 'success' | 'info'; message: string } | null;

function useDiscardSettingsDraft(ports: {
    variant: 'page' | 'drawer';
    parsedPayload: DisplayedSettingsPayload | null;
    settingsForm: SettingsFormPort;
    displayPayload: (payload: DisplayedSettingsPayload) => void;
    saveMutation: { reset: () => void };
    onDirtyStateChange?: (dirty: boolean) => void;
    setProviderSecretInput: (value: string) => void;
    setProviderStatus: (status: string) => void;
    setHasRevisionConflict: (value: boolean) => void;
    setSaveStatus: (status: SaveStatus) => void;
    setPageError: (message: string) => void;
}) {
    const {
        variant, parsedPayload, settingsForm, displayPayload, saveMutation, onDirtyStateChange,
        setProviderSecretInput, setProviderStatus, setHasRevisionConflict, setSaveStatus, setPageError,
    } = ports;
    useEffect(() => {
        if (variant !== 'drawer') return;
        const discardDraft = () => {
            if (parsedPayload) {
                displayPayload(parsedPayload);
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
    }, [variant, parsedPayload, settingsForm, displayPayload, saveMutation, onDirtyStateChange, setProviderSecretInput, setProviderStatus, setHasRevisionConflict, setSaveStatus, setPageError]);
}

export function useSettingsPayloadSync(ports: {
    variant: 'page' | 'drawer';
    parsedPayload: DisplayedSettingsPayload | null;
    hasRevisionConflict: boolean;
    settingsForm: SettingsFormPort;
    displayPayload: (payload: DisplayedSettingsPayload) => void;
    refetchSettings: () => Promise<{ data?: Record<string, any>; error?: unknown }>;
    saveMutation: { reset: () => void };
    onDirtyStateChange?: (dirty: boolean) => void;
    setProviderSecretInput: (value: string) => void;
    setProviderStatus: (status: string) => void;
    setHasRevisionConflict: (value: boolean) => void;
    setSaveStatus: (status: SaveStatus) => void;
    setPageError: (message: string) => void;
}) {
    const {
        variant, parsedPayload, hasRevisionConflict, settingsForm, displayPayload, refetchSettings,
        saveMutation, onDirtyStateChange, setProviderSecretInput, setProviderStatus,
        setHasRevisionConflict, setSaveStatus, setPageError,
    } = ports;
    const [isSettingsFormLoaded, setIsSettingsFormLoaded] = useState(false);

    const [lastPayload, setLastPayload] = useState<typeof parsedPayload>(null);
    const availablePayload = hasRevisionConflict ? null : parsedPayload;
    if (lastPayload !== availablePayload) {
        setLastPayload(availablePayload);
        if (availablePayload && settingsForm.state.isPristine) {
            setPageError('');
            setIsSettingsFormLoaded(true);
        }
    }

    useLayoutEffect(() => {
        if (!parsedPayload || hasRevisionConflict) {
            return;
        }

        if (!settingsForm.state.isPristine) {
            // A background refetch must not clobber an in-progress draft. A
            // dirty form is by definition already loaded, so no state update.
            return;
        }

        const nextDefaults = buildSettingsFormDefaults(parsedPayload.settings);
        displayPayload(parsedPayload);
        settingsForm.reset(nextDefaults, { keepDefaultValues: true });

    }, [hasRevisionConflict, parsedPayload, settingsForm, displayPayload]);

    useDiscardSettingsDraft({
        variant, parsedPayload, settingsForm, displayPayload, saveMutation, onDirtyStateChange,
        setProviderSecretInput, setProviderStatus, setHasRevisionConflict, setSaveStatus, setPageError,
    });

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
        displayPayload(refreshedPayload);
        settingsForm.reset(buildSettingsFormDefaults(refreshedPayload.settings), { keepDefaultValues: true });
        setHasRevisionConflict(false);
    }

    const isSettingsFormReady = isSettingsFormLoaded && parsedPayload !== null;

    return { isSettingsFormReady, reloadCurrentSettings };
}
