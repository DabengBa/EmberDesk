import { Button, Stack, Text, TextInput } from '@astryxdesign/core';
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
                    <Stack xstyle={[settingsStyles.spanAll, settingsStyles.grid, settingsStyles.memoryShortFields]}>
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
                    </Stack>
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
                <Stack as="span" aria-hidden="true" xstyle={[settingsStyles.statusDot, providerStatus === 'online' && settingsStyles.statusDotConnected, providerStatus === 'error' && settingsStyles.statusDotError]} />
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
            <Stack xstyle={[settingsStyles.spanAll, settingsStyles.serviceGroup]}>
                <Stack direction="horizontal" xstyle={settingsStyles.headingRow}>
                    <label htmlFor="provider-secret-input" {...stylex.props(settingsStyles.fieldLabel)}>API Key</label>
                    {activeSecret && <Text as="span" xstyle={settingsStyles.statusLabel}>
                        <Stack as="span" aria-hidden="true" xstyle={[settingsStyles.statusDot, settingsStyles.statusDotConnected]} />
                        {t('Saved')}{typeof activeSecret.value === 'string' ? ` \u00b7 ${activeSecret.value.replaceAll('*', '\u2022')}` : ''}
                    </Text>}
                </Stack>

                <Stack direction="horizontal" xstyle={settingsStyles.inlineActions}>
                    <TextInput
                        type="password"
                        size="sm"
                        id="provider-secret-input"
                        htmlName="provider-secret-input"
                        label="API Key"
                        isLabelHidden
                        controlXstyle={[settingsStyles.input, settingsStyles.inlineActionsInput]}
                        placeholder={activeSecret ? t('Enter API key') : unifiedKeyPlaceholder}
                        value={providerSecretInput}
                        isDisabled={providerSecretActionBusy || providerActionBusy !== null}
                        onChange={onSecretInputChange}
                    />
                    <Button
                        size="sm"
                        variant="ghost"
                        label={t('Save key')}
                        xstyle={settingsStyles.button}
                        isDisabled={!providerSecretInput.trim() || providerSecretActionBusy || providerActionBusy !== null}
                        onClick={() => {
                            onProviderSecretAction({
                                key: currentSecretKey,
                                mode: 'save',
                                value: providerSecretInput,
                                successMessage: t('Provider API key saved.'),
                                clearInput: () => onClearSecretInput(),
                            });
                        }}
                    />
                    {activeSecret && <Button
                        size="sm"
                        variant="secondary"
                        label={t('Clear key')}
                        xstyle={[settingsStyles.button, settingsStyles.buttonSecondary, settingsStyles.clearSecret]}
                        isDisabled={providerSecretActionBusy || providerActionBusy !== null}
                        onClick={() => {
                            onProviderSecretAction({
                                key: currentSecretKey,
                                mode: 'clear',
                                value: '',
                                successMessage: t('Provider API key cleared.'),
                                clearInput: () => onClearSecretInput(),
                            });
                        }}
                    />}
                </Stack>
            </Stack>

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
            <Stack xstyle={settingsStyles.spanAll}><RubySwitch /></Stack>
            {canRunProviderActions ? (
                <Stack direction="horizontal" xstyle={[settingsStyles.spanAll, settingsStyles.serviceGroup, settingsStyles.inlineActions]}>
                    <Button
                        size="sm"
                        variant={isPristine ? 'primary' : 'secondary'}
                        id="provider-connect-button"
                        label={t(providerActionBusy === 'connect' ? 'Connecting\u2026' : 'Connect')}
                        xstyle={[settingsStyles.button, isPristine ? settingsStyles.buttonPrimary : settingsStyles.buttonSecondary]}
                        isDisabled={providerActionBusy !== null || providerSecretActionBusy}
                        onClick={() => { onProviderAction('connect'); }}
                    />
                    <Button
                        size="sm"
                        variant="secondary"
                        id="provider-test-button"
                        label={t(providerActionBusy === 'test' ? 'Testing\u2026' : 'Test')}
                        xstyle={[settingsStyles.button, settingsStyles.buttonSecondary]}
                        isDisabled={providerActionBusy !== null || providerSecretActionBusy}
                        onClick={() => { onProviderAction('test'); }}
                    />
                </Stack>
            ) : null}
        </SettingsSection>
    );
}
