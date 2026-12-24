import { Heading } from '@astryxdesign/core';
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
                <div {...stylex.props(settingsStyles.status, settingsStyles.statusError)} role="alert">
                    <p>{t('Settings failed to load.')}</p>
                    <p>{settingsQueryError instanceof Error ? settingsQueryError.message : t('Check the service and try again.')}</p>
                    <button
                        type="button"
                        {...stylex.props(settingsStyles.button, settingsStyles.buttonSecondary)}
                        onClick={() => { onRetrySettings(); }}
                        disabled={settingsFetching}
                    >
                        {t('Reload settings')}
                    </button>
                </div>
            ) : null}

            {secretsError && !secretsPending ? (
                <div {...stylex.props(settingsStyles.status, settingsStyles.statusError)} role="alert">
                    <p>{t('Secret status could not be read. Regular settings fields are still editable.')}</p>
                    <p>{secretsQueryError instanceof Error ? secretsQueryError.message : t('Try again later.')}</p>
                    <button
                        type="button"
                        {...stylex.props(settingsStyles.button, settingsStyles.buttonSecondary)}
                        onClick={() => { onRetrySecrets(); }}
                        disabled={secretsFetching}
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
                    <Heading level={3} {...stylex.props(settingsStyles.sectionTitle)}>{t('Settings conflict')}</Heading>
                    {conflictRows.map(row => (
                        <fieldset key={row.id} {...stylex.props(settingsStyles.conflictRow)} data-testid={`settings-conflict-${row.path.join('.')}`} disabled={resolvingConflict}>
                            <legend>{conflictLabel(row.path)}</legend>
                            {(['mine', 'saved'] as const).map(use => (
                                <div key={use}>
                                    <label>
                                        <input type="radio" name={`conflict-${row.id}`}
                                            checked={conflictChoices.some(choice => choice.id === row.id && choice.use === use)}
                                            onChange={() => onConflictChoiceChange(row, use)}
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
                            onClick={async () => { await onApplyChoices(); }}>
                            {t('Apply choices')}
                        </button>
                    )}
                    <button type="button" {...stylex.props(settingsStyles.button, settingsStyles.buttonSecondary)} onClick={() => runtime?.downloadSettingsRecovery?.()}>
                        {t('Download runtime settings only')}
                    </button>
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
