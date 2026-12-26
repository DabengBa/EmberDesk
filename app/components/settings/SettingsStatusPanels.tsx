import { Button, Heading, RadioList, RadioListItem, Stack, Text } from '@astryxdesign/core';
import * as stylex from '@stylexjs/stylex';
import { settingsStyles } from '@/styles/settings-surface.styles';
import { translate } from '../../lib/i18n/index.ts';
import type { RuntimePort, SettingsConflictChoice, SettingsConflictRow } from '@/lib/settings/runtime-port';
import { conflictLabel, conflictValue } from './SettingsSurfaceHelpers';

const t = (key: string) => translate(key, null);

type SettingsStatusPanelsProps = {
    settingsPending: boolean;
    settingsError: boolean;
    settingsQueryError: unknown;
    settingsFetching: boolean;
    onRetrySettings: () => void;
    secretsPending: boolean;
    secretsError: boolean;
    secretsQueryError: unknown;
    secretsFetching: boolean;
    onRetrySecrets: () => void;
    pageError: string | null;
    hasRuntimeConflict: boolean;
    conflictRows: SettingsConflictRow[];
    conflictChoices: SettingsConflictChoice[];
    onConflictChoiceChange: (row: SettingsConflictRow, use: 'mine' | 'saved') => void;
    resolvingConflict: boolean;
    resolutionStatus: 'error' | 'changed' | null;
    onApplyChoices: () => Promise<void>;
    runtime?: RuntimePort;
};

export function SettingsStatusPanels(props: SettingsStatusPanelsProps) {
    const {
        settingsPending, settingsError, settingsQueryError, settingsFetching, onRetrySettings,
        secretsPending, secretsError, secretsQueryError, secretsFetching, onRetrySecrets,
        pageError, hasRuntimeConflict, conflictRows, conflictChoices, onConflictChoiceChange,
        resolvingConflict, resolutionStatus, onApplyChoices, runtime,
    } = props;
    return (
        <>
            {settingsPending && (
                <output {...stylex.props(settingsStyles.status, settingsStyles.statusInfo)}>
                    {t('Loading current settings...')}
                </output>
            )}

            {settingsError && !settingsPending ? (
                <Stack xstyle={[settingsStyles.status, settingsStyles.statusError]} role="alert">
                    <Text as="p">{t('Settings failed to load.')}</Text>
                    <Text as="p">{settingsQueryError instanceof Error ? settingsQueryError.message : t('Check the service and try again.')}</Text>
                    <Button
                        size="sm"
                        variant="secondary"
                        label={t('Reload settings')}
                        xstyle={[settingsStyles.button, settingsStyles.buttonSecondary]}
                        onClick={() => { onRetrySettings(); }}
                        isDisabled={settingsFetching}
                    />
                </Stack>
            ) : null}

            {secretsError && !secretsPending ? (
                <Stack xstyle={[settingsStyles.status, settingsStyles.statusError]} role="alert">
                    <Text as="p">{t('Secret status could not be read. Regular settings fields are still editable.')}</Text>
                    <Text as="p">{secretsQueryError instanceof Error ? secretsQueryError.message : t('Try again later.')}</Text>
                    <Button
                        size="sm"
                        variant="secondary"
                        label={t('Retry secret status')}
                        xstyle={[settingsStyles.button, settingsStyles.buttonSecondary]}
                        onClick={() => { onRetrySecrets(); }}
                        isDisabled={secretsFetching}
                    />
                </Stack>
            ) : null}

            {pageError && (
                <Stack xstyle={[settingsStyles.status, settingsStyles.statusError]} role="alert">
                    {pageError}
                </Stack>
            )}

            {hasRuntimeConflict && (
                <section {...stylex.props(settingsStyles.status, settingsStyles.statusError, settingsStyles.conflictPanel)} aria-label={t('Settings conflict')} data-testid="runtime-settings-recovery">
                    <Heading level={3} {...stylex.props(settingsStyles.sectionTitle)}>{t('Settings conflict')}</Heading>
                    {conflictRows.map(row => (
                        <fieldset key={row.id} {...stylex.props(settingsStyles.conflictRow)} data-testid={`settings-conflict-${row.path.join('.')}`} disabled={resolvingConflict}>
                            <legend>{conflictLabel(row.path)}</legend>
                            <RadioList
                                label={conflictLabel(row.path)}
                                isLabelHidden
                                htmlName={`conflict-${row.id}`}
                                size="sm"
                                isDisabled={resolvingConflict}
                                value={conflictChoices.find(choice => choice.id === row.id)?.use ?? ''}
                                onChange={value => onConflictChoiceChange(row, value as 'mine' | 'saved')}
                            >
                                {(['mine', 'saved'] as const).map(use => (
                                    <RadioListItem
                                        key={use}
                                        value={use}
                                        label={`${t(use === 'mine' ? 'Use mine' : 'Use saved')}: ${conflictValue(row.path, row[use])}`}
                                    />
                                ))}
                            </RadioList>
                        </fieldset>
                    ))}
                    {resolutionStatus === 'error' && <Text as="p" role="alert">{t('Settings could not be saved.')}</Text>}
                    {resolutionStatus === 'changed' && <output>{t('Some values changed. Choose again for the fields without a selection.')}</output>}
                    {conflictRows.length > 0 && (
                        <Button
                            size="sm"
                            variant="primary"
                            label={t('Apply choices')}
                            xstyle={[settingsStyles.button, settingsStyles.buttonPrimary]}
                            isDisabled={resolvingConflict || conflictChoices.length !== conflictRows.length}
                            onClick={async () => { await onApplyChoices(); }}
                        />
                    )}
                    <Button
                        size="sm"
                        variant="secondary"
                        label={t('Download runtime settings only')}
                        xstyle={[settingsStyles.button, settingsStyles.buttonSecondary]}
                        onClick={() => runtime?.downloadSettingsRecovery?.()}
                    />
                </section>
            )}
        </>
    );
}

type SettingsSaveStatusProps = {
    saveStatus: { kind: 'success' | 'info'; message: string } | null;
    hasRuntimeConflict: boolean;
};

export function SettingsSaveStatus({ saveStatus, hasRuntimeConflict }: SettingsSaveStatusProps) {
    if (!saveStatus) return null;
    return (
        <output
            className={`settings-status settings-status--success ${stylex.props(settingsStyles.status, settingsStyles.statusSuccess).className ?? ''}`}
            aria-live="polite"
        >
            {saveStatus.kind === 'success' && hasRuntimeConflict
                ? t('Settings form saved; runtime changes remain unsaved.')
                : saveStatus.message}
        </output>
    );
}
