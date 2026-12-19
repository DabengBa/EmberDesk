export interface AuthorizationBaseline {
    external_media_allowed_overrides: boolean;
    external_media_forbidden_overrides: boolean;
}

export interface AuthorizationOperationState {
    version: number;
    newCharacterId: string | null;
    successorVersion?: number;
    retired: boolean;
    allowed?: boolean;
    baseline?: AuthorizationBaseline;
}

type AuthorizationSettings = Record<string, any>;

const operationVersions = new WeakMap<object, Map<string, AuthorizationOperationState>>();
const pendingOperations = new WeakMap<object, Map<string, number>>();

function clearAuthorizationKeys(settings: AuthorizationSettings, characterId: string): void {
    for (const key of ['external_media_allowed_overrides', 'external_media_forbidden_overrides'] as const) {
        if (Array.isArray(settings[key])) {
            settings[key] = settings[key].filter((id: unknown) => id !== characterId);
        }
    }
}

function rollbackOptimisticAuthorization(
    settings: AuthorizationSettings,
    characterId: string,
    baseline: AuthorizationBaseline,
): void {
    for (const key of ['external_media_allowed_overrides', 'external_media_forbidden_overrides'] as const) {
        const overrides = settings[key];
        if (!Array.isArray(overrides)) continue;
        const restored = overrides.filter((id: unknown) => id !== characterId);
        if (baseline[key]) restored.push(characterId);
        settings[key] = restored;
    }
}

function restoreAuthorizationIdentity(
    settings: AuthorizationSettings,
    characterId: string,
    hadPreviousIdentity: boolean,
    previousIdentity: unknown,
): void {
    const currentIdentities = settings.external_media_authorization_canonical_ids;
    const restored: Record<string, unknown> = (
        currentIdentities && typeof currentIdentities === 'object' && !Array.isArray(currentIdentities)
            ? { ...currentIdentities }
            : {}
    );
    if (hadPreviousIdentity) restored[characterId] = previousIdentity;
    else delete restored[characterId];
    if (Object.keys(restored).length) settings.external_media_authorization_canonical_ids = restored;
    else delete settings.external_media_authorization_canonical_ids;
}

function retireMovedAuthorization(
    settings: AuthorizationSettings,
    versions: Map<string, AuthorizationOperationState>,
    deps: {
        characterId: string;
        previousAllowed: unknown;
        previousForbidden: unknown;
        current: AuthorizationOperationState | undefined;
    },
): void {
    const { characterId, previousAllowed, previousForbidden, current } = deps;
    const movedTo = typeof current?.newCharacterId === 'string' ? current.newCharacterId : null;
    for (const [key, previous] of [
        ['external_media_allowed_overrides', previousAllowed],
        ['external_media_forbidden_overrides', previousForbidden],
    ] as const) {
        const overrides = settings[key];
        if (!Array.isArray(overrides)) continue;
        const heldSuccessor = Array.isArray(previous) && movedTo !== null && previous.includes(movedTo);
        const heldOld = Array.isArray(previous) && previous.includes(characterId);
        settings[key] = overrides.filter((id: unknown) => {
            if (id === characterId) return false;
            if (movedTo && id === movedTo) {
                return (versions.get(movedTo)?.version ?? 0) !== current?.successorVersion || heldSuccessor || heldOld;
            }
            return true;
        });
    }
}

