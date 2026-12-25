import { Button, Heading, Stack, Text } from '@astryxdesign/core';
import type { FormEvent } from 'react';
import * as stylex from '@stylexjs/stylex';
import { loginStyles } from '@/styles/login.styles';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
type RecoveryFormProps = {
    form: any;
    recoveryVisible: boolean;
    currentStep: 1 | 2;
    isSubmitting: boolean;
    errorMessage: string;
    invalidField?: string | null;
    onHandleChange: () => void;
    onCodeChange: () => void;
    onNewPasswordChange: () => void;
    onSubmit: (event: FormEvent<HTMLFormElement>) => void;
    onCancel: () => void;
};

type RecoveryFieldProps = {
    form: any;
    name: string;
    id: string;
    label: string;
    inputType: string;
    autoComplete: string;
    placeholder: string;
    disabled: boolean;
    invalid?: boolean;
    describedBy?: string;
    extraInputProps?: Record<string, unknown>;
    onChange: (value: string) => void;
};

function RecoveryField({
    form,
    name,
    id,
    label,
    inputType,
    autoComplete,
    placeholder,
    disabled,
    invalid,
    describedBy,
    extraInputProps,
    onChange,
}: RecoveryFieldProps) {
    return <form.Field name={name}>
        {(field: any) => (
            <Stack {...stylex.props(loginStyles.field)}>
                <label htmlFor={id} {...stylex.props(loginStyles.fieldLabel)}>{translate(label)}</label>
                <input
                    {...stylex.props(loginStyles.input)}
                    id={id}
                    name={id}
                    type={inputType}
                    autoComplete={autoComplete}
                    placeholder={translate(placeholder)}
                    aria-invalid={invalid || undefined}
                    aria-describedby={describedBy}
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    disabled={disabled}
                    onChange={event => {
                        field.handleChange(event.target.value);
                        onChange(event.target.value);
                    }}
                    {...extraInputProps}
                />
            </Stack>
        )}
    </form.Field>;
}

export function RecoveryForm({
    form,
    recoveryVisible,
    currentStep,
    isSubmitting,
    errorMessage,
    invalidField,
    onHandleChange,
    onCodeChange,
    onNewPasswordChange,
    onSubmit,
    onCancel,
}: RecoveryFormProps) {
    useTranslated('');
    return (
        <Stack as="section" {...stylex.props(loginStyles.card, !recoveryVisible && loginStyles.hidden)} style={!recoveryVisible ? { display: 'none' } : undefined} id="recoveryCard" aria-labelledby="recovery-title">
            <Stack as="header" xstyle={loginStyles.header}>
                <img src="/img/logo.png" alt="" {...stylex.props(loginStyles.logo)} />
                <Heading level={1} id="recovery-title" {...stylex.props(loginStyles.headerTitle)}>{translate('Reset password')}</Heading>
            </Stack>

            <form id="recoveryForm" {...stylex.props(loginStyles.form)} noValidate onSubmit={onSubmit}>
                <Stack {...stylex.props(loginStyles.fieldStack)}>
                    <RecoveryField form={form} name="handle" id="recoverHandle" label="Username" inputType="text" autoComplete="username" placeholder="Please enter a username"
                        disabled={isSubmitting || currentStep === 2} invalid={invalidField === 'handle'}
                        describedBy={invalidField === 'handle' ? 'recoveryError' : undefined}
                        extraInputProps={{ required: true, 'aria-required': 'true' }}
                        onChange={onHandleChange} />
                </Stack>

                <Text as="p" {...stylex.props(loginStyles.recoveryNote)} id="recoveryCodeHint">
                    {translate('Recovery codes are printed to the server console. They are not sent by email or SMS; ask your administrator for one.')}
                </Text>

                <Stack id="recoveryStep1" {...stylex.props(loginStyles.actions, currentStep !== 1 && loginStyles.hidden)} style={currentStep !== 1 ? { display: 'none' } : undefined}>
                    <Button type="submit" variant="primary" {...stylex.props(loginStyles.btn)} id="sendCodeBtn" isDisabled={isSubmitting} aria-describedby="recoveryCodeHint" label={translate('Generate recovery code')} />
                </Stack>

                <Stack id="recoveryStep2" {...stylex.props(currentStep !== 2 && loginStyles.hidden)} style={currentStep !== 2 ? { display: 'none' } : undefined}>
                    <Stack {...stylex.props(loginStyles.fieldStack)}>
                        <RecoveryField form={form} name="code" id="recoveryCode" label="Recovery code" inputType="text" autoComplete="one-time-code" placeholder="000000"
                            disabled={isSubmitting} invalid={invalidField === 'code'}
                            describedBy={invalidField === 'code' ? 'recoveryError recoveryCodeHint' : 'recoveryCodeHint'}
                            extraInputProps={{ inputMode: 'numeric', maxLength: 6 }}
                            onChange={onCodeChange} />
                        <RecoveryField form={form} name="newPassword" id="newPassword" label="New password" inputType="password" autoComplete="new-password" placeholder="Please enter a new password"
                            disabled={isSubmitting} invalid={invalidField === 'newPassword'}
                            describedBy={invalidField === 'newPassword' ? 'recoveryError' : undefined}
                            extraInputProps={{}}
                            onChange={onNewPasswordChange} />
                    </Stack>
                    <Stack {...stylex.props(loginStyles.actions)}>
                        <Button type="submit" variant="primary" {...stylex.props(loginStyles.btn)} id="resetBtn" isDisabled={isSubmitting} label={translate('Reset password')} />
                    </Stack>
                </Stack>
            </form>

            <Stack {...stylex.props(loginStyles.error, errorMessage ? loginStyles.errorVisible : null)} id="recoveryError" role="alert" aria-live="assertive">
                {errorMessage}
            </Stack>

            <Button variant="ghost" {...stylex.props(loginStyles.forgot)} id="cancelRecovery" onClick={() => {
                onCancel();
            }} label={translate('Back to sign in')} />
        </Stack>
    );
}
