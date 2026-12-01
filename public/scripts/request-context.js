let token;
let refreshPromise = null;

export function getRequestHeaders({ omitContentType = false } = {}) {
    const headers = {
        'Content-Type': 'application/json',
        'X-CSRF-Token': token,
    };

    if (omitContentType) {
        delete headers['Content-Type'];
    }

    return headers;
}

export async function loadCsrfToken(fetchImpl = fetch) {
    const tokenResponse = await fetchImpl('/csrf-token');
    if (tokenResponse?.ok === false) {
        throw new Error(`Failed to load CSRF token: HTTP ${tokenResponse.status}`);
    }
    const tokenData = await tokenResponse.json();
    token = tokenData.token;
}

/** Coalesce concurrent CSRF token refreshes so parallel 403 retries share one fetch. */
export function refreshCsrfToken(fetchImpl = fetch) {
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

function withUpdatedCsrfHeader(headers, nextToken) {
    if (headers instanceof Headers) {
        const cloned = new Headers(headers);
        cloned.set('X-CSRF-Token', nextToken);
        return cloned;
    }
    if (Array.isArray(headers)) {
        const filtered = headers.filter(([key]) => String(key).toLowerCase() !== 'x-csrf-token');
        return [...filtered, ['X-CSRF-Token', nextToken]];
    }
    const next = { ...(headers ?? {}) };
    for (const key of Object.keys(next)) {
        if (key.toLowerCase() === 'x-csrf-token') delete next[key];
    }
    next['X-CSRF-Token'] = nextToken;
    return next;
}

/**
 * Execute `fetch` and transparently refresh the CSRF token once if the server
 * rejects a stale token with HTTP 403 (`Invalid CSRF token`).
 */
export async function fetchWithCsrfRecovery(input, init = {}, { fetchImpl = fetch } = {}) {
    const response = await fetchImpl(input, init);
    if (response.status !== 403) return response;

    const body = await response.clone().text().catch(() => '');
    if (!/invalid csrf token/i.test(body)) return response;

    const nextToken = await refreshCsrfToken(fetchImpl);
    const retryInit = {
        ...init,
        headers: withUpdatedCsrfHeader(init?.headers, nextToken),
    };
    return fetchImpl(input, retryInit);
}