function reconcileFailedAuthorization(
    settings: AuthorizationSettings,
    versions: Map<string, AuthorizationOperationState>,
    deps: {
        characterId: string;
        version: number;
        identityChanged: () => boolean;
        baseline: AuthorizationBaseline;
        hadPreviousIdentity: boolean;
        previousIdentity: unknown;
        allowed: boolean;
        previousAllowed: unknown;
        previousForbidden: unknown;
        invalidate: typeof invalidateCharacterExternalMediaAuthorization;
    },
    error: unknown,
): void {
    const { characterId, version, identityChanged } = deps;
    const current = versions.get(characterId);
    const superseded = (current?.version ?? 0) > version;
    const retired = current?.retired === true;
    const retireAuthFlag = Boolean(error && typeof error === 'object' && (error as { retireAuthorization?: unknown }).retireAuthorization === true);
    const identityChangedNow = identityChanged() || retireAuthFlag;
    if (retireAuthFlag && !superseded) {
        deps.invalidate(settings, characterId);
        clearAuthorizationKeys(settings, characterId);
    } else if (superseded && !retired) {
        // A newer operation owns this avatar key.
    } else if (!retired && !identityChangedNow) {
        rollbackOptimisticAuthorization(settings, characterId, deps.baseline);
        restoreAuthorizationIdentity(settings, characterId, deps.hadPreviousIdentity, deps.previousIdentity);
    } else if ((retired || identityChangedNow) && deps.allowed) {
        retireMovedAuthorization(settings, versions, { ...deps, current });
    }
}

export function captureCharacterAuthorizationClock(settings: AuthorizationSettings): Map<string, AuthorizationOperationState> {
    return new Map(operationVersions.get(settings) ?? []);
}

export function characterAuthorizationChangedSince(
    settings: AuthorizationSettings,
    characterId: string,
    clock: Map<string, AuthorizationOperationState>,
): boolean {
    return (operationVersions.get(settings)?.get(characterId)?.version ?? 0) !== (clock.get(characterId)?.version ?? 0)
        || (pendingOperations.get(settings)?.get(characterId) ?? 0) > 0;
}

export function hasPendingCharacterAuthorizationRevoke(
    settings: AuthorizationSettings,
    characterId: string,
): boolean {
    return (pendingOperations.get(settings)?.get(characterId) ?? 0) > 0
        && operationVersions.get(settings)?.get(characterId)?.allowed === false;
}

export function isCharacterAuthorizationRetired(
    settings: AuthorizationSettings,
    characterId: string,
): boolean {
    return operationVersions.get(settings)?.get(characterId)?.retired === true;
}

export function reconcileCharacterAuthorizationBaseline(
    settings: AuthorizationSettings,
    key: keyof AuthorizationBaseline,
    reported: string[],
    clock: Map<string, AuthorizationOperationState>,
    excludedIds: string[],
): void {
    for (const [characterId, current] of operationVersions.get(settings) ?? []) {
        if (
            !excludedIds.includes(characterId)
            && current.baseline
            && current.version === clock.get(characterId)?.version
            && (pendingOperations.get(settings)?.get(characterId) ?? 0) > 0
        ) {
            current.baseline[key] = reported.includes(characterId);
        }
    }
}

function versionsFor(settings: AuthorizationSettings): Map<string, AuthorizationOperationState> {
    let versions = operationVersions.get(settings);
    if (!versions) {
        versions = new Map();
        operationVersions.set(settings, versions);
    }
    return versions;
}

export function invalidateCharacterExternalMediaAuthorization(
    settings: AuthorizationSettings | null | undefined,
    characterId: string,
    { newCharacterId = null }: { newCharacterId?: string | null } = {},
): boolean {
    if (!settings || typeof settings !== 'object' || typeof characterId !== 'string' || !characterId) return false;
    const versions = versionsFor(settings);
    const current = versions.get(characterId);
    const normalizedNewId = typeof newCharacterId === 'string' && newCharacterId ? newCharacterId : null;
    versions.set(characterId, {
        version: (current?.version ?? 0) + 1,
        newCharacterId: normalizedNewId,
        successorVersion: normalizedNewId ? (versions.get(normalizedNewId)?.version ?? 0) : 0,
        retired: true,
    });
    return true;
}

