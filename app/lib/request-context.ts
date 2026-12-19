let token: string | undefined;
let refreshPromise: Promise<string | undefined> | null = null;

export function getRequestHeaders({ omitContentType = false }: { omitContentType?: boolean } = {}): Record<string, string> {
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-CSRF-Token': token as string,
    };

    if (omitContentType) {
        delete headers['Content-Type'];
    }

    return headers;
}

export async function loadCsrfToken(fetchImpl: typeof fetch = fetch): Promise<void> {
    const tokenResponse = await fetchImpl('/csrf-token');
    if (tokenResponse?.ok === false) {
        throw new Error(`Failed to load CSRF token: HTTP ${tokenResponse.status}`);
    }
    const tokenData = await tokenResponse.json() as { token?: string };
    token = tokenData.token;
}

/** Coalesce concurrent CSRF token refreshes so parallel 403 retries share one fetch. */
export function refreshCsrfToken(fetchImpl: typeof fetch = fetch): Promise<string | undefined> {
    if (!refreshPromise) {
        refreshPromise = Promise.resolve()
            .then(async () => {
                await loadCsrfToken(fetchImpl);
                return token;
            })
            .finally(() => {
                refreshPromise = null;
            });
    }
    return refreshPromise;
}

function withUpdatedCsrfHeader(headers: HeadersInit | undefined, nextToken: string | undefined): HeadersInit {
    const tokenValue = nextToken ?? '';
    if (headers instanceof Headers) {
        const cloned = new Headers(headers);
        cloned.set('X-CSRF-Token', tokenValue);
        return cloned;
    }
    if (Array.isArray(headers)) {
        const filtered = headers.filter(([key]) => String(key).toLowerCase() !== 'x-csrf-token');
        return [...filtered, ['X-CSRF-Token', tokenValue]];
    }
    const next: Record<string, string> = { ...(headers as Record<string, string> | undefined) };
    for (const key of Object.keys(next)) {
        if (key.toLowerCase() === 'x-csrf-token') delete next[key];
    }
    next['X-CSRF-Token'] = tokenValue;
    return next;
}

/**
 * Execute `fetch` and transparently refresh the CSRF token once if the server
 * rejects a stale token with HTTP 403 (`Invalid CSRF token`).
 */
export async function fetchWithCsrfRecovery(
    input: RequestInfo | URL,
    init: RequestInit = {},
    { fetchImpl = fetch }: { fetchImpl?: typeof fetch } = {},
): Promise<Response> {
    const response = await fetchImpl(input, init);
    if (response.status !== 403) return response;

    const body = await response.clone().text().catch(() => '');
    if (!/invalid csrf token/i.test(body)) return response;

    const nextToken = await refreshCsrfToken(fetchImpl);
    const retryInit: RequestInit = {
        ...init,
        headers: withUpdatedCsrfHeader(init?.headers, nextToken),
    };
    return fetchImpl(input, retryInit);
}
