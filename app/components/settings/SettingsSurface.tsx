import { Button, Stack, Text } from '@astryxdesign/core';
import * as stylex from '@stylexjs/stylex';
import { useStore } from '@tanstack/react-form';
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { ProviderMemorySection, ProviderServiceSection } from './SettingsProviderSections';
import { SettingsDiagnosticsPanel } from './SettingsDiagnosticsPanel';
import { SettingsLanguageSection, SettingsPageHeader, SettingsRenderingSection, SettingsSectionNav } from './SettingsSurfaceSections';
import { SettingsStatusPanels, SettingsSaveStatus } from './SettingsStatusPanels';
import { settingsStyles } from '@/styles/settings-surface.styles';
import { settingsDrawerStyles } from '@/styles/workspace-panels.styles';
import { SettingsTabs } from '@/components/settings/SettingsTabs';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { readStoredUiLocale } from '../../lib/i18n/ui-locale.ts';
import type { RuntimePort } from '@/lib/settings/runtime-port';
import { parseSettingsPayload, providerSecretKeyBySource, settingsTabDefinitions } from '@/lib/settings-helpers.ts';
import { SAVE_STATUS_TIMEOUT_MS } from './settings-surface-constants';
import { standaloneSettingsWriteOwner, useSettingsCsrfToken } from './SettingsSurfaceHelpers';
import { useProviderSecretActions } from './useProviderSecretActions';
import { useRuntimeSettingsConflict } from './useRuntimeSettingsConflict';
import { useSettingsDataQueries, useSettingsPayloadSummary } from './useSettingsDataQueries';
import { useSettingsFormController } from './useSettingsFormController';
import { useSettingsPayloadSync } from './useSettingsPayloadSync';
import { useSettingsProviderActions } from './useSettingsProviderActions';
import { useSettingsSaveMutation } from './useSettingsSaveMutation';
import { useSettingsTabState } from './useSettingsTabState';
import type { DisplayedSettingsPayload } from './useSettingsSaveMutation';

/** Translates a UI string; the key doubles as the English source text. */
const t = (key: string) => translate(key, null);

type SettingsSurfaceVariant = 'page' | 'drawer';

export type SettingsSurfaceProps = {
    variant?: SettingsSurfaceVariant;
    initialTab?: string | null;
    onDirtyStateChange?: (dirty: boolean) => void;
    runtime?: RuntimePort;
};

