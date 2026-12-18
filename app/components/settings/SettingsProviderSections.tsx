import { RubySwitch } from '../ruby/RubyCharacterInfo';
import * as stylex from '@stylexjs/stylex';
import { SettingField } from '@/components/settings/SettingField';
import { SettingsSection } from '@/components/settings/SettingsSection';
import { settingsStyles } from '@/styles/settings-surface.styles';
import { translate } from '../../lib/i18n/index.ts';

type FieldBindings = { form: any; [key: string]: unknown };
const t = (key: string) => translate(key, null);

function ProviderSectionBody({ fieldBindings }: { fieldBindings: FieldBindings }) {
    return (
        <SettingsSection
            id="settings-section-memory"
            title={t('Chat memory')}
        >
            <>
                    <SettingField
                        {...fieldBindings}
                        name="memory.enabled"
                        label={t('Summarize earlier conversation turns')}
                        description={t('When enabled, turns older than the recent window are summarized into text in the background. Original messages are kept and can be expanded from the summary card.')}
                        variant="toggle"
                    />
                    <div {...stylex.props(settingsStyles.spanAll, settingsStyles.grid, settingsStyles.memoryShortFields)}>
                    <SettingField
                        {...fieldBindings}
                        name="memory.keepTurns"
                        label={t('Recent turns kept in full')}
                        variant="number"
                        min={1}
                        step={1}
                    />
                    <SettingField
                        {...fieldBindings}
                        name="memory.maxTokens"
                        label={t('Max tokens per summary')}
                        variant="number"
                        min={1}
                        step={1}
                    />
                    <SettingField
                        {...fieldBindings}
                        name="memory.role"
                        label={t('Summary injection role')}
                        variant="select"
                        options={[
                            { value: 'system', label: t('System (narration recap)') },
                            { value: 'assistant', label: t('Assistant (the character remembers)') },
                            { value: 'user', label: t('User') },
                        ]}
                    />
                    </div>
                    <SettingField
                        {...fieldBindings}
                        name="memory.prompt"
                        label={t('Summary prompt')}
                        variant="textarea"
                        placeholder={t('You are a chat log summarizer…')}
                    />
                    <SettingField
                        {...fieldBindings}
                        name="memory.wrap"
                        variant="textarea"
                        label={t('Summary wrapper template')}
                        labelBadge="{{summary}}"
                        placeholder={`${t('[Earlier recap]')}\n{{summary}}`}
                    />
            </>
        </SettingsSection>
    );
}

export function ProviderMemorySection({ fieldBindings }: { fieldBindings: FieldBindings }) {
    return <ProviderSectionBody fieldBindings={fieldBindings} />;
}

type ProviderServiceSectionProps = {
    fieldBindings: FieldBindings;
    providerStatus: string;
    providerStatusLabel: string;
    activeSecret: { value?: unknown } | null;
    unifiedKeyPlaceholder: string;
    providerSecretInput: string;
    providerSecretActionBusy: boolean;
    providerActionBusy: string | null;
    currentSecretKey: string;
    canRunProviderActions: boolean;
    isPristine: boolean;
    onSecretInputChange: (value: string) => void;
    onClearSecretInput: () => void;
    onProviderSecretAction: (request: { key: string; mode: 'save' | 'clear'; value: string; successMessage: string; clearInput: () => void }) => void;
    onProviderAction: (action: 'connect' | 'test') => void;
};

