import { Stack } from '@astryxdesign/core';
import { createFileRoute } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { formatLockoutMessage } from '@/lib/login-helpers';
import { useCsrfTokenQuery, useLoginMutation, useRecoveryStep1Mutation, useRecoveryStep2Mutation } from './-login-page-requests';
import { useLoginForm, useRecoveryForm } from './-login-page-forms';
import { useLockoutCountdown, useRecoveryFocus } from './-login-page-effects';
import { LoginForm } from '@/components/login/LoginForm';
import { RecoveryForm } from '@/components/login/RecoveryForm';
import { loginStyles } from '@/styles/login.styles';

export const Route = createFileRoute('/login')({
    component: LoginPage,
});

function LoginPage() {
    const [passwordVisible, setPasswordVisible] = useState(false);
    const [recoveryStep, setRecoveryStep] = useState<1 | 2>(1);
    const [loginError, setLoginError] = useState('');
    const [recoveryError, setRecoveryError] = useState('');
    const [loginInvalidField, setLoginInvalidField] = useState<string | null>(null);
    const [recoveryInvalidField, setRecoveryInvalidField] = useState<string | null>(null);
    const [loginVisible, setLoginVisible] = useState(true);
    const [lockoutSeconds, setLockoutSeconds] = useState<number | null>(null);

    const { ensure: ensureCsrfToken } = useCsrfTokenQuery();

    const loginMutation = useLoginMutation(ensureCsrfToken);
    const recoveryStep1Mutation = useRecoveryStep1Mutation(ensureCsrfToken);
    const recoveryStep2Mutation = useRecoveryStep2Mutation(ensureCsrfToken);

    const loginForm = useLoginForm({ loginMutation, setLoginError, setLoginInvalidField, setLockoutSeconds });
    const recoveryForm = useRecoveryForm({ recoveryStep, recoveryStep1Mutation, recoveryStep2Mutation, setRecoveryError, setRecoveryInvalidField, setRecoveryStep, showLogin: () => showLogin() });

    const [previousLockoutSeconds, setPreviousLockoutSeconds] = useState(lockoutSeconds);
    if (previousLockoutSeconds !== lockoutSeconds) {
        setPreviousLockoutSeconds(lockoutSeconds);
        if (lockoutSeconds === null || lockoutSeconds <= 1) {
            setLoginError('');
        } else {
            setLoginError(formatLockoutMessage(lockoutSeconds));
        }
    }

    const isLockedOut = lockoutSeconds !== null;
    const wasLoginVisibleRef = useRef(true);
    useLockoutCountdown(lockoutSeconds, setLockoutSeconds, isLockedOut);
    useRecoveryFocus(wasLoginVisibleRef, loginVisible, recoveryStep);

    function showRecovery() {
        setLoginVisible(false);
        setRecoveryStep(1);
        setRecoveryError('');
        recoveryStep1Mutation.reset();
        recoveryStep2Mutation.reset();
        recoveryForm.setFieldValue('handle', loginForm.state.values.handle);
        recoveryForm.setFieldValue('code', '');
        recoveryForm.setFieldValue('newPassword', '');
    }

    function showLogin() {
        setLoginVisible(true);
        setRecoveryStep(1);
        setRecoveryError('');
        recoveryStep1Mutation.reset();
        recoveryStep2Mutation.reset();
        recoveryForm.setFieldValue('code', '');
        recoveryForm.setFieldValue('newPassword', '');
    }

    return (
        <Stack as="main" xstyle={loginStyles.page}>
            <LoginForm
                form={loginForm}
                passwordVisible={passwordVisible}
                loginVisible={loginVisible}
                isSubmitting={loginMutation.isPending}
                isLockedOut={isLockedOut}
                errorMessage={loginError}
                invalidField={loginInvalidField}
                onHandleChange={() => {
                    loginMutation.reset();
                    setLoginInvalidField(null);
                    if (lockoutSeconds === null) {
                        setLoginError('');
                    }
                }}
                onPasswordChange={() => {
                    loginMutation.reset();
                    setLoginInvalidField(null);
                    if (lockoutSeconds === null) {
                        setLoginError('');
                    }
                }}
                onTogglePassword={() => setPasswordVisible(current => !current)}
                onSubmit={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    void loginForm.handleSubmit();
                }}
                onShowRecovery={showRecovery}
            />

            <RecoveryForm
                form={recoveryForm}
                recoveryVisible={!loginVisible}
                currentStep={recoveryStep}
                isSubmitting={recoveryStep1Mutation.isPending || recoveryStep2Mutation.isPending}
                errorMessage={recoveryError}
                invalidField={recoveryInvalidField}
                onHandleChange={() => {
                    recoveryStep1Mutation.reset();
                    recoveryStep2Mutation.reset();
                    setRecoveryError('');
                    setRecoveryInvalidField(null);
                }}
                onCodeChange={() => {
                    recoveryStep2Mutation.reset();
                    setRecoveryError('');
                    setRecoveryInvalidField(null);
                }}
                onNewPasswordChange={() => {
                    recoveryStep2Mutation.reset();
                    setRecoveryError('');
                    setRecoveryInvalidField(null);
                }}
                onSubmit={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    void recoveryForm.handleSubmit();
                }}
                onCancel={showLogin}
            />
        </Stack>
    );
}
