import fetch from 'node-fetch';
import { fetchExternalImport } from '../external-import-fetch.ts';
import type { RequestInit, Response } from 'node-fetch';

export type ExternalContentSource = 'pygmalion_character' | 'janitor_character' | 'aicc_character' | 'chub_character' | 'chub_lorebook' | 'risu_character' | 'perchance_character' | 'generic_png';
export type ExternalContentDescriptor = {
    id: string;
    url?: string;
    host?: string;
} & ({ source: 'chub_lorebook'; type: 'lorebook' } | { source: Exclude<ExternalContentSource, 'chub_lorebook'>; type: 'character' });
export type UrlFailure = { kind: 'invalid_url'; url: string | undefined } | { kind: 'unsupported_host'; host: string; url: string | undefined };
export type UrlClassification = { ok: true; descriptor: ExternalContentDescriptor & { url: string; host: string } } | { ok: false; failure: UrlFailure };
export type IdClassification = { ok: true; descriptor: ExternalContentDescriptor } | { ok: false; failure: { kind: 'invalid_artifact'; source: 'aicc_character' } };
export type FetchRequest = { url?: string; options?: RequestInit; source?: string; stage?: string; requireOk?: boolean };
export type FetchImplementation = typeof fetch;
export type ProviderFailure = { kind: 'provider_non_2xx'; source: string; stage: string; url: string | undefined; status: number | undefined; statusText: string | undefined };
export type NetworkFailure = { kind: 'network_error'; source: string; stage: string; url: string | undefined; message: string };
export type FetchResult =
    | { ok: true; response: Response; failure: ProviderFailure | null }
    | { ok: false; response: Response; failure: ProviderFailure }
    | { ok: false; response: null; failure: NetworkFailure };
export type FetchResource = (request: FetchRequest) => Promise<FetchResult>;
export type DownloadedArtifact = { buffer: Buffer; fileName: string; fileType?: string | null };
export type Downloader = (descriptor: ExternalContentDescriptor, dependencies: { fetchExternalResource: FetchResource }) => Promise<DownloadedArtifact | null | undefined>;
export type DownloadTrace = { source: string; stage: string; url: string | undefined; ok: boolean };
export type ArtifactResult =
    | { ok: true; artifact: DownloadedArtifact & { fileType: string | null | undefined; provider: ExternalContentSource; source: ExternalContentSource; type: ExternalContentDescriptor['type'] }; trace: DownloadTrace[] }
    | { ok: false; failure: { kind: 'unsupported_source'; source: ExternalContentSource | undefined } | { kind: 'invalid_artifact'; source: ExternalContentSource } | { kind: unknown; source: ExternalContentSource; message: string }; trace: DownloadTrace[] };
export type AssetValidation = { ok: true; host: string } | { ok: false; failure: UrlFailure };
export type AssetResult = { ok: true; host: string; response: Response } | { ok: false; failure: UrlFailure | ProviderFailure | NetworkFailure | { kind: 'invalid_artifact'; source: 'asset_download'; stage: 'asset'; url: string | undefined } };

// These are unchecked views, not validation: JS can throw primitives or values
// whose message/failure.kind are not strings. Optional property access is retained.
type ThrownValue = { message?: unknown; failure?: { kind?: unknown } } | null | undefined;

import {
    getHostFromUrl,
    isHostWhitelisted,
    unsupportedHost,
} from './external-content-import-service-classify.ts';
export { getHostFromUrl, isHostWhitelisted, classifyExternalContentUrl, classifyExternalContentId } from './external-content-import-service-classify.ts';


