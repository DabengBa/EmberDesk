import { Button, Stack, Text } from '@astryxdesign/core';
import { createFileRoute } from '@tanstack/react-router';
import * as stylex from '@stylexjs/stylex';
import { useEffect, useState } from 'react';
import { SetupForm } from '@/components/setup/SetupForm';
import { loginStyles } from '@/styles/login.styles';
import { translate, useTranslated } from '../lib/i18n/index.ts';
import { freshSchema, setPasswordSchema, useSetupCsrfToken, useSetupForm, useSetupModeQuery, useSetupMutation } from './-setup-page-parts';

export const Route = createFileRoute('/setup')({
    component: SetupPage,
});

function SetupPage() {
    useTranslated('');
    const [passwordVisible, setPasswordVisible] = useState(false);
    const [confirmPasswordVisible, setConfirmPasswordVisible] = useState(false);
    const [setupError, setSetupError] = useState('');
    const [setupInvalidField, setSetupInvalidField] = useState<string | null>(null);
    const [setupComplete, setSetupComplete] = useState(false);

    const setupModeQuery = useSetupModeQuery();
    const { data: setupModeData } = setupModeQuery;
    const { ensure: ensureCsrfToken } = useSetupCsrfToken();

    const setupMode = setupModeData === 'set-password' ? 'set-password' : 'fresh';
    const activeSchema = setupMode === 'set-password' ? setPasswordSchema : freshSchema;

    const setupMutation = useSetupMutation(ensureCsrfToken, setupMode);
    const setupForm = useSetupForm({ activeSchema, setupMutation, setSetupError, setSetupInvalidField, setSetupComplete });

    useEffect(() => {
        if (setupModeData === 'complete') {
            window.location.href = '/login';
        }
    }, [setupModeData]);

    return (
        <Stack as="main" xstyle={loginStyles.page}>
            {setupModeQuery.isPending ? (
                <section {...stylex.props(loginStyles.card)} aria-busy="true">
                    <Text as="p" xstyle={loginStyles.fieldLabel}>{translate('Reading the installation status...')}</Text>
                </section>
            ) : setupModeQuery.isError ? (
                <section {...stylex.props(loginStyles.card)}>
                    <Text as="div" xstyle={[loginStyles.error, loginStyles.errorVisible]} role="alert">
                        {setupModeQuery.error instanceof Error ? setupModeQuery.error.message : translate('Could not read the installation status.')}
                    </Text>
                    <Stack direction="horizontal" xstyle={loginStyles.actions}>
                        <Button
                            type="button"
                            {...stylex.props(loginStyles.btn)}
                            isDisabled={setupModeQuery.isFetching}
                            onClick={() => void setupModeQuery.refetch()}
                            label={translate('Retry')}
                        />
                    </Stack>
                </section>
            ) : (
            <SetupForm
                form={setupForm}
                mode={setupMode}
                isSubmitting={setupMutation.isPending}
                isComplete={setupComplete}
                errorMessage={setupError}
                invalidField={setupInvalidField}
                passwordVisible={passwordVisible}
                confirmPasswordVisible={confirmPasswordVisible}
                onHandleChange={() => {
                    setupMutation.reset();
                    setSetupError('');
                    setSetupInvalidField(null);
                }}
                onDisplayNameChange={() => {
                    setupMutation.reset();
                    setSetupError('');
                    setSetupInvalidField(null);
                }}
                onPasswordChange={() => {
                    setupMutation.reset();
                    setSetupError('');
                    setSetupInvalidField(null);
                }}
                onConfirmPasswordChange={() => {
                    setupMutation.reset();
                    setSetupError('');
                    setSetupInvalidField(null);
                }}
                onTogglePassword={() => setPasswordVisible(current => !current)}
                onToggleConfirmPassword={() => setConfirmPasswordVisible(current => !current)}
                onSubmit={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    void setupForm.handleSubmit();
                }}
            />
            )}
        </Stack>
    );
}
