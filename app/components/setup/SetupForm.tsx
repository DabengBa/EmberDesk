import { Button, Heading, Stack, Text, TextInput } from '@astryxdesign/core';
import type { FormEvent } from 'react';
import * as stylex from '@stylexjs/stylex';
import { setupMessages } from '@/lib/setup-helpers';
import { loginStyles } from '@/styles/login.styles';
import { SetupPasswordInput } from './SetupPasswordInput';
import { translate, useTranslated } from '../../lib/i18n/index.ts';

type SetupMode = 'fresh' | 'set-password';

type SetupFormProps = {
    form: any;
    mode: SetupMode;
    isSubmitting: boolean;
    isComplete: boolean;
    errorMessage: string;
    invalidField?: string | null;
    passwordVisible: boolean;
    confirmPasswordVisible: boolean;
    onHandleChange: () => void;
    onDisplayNameChange: () => void;
    onPasswordChange: () => void;
    onConfirmPasswordChange: () => void;
    onTogglePassword: () => void;
    onToggleConfirmPassword: () => void;
    onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

export function SetupForm({
    form,
    mode,
    isSubmitting,
    isComplete,
    errorMessage,
    invalidField,
    passwordVisible,
    confirmPasswordVisible,
    onHandleChange,
    onDisplayNameChange,
    onPasswordChange,
    onConfirmPasswordChange,
    onTogglePassword,
    onToggleConfirmPassword,
    onSubmit,
}: SetupFormProps) {
    useTranslated('');
    const isSetPasswordMode = mode === 'set-password';
    let buttonText = isSetPasswordMode ? translate('Set password and sign in') : translate('Create administrator account');

    if (isSubmitting) {
        buttonText = isSetPasswordMode ? setupMessages.setting : setupMessages.creating;
    }

    if (isComplete) {
        buttonText = setupMessages.setupComplete;
    }

    return (
        <Stack as="section" {...stylex.props(loginStyles.card)} id="setupCard" aria-labelledby="setup-title">
            <Stack as="header" xstyle={loginStyles.header}>
                <img src="/img/logo.png" alt="" {...stylex.props(loginStyles.logo)} />
                <Heading level={1} id="setup-title" {...stylex.props(loginStyles.headerTitle)}>{isSetPasswordMode ? translate('Set password') : translate('Initial setup')}</Heading>
            </Stack>

            <form id="setupForm" {...stylex.props(loginStyles.form)} noValidate onSubmit={onSubmit}>
                <Stack {...stylex.props(loginStyles.fieldGroup)}>
                    <form.Field name="handle">
                        {(field: any) => (
                            <Stack id="handleField" {...stylex.props(loginStyles.field, isSetPasswordMode && loginStyles.hidden)}>
                                <label htmlFor="handle" {...stylex.props(loginStyles.fieldLabel)}>{translate('Username')}</label>
                                <TextInput
                                    label={translate('Username')}
                                    isLabelHidden
                                    controlXstyle={loginStyles.input}
                                    id="handle"
                                    htmlName="handle"
                                    type="text"
                                    autoComplete="username"
                                    placeholder={translate('Please enter a username')}
                                    isRequired
                                    aria-required="true"
                                    aria-invalid={invalidField === 'handle' || undefined}
                                    aria-describedby={invalidField === 'handle' ? 'errorMessage' : undefined}
                                    value={field.state.value}
                                    onBlur={field.handleBlur}
                                    isDisabled={isSubmitting}
                                    onChange={value => {
                                        field.handleChange(value);
                                        onHandleChange();
                                    }}
                                />
                            </Stack>
                        )}
                    </form.Field>

                    <form.Field name="displayName">
                        {(field: any) => (
                            <Stack id="nameField" {...stylex.props(loginStyles.field, isSetPasswordMode && loginStyles.hidden)}>
                                <label htmlFor="name" {...stylex.props(loginStyles.fieldLabel)}>{translate('Display name')} <Text as="span" type="inherit" xstyle={loginStyles.labelNote}>{translate('(optional)')}</Text></label>
                                <TextInput
                                    label={translate('Display name')}
                                    isLabelHidden
                                    controlXstyle={loginStyles.input}
                                    id="name"
                                    htmlName="name"
                                    type="text"
                                    autoComplete="name"
                                    placeholder={translate('Leave empty to use the username')}
                                    aria-invalid={invalidField === 'displayName' || undefined}
                                    aria-describedby={invalidField === 'displayName' ? 'errorMessage' : undefined}
                                    value={field.state.value}
                                    onBlur={field.handleBlur}
                                    isDisabled={isSubmitting}
                                    onChange={value => {
                                        field.handleChange(value);
                                        onDisplayNameChange();
                                    }}
                                />
                            </Stack>
                        )}
                    </form.Field>
                </Stack>

                <Stack {...stylex.props(loginStyles.fieldGroup, loginStyles.fieldGroupSecurity)}>
                    <form.Field name="password">
                        {(field: any) => (
                            <SetupPasswordInput
                                id="password"
                                toggleId="passwordToggle"
                                label={translate('Password')}
                                placeholder={translate('Please enter a password')}
                                value={field.state.value}
                                visible={passwordVisible}
                                disabled={isSubmitting}
                                invalid={invalidField === 'password'}
                                describedBy="errorMessage"
                                onChange={event => {
                                    field.handleChange(event.target.value);
                                    onPasswordChange();
                                }}
                                onToggle={onTogglePassword}
                            />
                        )}
                    </form.Field>

                    <form.Field name="confirmPassword">
                        {(field: any) => (
                            <SetupPasswordInput
                                id="confirmPassword"
                                toggleId="confirmPasswordToggle"
                                label={translate('Confirm password')}
                                placeholder={translate('Please enter the password again')}
                                value={field.state.value}
                                visible={confirmPasswordVisible}
                                disabled={isSubmitting}
                                invalid={invalidField === 'confirmPassword'}
                                describedBy="errorMessage"
                                onChange={event => {
                                    field.handleChange(event.target.value);
                                    onConfirmPasswordChange();
                                }}
                                onToggle={onToggleConfirmPassword}
                            />
                        )}
                    </form.Field>
                </Stack>

                <Stack {...stylex.props(loginStyles.actions)}>
                    <Button type="submit" variant="primary" {...stylex.props(loginStyles.btn)} id="setupButton" isDisabled={isSubmitting} label={buttonText} />
                </Stack>
            </form>

            <Stack {...stylex.props(loginStyles.error, errorMessage ? loginStyles.errorVisible : null)} id="errorMessage" role="alert" aria-live="assertive">
                {errorMessage}
            </Stack>
        </Stack>
    );
}
