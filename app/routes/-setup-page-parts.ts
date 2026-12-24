import { useForm } from '@tanstack/react-form';
import { useMutation, useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { translate } from '../lib/i18n/index.ts';
import { buildSetupRequestBody, getSetupErrorMessage, setupMessages } from '@/lib/setup-helpers';

export const freshSchema = z.object({
    handle: z.string().trim().min(1, setupMessages.handleRequired),
    displayName: z.string(),
    password: z.string().min(1, setupMessages.passwordRequired),
    confirmPassword: z.string(),
}).refine(data => data.password === data.confirmPassword, { message: setupMessages.passwordMismatch, path: ['confirmPassword'] });

export const setPasswordSchema = z.object({
    handle: z.string(),
    displayName: z.string(),
    password: z.string().min(1, setupMessages.passwordRequired),
    confirmPassword: z.string(),
}).refine(data => data.password === data.confirmPassword, { message: setupMessages.passwordMismatch, path: ['confirmPassword'] });

class MessageError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'MessageError';
    }
}

function getSchemaErrorMessage(schema: z.ZodTypeAny, values: unknown) {
    const parsed = schema.safeParse(values);
    if (parsed.success) return setupMessages.genericError;
    const flattenedErrors = Object.values(parsed.error.flatten().fieldErrors).flat().filter((message): message is string => typeof message === 'string' && message.length > 0);
    return flattenedErrors[0] ?? parsed.error.issues[0]?.message ?? setupMessages.genericError;
}

const SETUP_FIELD_IDS: Record<string, string> = { handle: 'handle', displayName: 'name', password: 'password', confirmPassword: 'confirmPassword' };

function focusFirstInvalidField(schema: z.ZodTypeAny, values: unknown) {
    const parsed = schema.safeParse(values);
    if (parsed.success) return null;
    for (const issue of parsed.error.issues) {
        const fieldName = typeof issue.path[0] === 'string' ? issue.path[0] : undefined;
        const targetId = fieldName ? SETUP_FIELD_IDS[fieldName] : undefined;
        if (targetId) {
            document.getElementById(targetId)?.focus();
            return fieldName ?? null;
        }
    }
    return null;
}

function getDisplayErrorMessage(error: unknown) {
    return error instanceof MessageError ? error.message : String(error);
}

async function readJsonObject(response: Response, signal?: AbortSignal) {
    const data = await response.json().catch((error: unknown) => {
        if (signal?.aborted) throw signal.reason ?? error;
        return {};
    });
    return typeof data === 'object' && data !== null ? data as Record<string, unknown> : {};
}

export function useSetupModeQuery() {
    return useQuery({
        queryKey: ['setup', 'mode'],
        queryFn: async ({ signal }) => {
            const response = await fetch('/api/users/setup-mode', { signal }).catch((error: unknown) => {
                if (signal.aborted) throw signal.reason ?? error;
                throw new MessageError(translate('Could not read the installation status.'));
            });
            if (!response.ok) throw new MessageError(translate('Could not read the installation status.'));
            const data = await readJsonObject(response, signal);
            if (data.mode === 'complete') return 'complete' as const;
            return data.mode === 'set-password' ? 'set-password' as const : 'fresh' as const;
        },
        retry: false,
    });
}

export function useSetupCsrfToken() {
    const query = useQuery({
        queryKey: ['setup', 'csrf-token'],
        queryFn: async ({ signal }) => {
            const response = await fetch('/csrf-token', { signal });
            if (!response.ok) throw new MessageError(setupMessages.genericError);
            const data = await readJsonObject(response, signal);
            if (typeof data.token !== 'string' || data.token.length === 0) throw new MessageError(setupMessages.genericError);
            return data.token;
        },
        retry: false,
        staleTime: Number.POSITIVE_INFINITY,
    });
    const { data: csrfToken, error: csrfTokenError, refetch: refetchCsrfToken } = query;
    const ensure = async () => {
        if (typeof csrfToken === 'string' && csrfToken.length > 0) return csrfToken;
        const result = await refetchCsrfToken();
        if (typeof result.data === 'string' && result.data.length > 0) return result.data;
        throw result.error ?? csrfTokenError ?? new MessageError(setupMessages.genericError);
    };
    return { ensure };
}

export function useSetupMutation(ensureCsrfToken: () => Promise<string>, setupMode: 'fresh' | 'set-password') {
    return useMutation({
        mutationFn: async (values: { handle: string; displayName: string; password: string; confirmPassword: string }) => {
            const csrfToken = await ensureCsrfToken();
            const response = await fetch('/api/users/setup', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
                body: JSON.stringify(buildSetupRequestBody(setupMode, { handle: values.handle.trim(), name: values.displayName.trim(), password: values.password })),
            });
            if (!response.ok) {
                const errorData = await readJsonObject(response);
                if (response.status === 403 && errorData.error === 'Setup already completed') {
                    window.location.href = '/login';
                    return null;
                }
                throw new MessageError(getSetupErrorMessage(errorData.error));
            }
            return readJsonObject(response);
        },
        retry: false,
    });
}

export type SetupFormValues = { handle: string; displayName: string; password: string; confirmPassword: string };
export type SetupFormSchema = typeof freshSchema | typeof setPasswordSchema;

export function useSetupForm(args: {
    activeSchema: SetupFormSchema;
    setupMutation: { mutateAsync(value: SetupFormValues): Promise<{ handle?: unknown } | null> };
    setSetupError: (value: string) => void;
    setSetupInvalidField: (value: string | null) => void;
    setSetupComplete: (value: boolean) => void;
}) {
    const { activeSchema, setupMutation, setSetupError, setSetupInvalidField, setSetupComplete } = args;
    return useForm({
        canSubmitWhenInvalid: true,
        defaultValues: { handle: '', displayName: '', password: '', confirmPassword: '' },
        validators: { onChange: activeSchema, onSubmit: activeSchema },
        onSubmitInvalid: ({ value }) => {
            setSetupError(getSchemaErrorMessage(activeSchema, value));
            setSetupInvalidField(focusFirstInvalidField(activeSchema, value));
        },
        onSubmit: async ({ value }) => {
            setSetupError('');
            setSetupInvalidField(null);
            try {
                const data = await setupMutation.mutateAsync(value);
                if (data && typeof data.handle === 'string' && data.handle.length > 0) {
                    setSetupComplete(true);
                    window.location.href = '/';
                }
            } catch (error) {
                setSetupComplete(false);
                setSetupError(getDisplayErrorMessage(error));
            }
        },
    });
}