export function SettingsSurface({
    variant = 'page',
    initialTab = null,
    onDirtyStateChange,
    runtime,
}: SettingsSurfaceProps) {
    useTranslated('');
    const writeOwner = useMemo(() => runtime?.getSettingsWriteOwner?.()
        ?? standaloneSettingsWriteOwner, [runtime]);
    const isCompact = variant === 'drawer';
    const scrollPaneRef = useRef<HTMLDivElement>(null);
    const { activeTab, openSettingsTab } = useSettingsTabState(initialTab, isCompact);
    const [pageError, setPageError] = useState('');
    const [saveStatus, setSaveStatus] = useState<{ kind: 'success' | 'info'; message: string } | null>(null);
    const [hasRevisionConflict, setHasRevisionConflict] = useState(false);
    const [showDiagnostics, setShowDiagnostics] = useState(false);
    const providerActionBusyRef = useRef(false);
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

    const { ensureCsrfToken } = useSettingsCsrfToken();
    const { settingsQuery, secretsQuery } = useSettingsDataQueries(ensureCsrfToken);
    const {
        data: settingsData,
        error: settingsQueryError,
        refetch: refetchSettings,
    } = settingsQuery;
    const {
        data: secretsData,
        error: secretsQueryError,
        refetch: refetchSecrets,
    } = secretsQuery;
    const payloadSummary = useSettingsPayloadSummary(settingsData);

    const parsedPayload = useMemo(
        () => (settingsData ? parseSettingsPayload(settingsData) : null),
        [settingsData],
    );
    const displayedPayload = useRef<DisplayedSettingsPayload | null>(null);

    const providerSource = 'openai' as const;
    const currentSecretKey = providerSecretKeyBySource[providerSource];

    const displayPayload = useCallback((payload: DisplayedSettingsPayload) => {
        displayedPayload.current = payload;
    }, []);
    const saveMutation = useSettingsSaveMutation({
        runtime,
        writeOwner,
        displayedPayload,
        ensureCsrfToken,
        refetchSettings,
        setHasRevisionConflict,
        setSaveStatus,
    });
    const settingsForm = useSettingsFormController({
        displayPayload,
        displayedPayload,
        hasRevisionConflict,
        saveMutation,
        setPageError,
        setSaveStatus,
    });
    const {
        providerStatus,
        setProviderStatus,
        providerStatusLabel,
        providerActionBusy,
        canRunProviderActions,
        handleProviderAction,
    } = useSettingsProviderActions({
        runtime,
        settingsForm,
        currentSecretKey,
        secretsData,
        ensureCsrfToken,
        providerActionBusyRef,
        providerSecretActionBusyRef,
        setPageError,
        setSaveStatus,
    });
    const {
        providerSecretInput,
        setProviderSecretInput,
        providerSecretActionBusy,
        activeSecret,
        unifiedKeyPlaceholder,
        handleProviderSecretAction,
    } = useProviderSecretActions({
        providerSource,
        currentSecretKey,
        secretsData,
        ensureCsrfToken,
        refetchSecrets,
        providerActionBusyRef,
        providerSecretActionBusyRef,
        setProviderStatus,
        setPageError,
        setSaveStatus,
    });
    const {
        hasRuntimeConflict,
        conflictRows,
        conflictChoices,
        setConflictChoices,
        resolvingConflict,
        resolutionStatus,
        applyConflictChoices,
    } = useRuntimeSettingsConflict({ runtime, refetchSettings, settingsForm });
    const { isSettingsFormReady, reloadCurrentSettings } = useSettingsPayloadSync({
        displayPayload,
        variant,
        parsedPayload,
        hasRevisionConflict,
        settingsForm,
        refetchSettings,
        saveMutation,
        onDirtyStateChange,
        setProviderSecretInput,
        setProviderStatus,
        setHasRevisionConflict,
        setSaveStatus,
        setPageError,
    });

    useEffect(() => {
        if (!saveStatus) {
            return;
        }

        const timeoutId = window.setTimeout(() => {
            setSaveStatus(null);
        }, SAVE_STATUS_TIMEOUT_MS);

        return () => window.clearTimeout(timeoutId);
    }, [saveStatus]);

    function clearTransientState() {
        saveMutation.reset();
        setProviderStatus('no_connection');
        setSaveStatus(null);
        setPageError('');
    }

    const isBusy = saveMutation.isPending || secretsQuery.isPending || providerSecretActionBusy;
    const hasPendingSecretInput = providerSecretInput.trim().length > 0;
    const fieldBindings = { form: settingsForm, disabled: isBusy, onValueChange: clearTransientState };
    const formDirty = useStore(settingsForm.store, state => !state.isPristine);
    const hasUnsavedChanges = formDirty || hasPendingSecretInput;

    useLayoutEffect(() => {
        onDirtyStateChange?.(hasUnsavedChanges);
        return () => onDirtyStateChange?.(false);
    }, [hasUnsavedChanges, onDirtyStateChange]);

    return (
        <Stack
            as="main"
            xstyle={[settingsStyles.page, isCompact && settingsStyles.pageOverlay, isCompact && settingsDrawerStyles.settingsPage]}
            className="settings-page"
            data-settings-surface={variant}
            data-doc-id="page.settings"
        >
            <Stack xstyle={[settingsStyles.layout, isCompact && settingsStyles.layoutOverlay]}>
                <section {...stylex.props(settingsStyles.mainPanel, isCompact && settingsStyles.mainPanelOverlay)}>
                    {isCompact ? null : (
                        <SettingsPageHeader
                            showDiagnostics={showDiagnostics}
                            onToggleDiagnostics={() => setShowDiagnostics(value => !value)}
                        />
                    )}

                    <SettingsTabs
                        tabs={settingsTabDefinitions}
                        activeTab={activeTab}
                        onChange={openSettingsTab}
                        showDescription={!isCompact}
                    />

                    {isCompact && isSettingsFormReady && <SettingsSectionNav scrollPaneRef={scrollPaneRef} />}

                    <Stack xstyle={[settingsStyles.stack, isCompact && settingsStyles.stackOverlay]}>
                        <SettingsStatusPanels
                            settingsPending={settingsQuery.isPending}
                            settingsError={settingsQuery.isError}
                            settingsQueryError={settingsQueryError}
                            settingsFetching={settingsQuery.isFetching}
                            onRetrySettings={() => void refetchSettings()}
                            secretsPending={secretsQuery.isPending}
                            secretsError={secretsQuery.isError}
                            secretsQueryError={secretsQueryError}
                            secretsFetching={secretsQuery.isFetching}
                            onRetrySecrets={() => void refetchSecrets()}
                            pageError={pageError}
                            hasRuntimeConflict={hasRuntimeConflict}
                            conflictRows={conflictRows}
                            conflictChoices={conflictChoices}
                            onConflictChoiceChange={(row, use) => setConflictChoices(current => [...current.filter(choice => choice.id !== row.id), { ...row, use }])}
                            resolvingConflict={resolvingConflict}
                            resolutionStatus={resolutionStatus}
                            onApplyChoices={applyConflictChoices}
                            runtime={runtime}
                        />

                        {hasRevisionConflict && (
                            <Stack xstyle={[settingsStyles.status, settingsStyles.statusError]} role="alert">
                                <Text as="p">{t('This draft is based on an outdated revision and has not been lost. Reloading discards the local draft and shows the currently saved settings.')}</Text>
                                <Button
                                    size="sm"
                                    variant="secondary"
                                    label={t('Reload current settings')}
                                    xstyle={[settingsStyles.button, settingsStyles.buttonSecondary]}
                                    onClick={() => void reloadCurrentSettings()}
                                    isDisabled={isBusy}
                                />
                            </Stack>
                        )}

                        <SettingsSaveStatus saveStatus={saveStatus} hasRuntimeConflict={hasRuntimeConflict} />

                        {isSettingsFormReady ? (
                        <form
                            {...stylex.props(settingsStyles.form, isCompact && settingsStyles.stackOverlay)}
                            onSubmit={(event) => {
                                event.preventDefault();
                                event.stopPropagation();
                                void settingsForm.handleSubmit();
                            }}
                        >
                            <Stack ref={scrollPaneRef} className="settings-tab-panel" xstyle={[settingsStyles.sectionStack, isCompact && settingsStyles.tabPanelOverlay]}>

                            {activeTab === 'providers' ? (
                                <settingsForm.Subscribe selector={state => state.isPristine}>{isPristine => (
                                    <ProviderServiceSection
                                        fieldBindings={fieldBindings}
                                        providerStatus={providerStatus}
                                        providerStatusLabel={providerStatusLabel}
                                        activeSecret={activeSecret}
                                        unifiedKeyPlaceholder={unifiedKeyPlaceholder}
                                        providerSecretInput={providerSecretInput}
                                        providerSecretActionBusy={providerSecretActionBusy}
                                        providerActionBusy={providerActionBusy}
                                        currentSecretKey={currentSecretKey}
                                        canRunProviderActions={canRunProviderActions}
                                        isPristine={isPristine}
                                        onSecretInputChange={value => {
                                            setProviderSecretInput(value);
                                            setSaveStatus(null);
                                            setPageError('');
                                        }}
                                        onClearSecretInput={() => setProviderSecretInput('')}
                                        onProviderSecretAction={request => { void handleProviderSecretAction(request); }}
                                        onProviderAction={action => { void handleProviderAction(action); }}
                                    />
                                )}</settingsForm.Subscribe>
                            ) : null}

                            {activeTab === 'providers' ? <ProviderMemorySection fieldBindings={fieldBindings} /> : null}

                            {activeTab === 'providers' ? <SettingsRenderingSection fieldBindings={fieldBindings} /> : null}

                            <SettingsLanguageSection uiLocale={uiLocale} />
                            </Stack>

                            <Stack direction="horizontal" xstyle={[settingsStyles.saveBar, isCompact && settingsStyles.saveBarOverlay]}>
                                <Stack direction="horizontal" xstyle={settingsStyles.saveBarNote}>
                                    {isCompact ? (
                                    <Button
                                        size="sm"
                                        variant="secondary"
                                        label={t('Diagnostics')}
                                        xstyle={[settingsStyles.button, settingsStyles.buttonSecondary]}
                                        aria-expanded={showDiagnostics}
                                        aria-controls="settings-diagnostics"
                                        onClick={() => setShowDiagnostics(value => !value)}
                                    />
                                    ) : null}
                                </Stack>
                                <settingsForm.Subscribe selector={state => state.isPristine}>
                                    {isPristine => (
                                        <Button
                                            type="submit"
                                            size="sm"
                                            variant="primary"
                                            label={t(saveMutation.isPending ? 'Saving...' : isPristine ? 'Save after changes' : isCompact ? 'Save settings changes' : 'Save settings')}
                                            xstyle={[settingsStyles.button, settingsStyles.saveButton]}
                                            isDisabled={isBusy || settingsQuery.isPending || settingsQuery.isFetching || isPristine || hasRevisionConflict}
                                        />
                                    )}
                                </settingsForm.Subscribe>
                            </Stack>
                        </form>
                        ) : null}
                    </Stack>
                </section>

                {showDiagnostics && (
                    <SettingsDiagnosticsPanel payloadSummary={payloadSummary} />
                )}
            </Stack>
        </Stack>
    );
}
