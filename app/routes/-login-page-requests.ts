import { useMutation, useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { formatLockoutMessage, getLoginErrorMessage, loginMessages } from '@/lib/login-helpers';

export class MessageError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'MessageError';
    }
}

export class LockoutError extends MessageError {
    retryAfter: number;

    constructor(retryAfter: number) {
        super(formatLockoutMessage(retryAfter));
        this.name = 'LockoutError';
        this.retryAfter = retryAfter;
    }
}

async function readJsonObject(response: Response, signal?: AbortSignal) {
    const data = await response.json().catch((error: unknown) => {
        if (signal?.aborted) throw signal.reason ?? error;
        return {};
    });
    return typeof data === 'object' && data !== null ? data as Record<string, unknown> : {};
}

export function useCsrfTokenQuery() {
    const query = useQuery({
        queryKey: ['login', 'csrf-token'],
        queryFn: async ({ signal }) => {
            const response = await fetch('/csrf-token', { signal });
            if (!response.ok) {
                throw new MessageError(loginMessages.genericError);
            }

            const data = await readJsonObject(response, signal);
            if (typeof data.token !== 'string' || data.token.length === 0) {
                throw new MessageError(loginMessages.genericError);
            }

            return data.token;
        },
        retry: false,
        staleTime: Number.POSITIVE_INFINITY,
    });
    const { data: csrfToken, error: csrfTokenError, refetch: refetchCsrfToken } = query;

    const ensure = async () => {
        if (typeof csrfToken === 'string' && csrfToken.length > 0) {
            return csrfToken;
        }

        const result = await refetchCsrfToken();
        if (typeof result.data === 'string' && result.data.length > 0) {
            return result.data;
        }

        throw result.error ?? csrfTokenError ?? new MessageError(loginMessages.genericError);
    };

    return { ensure };
}

export function useLoginMutation(ensureCsrfToken: () => Promise<string>) {
    return useMutation({
        mutationFn: async (values: z.infer<z.ZodObject<{ handle: z.ZodString; password: z.ZodString }>>) => {
            const csrfToken = await ensureCsrfToken();
            const response = await fetch('/api/users/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
                body: JSON.stringify({ handle: values.handle.trim(), password: values.password }),
            });

            if (!response.ok) {
                const errorData = await readJsonObject(response);
                if (response.status === 429) {
                    const retryAfterHeader = Number.parseInt(response.headers.get('Retry-After') || '60', 10);
                    throw new LockoutError(Number.isFinite(retryAfterHeader) ? retryAfterHeader : 60);
                }
                throw new MessageError(getLoginErrorMessage(errorData.error));
            }

            return readJsonObject(response);
        },
        retry: false,
    });
}

export function useRecoveryStep1Mutation(ensureCsrfToken: () => Promise<string>) {
    return useMutation({
        mutationFn: async (values: { handle: string }) => {
            const csrfToken = await ensureCsrfToken();
            const response = await fetch('/api/users/recover-step1', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
                body: JSON.stringify({ handle: values.handle.trim() }),
            });
            if (!response.ok) throw new MessageError(getLoginErrorMessage((await readJsonObject(response)).error));
            return readJsonObject(response);
        },
        retry: false,
    });
}

export function useRecoveryStep2Mutation(ensureCsrfToken: () => Promise<string>) {
    return useMutation({
        mutationFn: async (values: { handle: string; code: string; newPassword: string }) => {
            const csrfToken = await ensureCsrfToken();
            const response = await fetch('/api/users/recover-step2', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
                body: JSON.stringify({ handle: values.handle.trim(), code: values.code.trim(), newPassword: values.newPassword }),
            });
            if (!response.ok) throw new MessageError(getLoginErrorMessage((await readJsonObject(response)).error));
            return readJsonObject(response);
        },
        retry: false,
    });
}
