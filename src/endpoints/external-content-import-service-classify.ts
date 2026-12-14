import type {
    ExternalContentDescriptor,
    UrlFailure,
    UrlClassification,
    IdClassification,
} from './external-content-import-service.ts';

function getUuidFromUrl(url: string | undefined) {
    const uuidRegex = /[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/;
    const matches = String(url ?? '').match(uuidRegex);
    return matches ? matches[0] : null;
}

function parseChubUrl(url: string | undefined): { id: string; type: 'character' | 'lorebook' } | null {
    const splitUrl = String(url ?? '').split('/');
    const length = splitUrl.length;

    if (length < 2) {
        return null;
    }

    let domainIndex = -1;
    splitUrl.forEach((part, index) => {
        if (part === 'www.chub.ai' || part === 'chub.ai' || part === 'www.characterhub.org' || part === 'characterhub.org') {
            domainIndex = index;
        }
    });

    const lastTwo = domainIndex !== -1 ? splitUrl.slice(domainIndex + 1) : splitUrl;
    const firstPart = lastTwo[0].toLowerCase();

    if (firstPart === 'characters' || firstPart === 'lorebooks') {
        const type = firstPart === 'characters' ? 'character' : 'lorebook';
        const id = type === 'character' ? lastTwo.slice(1).join('/') : lastTwo.join('/');
        return { id, type };
    }

    if (length === 2) {
        return {
            id: lastTwo.join('/'),
            type: 'character',
        };
    }

    return null;
}

function parseAICC(url: string | undefined) {
    try {
        const urlObject = new URL(url as string);
        const parts = urlObject.pathname.split('/').filter(Boolean);
        if (parts.length >= 2) {
            return `${parts[parts.length - 2]}/${parts[parts.length - 1]}`;
        }
    } catch {
        const parts = String(url ?? '').split('/').filter(Boolean);
        if (parts.length >= 2) {
            return `${parts[parts.length - 2]}/${parts[parts.length - 1]}`;
        }
    }

    return null;
}

function parseRisuUrl(url: string | undefined) {
    const pattern = /^https?:\/\/realm\.risuai\.net\/character\/([a-f0-9-]+)\/?$/i;
    const match = String(url ?? '').match(pattern);
    return match ? match[1] : null;
}

function isPerchanceUUID(uuid: string) {
    if (!uuid) {
        return false;
    }

    return /^\w+~[a-f0-9]{32}\.gz$/.test(uuid);
}

function parsePerchanceSlug(url: string | undefined) {
    return String(url ?? '').split('~')[1] || '';
}

function okDescriptor<T extends ExternalContentDescriptor>(descriptor: T): { ok: true; descriptor: T } {
    return { ok: true, descriptor };
}

function normalizeHost(host: string | undefined) {
    return String(host ?? '').trim().toLowerCase().replace(/\.$/, '');
}

function isExactHost(host: string | undefined, allowedHosts: readonly string[]) {
    const normalizedHost = normalizeHost(host);
    return allowedHosts.some(allowedHost => normalizedHost === normalizeHost(allowedHost));
}

export function unsupportedHost(url: string | undefined, host: string): { ok: false; failure: Extract<UrlFailure, { kind: 'unsupported_host' }> } {
    return {
        ok: false,
        failure: {
            kind: 'unsupported_host',
            host,
            url,
        },
    };
}

export function getHostFromUrl(url: string | undefined) {
    try {
        return normalizeHost(new URL(url as string).hostname);
    } catch {
        return '';
    }
}

export function isHostWhitelisted(host: string | undefined, allowlist: readonly string[] = []) {
    const normalizedHost = normalizeHost(host);
    return isExactHost(host, allowlist) || allowlist.some(allowedHost => {
        const normalizedAllowedHost = normalizeHost(allowedHost);
        if (!normalizedAllowedHost.startsWith('*.')) {
            return false;
        }
        const suffix = normalizedAllowedHost.slice(1);
        return normalizedHost.length > suffix.length && normalizedHost.endsWith(suffix);
    });
}

export function classifyExternalContentUrl(url: string, allowlist: readonly string[] = []): UrlClassification {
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

    if (isExactHost(host, ['pygmalion.chat', 'www.pygmalion.chat'])) {
        const id = getUuidFromUrl(url);
        return id
            ? okDescriptor({ source: 'pygmalion_character', type: 'character', id, url, host })
            : unsupportedHost(url, host);
    }

    if (isExactHost(host, ['janitorai.com', 'www.janitorai.com'])) {
        const id = getUuidFromUrl(url);
        return id
            ? okDescriptor({ source: 'janitor_character', type: 'character', id, url, host })
            : unsupportedHost(url, host);
    }

    if (isExactHost(host, ['aicharactercards.com', 'www.aicharactercards.com'])) {
        const id = parseAICC(url);
        return id
            ? okDescriptor({ source: 'aicc_character', type: 'character', id, url, host })
            : unsupportedHost(url, host);
    }

    if (isExactHost(host, ['chub.ai', 'www.chub.ai', 'characterhub.org', 'www.characterhub.org'])) {
        const chub = parseChubUrl(url);
        if (chub?.type === 'character') {
            return okDescriptor({ source: 'chub_character', type: 'character', id: chub.id, url, host });
        }
        if (chub?.type === 'lorebook') {
            return okDescriptor({ source: 'chub_lorebook', type: 'lorebook', id: chub.id, url, host });
        }
        return unsupportedHost(url, host);
    }

    if (isExactHost(host, ['realm.risuai.net'])) {
        const id = parseRisuUrl(url);
        return id
            ? okDescriptor({ source: 'risu_character', type: 'character', id, url, host })
            : unsupportedHost(url, host);
    }

    if (isExactHost(host, ['perchance.org', 'www.perchance.org'])) {
        const id = parsePerchanceSlug(url);
        return id
            ? okDescriptor({ source: 'perchance_character', type: 'character', id, url, host })
            : unsupportedHost(url, host);
    }

    if (isHostWhitelisted(host, allowlist)) {
        return okDescriptor({ source: 'generic_png', type: 'character', id: url, url, host });
    }

    return unsupportedHost(url, host);
}

export function classifyExternalContentId(id: string | undefined): IdClassification {
    const value = String(id ?? '');
    const isJanitor = value.includes('_character');
    const isPygmalion = !isJanitor && value.length === 36;
    const isAICC = value.startsWith('AICC/');
    const isPerchance = isPerchanceUUID(value);
    const uuidType = value.includes('lorebook') ? 'lorebook' : 'character';

    if (isPygmalion) {
        return okDescriptor({ source: 'pygmalion_character', type: 'character', id: value });
    }

    if (isJanitor) {
        return okDescriptor({ source: 'janitor_character', type: 'character', id: value.split('_')[0] });
    }

    if (isAICC) {
        const [, author, card] = value.split('/');
        return author && card
            ? okDescriptor({ source: 'aicc_character', type: 'character', id: `${author}/${card}` })
            : { ok: false, failure: { kind: 'invalid_artifact', source: 'aicc_character' } };
    }

    if (isPerchance) {
        return okDescriptor({ source: 'perchance_character', type: 'character', id: parsePerchanceSlug(value) });
    }

    if (uuidType === 'lorebook') {
        return okDescriptor({ source: 'chub_lorebook', type: 'lorebook', id: value });
    }

    return okDescriptor({ source: 'chub_character', type: 'character', id: value });
}