export async function fetchExternalResource({
    url,
    options = undefined,
    source = 'external',
    stage = 'artifact',
    requireOk = false,
    fetchImpl = fetchExternalImport,
}: FetchRequest & { fetchImpl?: FetchImplementation } = {}): Promise<FetchResult> {
    try {
        const response = await fetchImpl(url as string, options);
        if (requireOk && !response?.ok) {
            return {
                ok: false,
                response,
                failure: {
                    kind: 'provider_non_2xx',
                    source,
                    stage,
                    url,
                    status: response?.status,
                    statusText: response?.statusText,
                },
            };
        }

        return {
            ok: true,
            response,
            failure: response?.ok ? null : {
                kind: 'provider_non_2xx',
                source,
                stage,
                url,
                status: response?.status,
                statusText: response?.statusText,
            },
        };
    } catch (error) {
        const thrown = error as ThrownValue;
        return {
            ok: false,
            response: null,
            failure: {
                kind: 'network_error',
                source,
                stage,
                url,
                message: String(thrown?.message ?? error),
            },
        };
    }
}

export async function downloadExternalContentArtifact({
    descriptor,
    downloaders,
    fetchImpl = fetchExternalImport,
}: { descriptor?: ExternalContentDescriptor; downloaders?: Partial<Record<ExternalContentSource, Downloader>>; fetchImpl?: FetchImplementation } = {}): Promise<ArtifactResult> {
    const trace: DownloadTrace[] = [];
    // The descriptor's typed source is present after the guard; preserve the
    // original optional read for callers passing missing or unchecked values.
    const source = descriptor?.source as ExternalContentSource;
    const downloader = downloaders?.[source];

    if (!descriptor || typeof downloader !== 'function') {
        return {
            ok: false,
            failure: {
                kind: 'unsupported_source',
                source,
            },
            trace,
        };
    }

    const fetchResource: FetchResource = async (request) => {
        const result = await fetchExternalResource({
            ...request,
            source: request.source ?? source,
            fetchImpl,
        });
        trace.push({
            source: request.source ?? source,
            stage: request.stage ?? 'artifact',
            url: request.url,
            ok: result.ok,
        });
        return result;
    };

    try {
        const artifact = await downloader(descriptor, { fetchExternalResource: fetchResource });

        if (!artifact?.buffer || !artifact?.fileName) {
            return {
                ok: false,
                failure: {
                    kind: 'invalid_artifact',
                    source,
                },
                trace,
            };
        }

        return {
            ok: true,
            artifact: {
                provider: source,
                source,
                type: descriptor.type,
                fileName: artifact.fileName,
                fileType: artifact.fileType,
                buffer: artifact.buffer,
            },
            trace,
        };
    } catch (error) {
        const thrown = error as ThrownValue;
        return {
            ok: false,
            failure: {
                kind: thrown?.failure?.kind ?? 'unexpected_error',
                source,
                message: String(thrown?.message ?? error),
            },
            trace,
        };
    }
}

export async function downloadExternalAsset({
    url,
    allowlist = [],
    fetchImpl = fetchExternalImport,
}: { url?: string; allowlist?: readonly string[]; fetchImpl?: FetchImplementation } = {}): Promise<AssetResult> {
    const validation = validateExternalAssetUrl({ url, allowlist });

    if (!validation.ok) {
        return validation;
    }

    const result = await fetchExternalResource({
        url,
        source: 'asset_download',
        stage: 'asset',
        requireOk: true,
        fetchImpl,
    });

    if (!result.ok) {
        return {
            ok: false,
            failure: result.failure,
        };
    }

    if (result.response?.body === null) {
        return {
            ok: false,
            failure: {
                kind: 'invalid_artifact',
                source: 'asset_download',
                stage: 'asset',
                url,
            },
        };
    }

    return {
        ok: true,
        host: validation.host,
        response: result.response,
    };
}

export function validateExternalAssetUrl({
    url,
    allowlist = [],
}: { url?: string; allowlist?: readonly string[] } = {}): AssetValidation {
    const host = getHostFromUrl(url);

    if (!host) {
        return {
            ok: false,
            failure: {
                kind: 'invalid_url',
                url,
            },
        };
    }

    if (!isHostWhitelisted(host, allowlist)) {
        return unsupportedHost(url, host);
    }

    return {
        ok: true,
        host,
    };
}
