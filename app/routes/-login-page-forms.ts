import { useForm } from '@tanstack/react-form';
import { z } from 'zod';
import { buildHomeRedirectUrl, loginMessages } from '@/lib/login-helpers';
import { LockoutError, MessageError } from './-login-page-requests';

export const loginSchema = z.object({ handle: z.string().trim().min(1, loginMessages.handleRequired), password: z.string() });
const recoveryStep1Schema = z.object({ handle: z.string().trim().min(1, loginMessages.handleRequired), code: z.string(), newPassword: z.string() });
export const recoveryStep2Schema = z.object({
    handle: z.string().trim().min(1, loginMessages.handleRequired),
    code: z.string().trim().min(1, loginMessages.codeRequired),
    newPassword: z.string(),
});

const LOGIN_FIELD_IDS: Record<string, string> = { handle: 'handle', password: 'password' };
const RECOVERY_FIELD_IDS: Record<string, string> = { handle: 'recoverHandle', code: 'recoveryCode', newPassword: 'newPassword' };

function getSchemaErrorMessage(schema: z.ZodTypeAny, values: unknown) {
    const parsed = schema.safeParse(values);
    if (parsed.success) return loginMessages.genericError;
    const flattenedErrors = Object.values(parsed.error.flatten().fieldErrors).flat().filter((message): message is string => typeof message === 'string' && message.length > 0);
    return flattenedErrors[0] ?? parsed.error.issues[0]?.message ?? loginMessages.genericError;
}

function focusFirstInvalidField(schema: z.ZodTypeAny, values: unknown, fieldIds: Record<string, string>) {
    const parsed = schema.safeParse(values);
    if (parsed.success) return null;
    for (const issue of parsed.error.issues) {
        const fieldName = typeof issue.path[0] === 'string' ? issue.path[0] : undefined;
        const targetId = fieldName ? fieldIds[fieldName] : undefined;
        if (targetId) {
            document.getElementById(targetId)?.focus();
            return fieldName ?? null;
        }
    }
    return null;
}

function getDisplayErrorMessage(error: unknown) {
    if (error instanceof MessageError) return error.message;
    return String(error);
}

export function useLoginForm(args: {
    loginMutation: { mutateAsync(value: z.infer<typeof loginSchema>): Promise<Record<string, unknown>> };
    setLoginError: (value: string) => void;
    setLoginInvalidField: (value: string | null) => void;
    setLockoutSeconds: (value: number | null) => void;
}) {
    const { loginMutation, setLoginError, setLoginInvalidField, setLockoutSeconds } = args;
    return useForm({
        canSubmitWhenInvalid: true,
        defaultValues: { handle: '', password: '' },
        validators: { onChange: loginSchema, onSubmit: loginSchema },
        onSubmitInvalid: ({ value }) => {
            setLoginError(getSchemaErrorMessage(loginSchema, value));
            setLoginInvalidField(focusFirstInvalidField(loginSchema, value, LOGIN_FIELD_IDS));
        },
        onSubmit: async ({ value }) => {
            setLoginError('');
            setLoginInvalidField(null);
            try {
                const data = await loginMutation.mutateAsync(value);
                if (typeof data.handle === 'string' && data.handle.length > 0) window.location.href = buildHomeRedirectUrl(window.location.href);
            } catch (error) {
                if (error instanceof LockoutError) {
                    setLockoutSeconds(error.retryAfter);
                    setLoginError(error.message);
                    return;
                }
                setLoginError(getDisplayErrorMessage(error));
            }
        },
    });
}

export function useRecoveryForm(args: {
    recoveryStep: 1 | 2;
    recoveryStep1Mutation: { mutateAsync(value: { handle: string }): Promise<unknown> };
    recoveryStep2Mutation: { mutateAsync(value: z.infer<typeof recoveryStep2Schema>): Promise<unknown> };
    setRecoveryError: (value: string) => void;
    setRecoveryInvalidField: (value: string | null) => void;
    setRecoveryStep: (value: 1 | 2) => void;
    showLogin: () => void;
}) {
    const { recoveryStep, recoveryStep1Mutation, recoveryStep2Mutation, setRecoveryError, setRecoveryInvalidField, setRecoveryStep, showLogin } = args;
    const activeRecoverySchema = recoveryStep === 1 ? recoveryStep1Schema : recoveryStep2Schema;
    return useForm({
        canSubmitWhenInvalid: true,
        defaultValues: { handle: '', code: '', newPassword: '' },
        validators: { onChange: activeRecoverySchema, onSubmit: activeRecoverySchema },
        onSubmitInvalid: ({ value }) => {
            setRecoveryError(getSchemaErrorMessage(activeRecoverySchema, value));
            setRecoveryInvalidField(focusFirstInvalidField(activeRecoverySchema, value, RECOVERY_FIELD_IDS));
        },
        onSubmit: async ({ value }) => {
            setRecoveryError('');
            setRecoveryInvalidField(null);
            try {
                if (recoveryStep === 1) {
                    await recoveryStep1Mutation.mutateAsync({ handle: value.handle });
                    setRecoveryStep(2);
                    return;
                }
                await recoveryStep2Mutation.mutateAsync(value);
                showLogin();
            } catch (error) {
                setRecoveryError(getDisplayErrorMessage(error));
            }
        },
    });
}