export function ProviderServiceSection(props: ProviderServiceSectionProps) {
    const {
        fieldBindings, providerStatus, providerStatusLabel, activeSecret, unifiedKeyPlaceholder,
        providerSecretInput, providerSecretActionBusy, providerActionBusy, currentSecretKey,
        canRunProviderActions, isPristine, onSecretInputChange, onClearSecretInput, onProviderSecretAction, onProviderAction,
    } = props;
    return (
        <SettingsSection
            id="settings-section-service"
            title={t('Service')}
            status={<output {...stylex.props(settingsStyles.statusLabel)}>
                <span aria-hidden="true" {...stylex.props(settingsStyles.statusDot, providerStatus === 'online' && settingsStyles.statusDotConnected, providerStatus === 'error' && settingsStyles.statusDotError)} />
                {providerStatusLabel}
            </output>}
        >
            <SettingField
                {...fieldBindings}
                name="providers.customUrl"
                layout="wide"
                label={t('Endpoint URL')}
                placeholder="https://api.openai.com/v1"
            />
            <div {...stylex.props(settingsStyles.spanAll, settingsStyles.serviceGroup)}>
                <div {...stylex.props(settingsStyles.headingRow)}>
                    <label htmlFor="provider-secret-input" {...stylex.props(settingsStyles.fieldLabel)}>API Key</label>
                    {activeSecret && <span {...stylex.props(settingsStyles.statusLabel)}>
                        <span aria-hidden="true" {...stylex.props(settingsStyles.statusDot, settingsStyles.statusDotConnected)} />
                        {t('Saved')}{typeof activeSecret.value === 'string' ? ` \u00b7 ${activeSecret.value.replaceAll('*', '\u2022')}` : ''}
                    </span>}
                </div>

                <div {...stylex.props(settingsStyles.inlineActions)}>
                    <input
                        type="password"
                        id="provider-secret-input"
                        name="provider-secret-input"
                        {...stylex.props(settingsStyles.input, settingsStyles.inlineActionsInput)}
                        placeholder={activeSecret ? t('Enter API key') : unifiedKeyPlaceholder}
                        value={providerSecretInput}
                        disabled={providerSecretActionBusy || providerActionBusy !== null}
                        onChange={event => onSecretInputChange(event.target.value)}
                    />
                    <button
                        type="button"
                        {...stylex.props(settingsStyles.button)}
                        disabled={!providerSecretInput.trim() || providerSecretActionBusy || providerActionBusy !== null}
                        onClick={() => {
                            onProviderSecretAction({
                                key: currentSecretKey,
                                mode: 'save',
                                value: providerSecretInput,
                                successMessage: t('Provider API key saved.'),
                                clearInput: () => onClearSecretInput(),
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
                            onProviderSecretAction({
                                key: currentSecretKey,
                                mode: 'clear',
                                value: '',
                                successMessage: t('Provider API key cleared.'),
                                clearInput: () => onClearSecretInput(),
                            });
                        }}
                    >
                        {t('Clear key')}
                    </button>}
                </div>
            </div>

            <SettingField
                {...fieldBindings}
                name="providers.openaiModel"
                label={t('Model')}
                placeholder="gpt-5.2"
            />
            <SettingField
                {...fieldBindings}
                name="providers.fallbackProviderModel"
                label={t('Background model')}
                placeholder="gpt-4.1-mini"
            />
            <div {...stylex.props(settingsStyles.spanAll)}><RubySwitch /></div>
            {canRunProviderActions ? (
                <div {...stylex.props(settingsStyles.spanAll, settingsStyles.serviceGroup, settingsStyles.inlineActions)}>
                    <button
                        type="button"
                        id="provider-connect-button"
                        {...stylex.props(settingsStyles.button, isPristine ? settingsStyles.buttonPrimary : settingsStyles.buttonSecondary)}
                        disabled={providerActionBusy !== null || providerSecretActionBusy}
                        onClick={() => { onProviderAction('connect'); }}
                    >
                        {t(providerActionBusy === 'connect' ? 'Connecting\u2026' : 'Connect')}
                    </button>
                    <button
                        type="button"
                        id="provider-test-button"
                        {...stylex.props(settingsStyles.button, settingsStyles.buttonSecondary)}
                        disabled={providerActionBusy !== null || providerSecretActionBusy}
                        onClick={() => { onProviderAction('test'); }}
                    >
                        {t(providerActionBusy === 'test' ? 'Testing\u2026' : 'Test')}
                    </button>
                </div>
            ) : null}
        </SettingsSection>
    );
}
