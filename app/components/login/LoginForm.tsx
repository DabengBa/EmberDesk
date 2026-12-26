import { Button, Heading, Stack, TextInput } from '@astryxdesign/core';
import type { FormEvent } from 'react';
import * as stylex from '@stylexjs/stylex';
import { loginStyles } from '@/styles/login.styles';
import { PasswordInput } from './PasswordInput';
import { loginMessages } from '@/lib/login-helpers';
import { translate, useTranslated } from '../../lib/i18n/index.ts';

type LoginFormProps = {
    form: any;
    passwordVisible: boolean;
    loginVisible: boolean;
    isSubmitting: boolean;
    isLockedOut: boolean;
    errorMessage: string;
    invalidField?: string | null;
    onHandleChange: () => void;
    onPasswordChange: () => void;
    onTogglePassword: () => void;
    onSubmit: (event: FormEvent<HTMLFormElement>) => void;
    onShowRecovery: () => void;
};

export function LoginForm({
    form,
    passwordVisible,
    loginVisible,
    isSubmitting,
    isLockedOut,
    errorMessage,
    invalidField,
    onHandleChange,
    onPasswordChange,
    onTogglePassword,
    onSubmit,
    onShowRecovery,
}: LoginFormProps) {
    useTranslated('');
    const controlsDisabled = isSubmitting || isLockedOut;
    const buttonLabel = isSubmitting
        ? loginMessages.signingIn
        : isLockedOut
            ? translate('Locked')
            : translate('Sign in');

    return (
        <Stack as="section" {...stylex.props(loginStyles.card, !loginVisible && loginStyles.hidden)} id="loginCard" aria-labelledby="login-title">
            <Stack as="header" xstyle={loginStyles.header}>
                <img src="/img/logo.png" alt="" {...stylex.props(loginStyles.logo)} />
                <Heading level={1} id="login-title" {...stylex.props(loginStyles.headerTitle)}>EmberDesk</Heading>
            </Stack>

            <form id="loginForm" {...stylex.props(loginStyles.form)} noValidate onSubmit={onSubmit}>
                <Stack {...stylex.props(loginStyles.fieldStack)}>
                    <form.Field name="handle">
                        {(field: any) => (
                            <Stack {...stylex.props(loginStyles.field)} id="handleField">
                                <label htmlFor="handle" {...stylex.props(loginStyles.fieldLabel)}>{translate('Username')}</label>
                                <TextInput
                                    label={translate('Username')}
                                    isLabelHidden
                                    controlXstyle={loginStyles.input}
                                    id="handle"
                                    htmlName="handle"
                                    type="text"
                                    autoComplete="username"
                                    placeholder={loginMessages.handleRequired}
                                    isRequired
                                    aria-required="true"
                                    aria-invalid={invalidField === 'handle' || undefined}
                                    aria-describedby={invalidField === 'handle' ? 'errorMessage' : undefined}
                                    value={field.state.value}
                                    onBlur={field.handleBlur}
                                    onChange={value => {
                                        field.handleChange(value);
                                        onHandleChange();
                                    }}
                                    isDisabled={controlsDisabled}
                                />
                            </Stack>
                        )}
                    </form.Field>

                    <form.Field name="password">
                        {(field: any) => (
                            <PasswordInput
                                id="password"
                                name="password"
                                toggleId="passwordToggle"
                                label={translate('Password')}
                                autoComplete="current-password"
                                placeholder={translate('Please enter a password')}
                                value={field.state.value}
                                visible={passwordVisible}
                                disabled={controlsDisabled}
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
                </Stack>

                <Stack {...stylex.props(loginStyles.actions)}>
                    <Button type="submit" variant="primary" {...stylex.props(loginStyles.btn)} id="loginButton" isDisabled={controlsDisabled} label={buttonLabel} />
                </Stack>
            </form>

            <Stack {...stylex.props(loginStyles.error, errorMessage ? loginStyles.errorVisible : null)} id="errorMessage" role="alert" aria-live="assertive">
                {errorMessage}
            </Stack>

            <Button variant="ghost" {...stylex.props(loginStyles.forgot)} id="forgotLink" onClick={() => {
                onShowRecovery();
            }} label={translate('Forgot your password?')} />
        </Stack>
    );
}