export async function setCharacterExternalMediaAuthorization({
    settings,
    characterId,
    canonicalId,
    allowed,
    getCurrentCharacterId,
    getCurrentCharacterCanonicalId,
    save,
    refresh,
}: {
    settings: AuthorizationSettings | null | undefined;
    characterId: string;
    canonicalId?: string | null;
    allowed: boolean;
    getCurrentCharacterId: () => string | null | undefined;
    getCurrentCharacterCanonicalId?: (id: string) => string | null | undefined;
    save: (payload: { characterId: string; canonicalId: string | null; allowed: boolean }) => Promise<unknown> | unknown;
    refresh: () => Promise<unknown> | unknown;
}): Promise<boolean> {
    if (!settings || typeof settings !== 'object' || !characterId || characterId !== getCurrentCharacterId() || typeof allowed !== 'boolean') {
        return false;
    }
    const versions = versionsFor(settings);
    const version = (versions.get(characterId)?.version ?? 0) + 1;
    const baseline: AuthorizationBaseline = {
        external_media_allowed_overrides: Array.isArray(settings.external_media_allowed_overrides)
            && settings.external_media_allowed_overrides.includes(characterId),
        external_media_forbidden_overrides: Array.isArray(settings.external_media_forbidden_overrides)
            && settings.external_media_forbidden_overrides.includes(characterId),
    };
    versions.set(characterId, { version, newCharacterId: null, retired: false, allowed, baseline });
    let pending = pendingOperations.get(settings);
    if (!pending) {
        pending = new Map();
        pendingOperations.set(settings, pending);
    }
    pending.set(characterId, (pending.get(characterId) ?? 0) + 1);
    const identity = typeof canonicalId === 'string' && canonicalId && typeof getCurrentCharacterCanonicalId === 'function'
        ? canonicalId
        : null;
    const identityChanged = () => identity !== null && getCurrentCharacterCanonicalId?.(characterId) !== identity;
    const previousIdentities = settings.external_media_authorization_canonical_ids;
    const hadPreviousIdentity = Boolean(
        previousIdentities
        && typeof previousIdentities === 'object'
        && !Array.isArray(previousIdentities)
        && Object.hasOwn(previousIdentities, characterId),
    );
    const previousIdentity = hadPreviousIdentity ? previousIdentities[characterId] : undefined;
    const previousAllowed = settings.external_media_allowed_overrides;
    const previousForbidden = settings.external_media_forbidden_overrides;
    const grants: string[] = Array.isArray(settings.external_media_allowed_overrides)
        ? settings.external_media_allowed_overrides
        : [];
    settings.external_media_allowed_overrides = grants.filter(id => id !== characterId);
    if (allowed) settings.external_media_allowed_overrides.push(characterId);
    if (Array.isArray(settings.external_media_forbidden_overrides)) {
        settings.external_media_forbidden_overrides = settings.external_media_forbidden_overrides.filter((id: unknown) => id !== characterId);
    }
    const identities = settings.external_media_authorization_canonical_ids;
    if (identities && typeof identities === 'object' && !Array.isArray(identities)) {
        if (allowed && identity) identities[characterId] = identity;
        else delete identities[characterId];
    } else if (allowed && identity) {
        settings.external_media_authorization_canonical_ids = { [characterId]: identity };
    }
    const pendingSave = Promise.resolve().then(() => save({ characterId, canonicalId: identity, allowed }));
    pendingSave.catch(() => {});
    try {
        await refresh();
    } catch {
        // Rendering refresh is best-effort; it must not fail the save.
    }
    try {
        await pendingSave;
        return true;
    } catch (error) {
        reconcileFailedAuthorization(settings, versions, {
            characterId,
            version,
            identityChanged,
            baseline,
            hadPreviousIdentity,
            previousIdentity,
            allowed,
            previousAllowed,
            previousForbidden,
            invalidate: invalidateCharacterExternalMediaAuthorization,
        }, error);
        try {
            await refresh();
        } catch {
            // Rendering refresh is best-effort; it must not change the result.
        }
        return false;
    } finally {
        const count = (pending.get(characterId) ?? 1) - 1;
        if (count) pending.set(characterId, count);
        else pending.delete(characterId);
    }
}
