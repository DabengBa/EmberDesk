import { fetchExternalResource } from './external-content-import-service.ts';
import type { FetchRequest, FetchResource } from './external-content-import-service.ts';

export const USER_AGENT = 'EmberDesk';
export type DownloadDependencies = { fetchExternalResource?: FetchResource };

export function reportProviderError(result: { statusText?: string; status?: number }, text: string, message: string): never {
    console.error('Chub returned error', result.statusText, text);
    throw new Error(message);
}

export async function fetchProviderResource({ url, options = undefined, source, stage, requireOk = false, fetchResource = fetchExternalResource }: FetchRequest & { fetchResource?: FetchResource }) {
    const result = await fetchResource({ url, options, source, stage, requireOk });

    if (!result.ok) {
        const error = new Error(result.failure?.kind ?? 'external fetch failed') as Error & { failure: typeof result.failure; response: typeof result.response };
        error.failure = result.failure;
        error.response = result.response;
        throw error;
    }

    return result.response;
}

export async function fetchChubMetadata(url: string, source: string, fetchResource: FetchResource, failureMessage: string) {
    const result = await fetchProviderResource({
        url,
        options: {
            method: 'GET',
            headers: { 'Accept': 'application/json', 'User-Agent': USER_AGENT },
        },
        source,
        stage: 'metadata',
        requireOk: true,
        fetchResource,
    });

    if (!result.ok) {
        reportProviderError(result, await result.text(), failureMessage);
    }

    return result;
}
