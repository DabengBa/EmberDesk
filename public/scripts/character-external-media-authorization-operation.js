function clearAuthorizationKeys(settings, characterId) {
    for (const key of ['external_media_allowed_overrides', 'external_media_forbidden_overrides']) {
        if (Array.isArray(settings[key])) settings[key] = settings[key].filter(id => id !== characterId);
    }
}

function rollbackOptimisticAuthorization(settings, characterId, baseline) {
    for (const key of ['external_media_allowed_overrides', 'external_media_forbidden_overrides']) {
        const overrides = settings[key];
        if (!Array.isArray(overrides)) continue;
        const restored = overrides.filter(id => id !== characterId);
        if (baseline[key]) restored.push(characterId);
        settings[key] = restored;
    }
}

function restoreAuthorizationIdentity(settings, characterId, hadPreviousIdentity, previousIdentity) {
    const currentIdentities = settings.external_media_authorization_canonical_ids;
    const restored = currentIdentities && typeof currentIdentities === 'object' && !Array.isArray(currentIdentities) ? { ...currentIdentities } : {};
    if (hadPreviousIdentity) restored[characterId] = previousIdentity;
    else delete restored[characterId];
    if (Object.keys(restored).length) settings.external_media_authorization_canonical_ids = restored;
    else delete settings.external_media_authorization_canonical_ids;
}

function retireMovedAuthorization(settings, versions, deps) {
    const { characterId, previousAllowed, previousForbidden, current } = deps;
    const movedTo = typeof current?.newCharacterId === 'string' ? current.newCharacterId : null;
    for (const [key, previous] of [['external_media_allowed_overrides', previousAllowed], ['external_media_forbidden_overrides', previousForbidden]]) {
        const overrides = settings[key];
        if (!Array.isArray(overrides)) continue;
        const heldSuccessor = Array.isArray(previous) && previous.includes(movedTo);
        const heldOld = Array.isArray(previous) && previous.includes(characterId);
        settings[key] = overrides.filter(id => {
            if (id === characterId) return false;
            if (movedTo && id === movedTo) return (versions.get(movedTo)?.version ?? 0) !== current.successorVersion || heldSuccessor || heldOld;
            return true;
        });
    }
}

/** Reconciles optimistic settings after an authorization save rejects. */
export function reconcileFailedAuthorization(settings, versions, deps, error) {
    const { characterId, version, identityChanged } = deps;
    const current = versions.get(characterId);
    const superseded = (current?.version ?? 0) > version;
    const retired = current?.retired === true;
    const identityChangedNow = identityChanged() || error?.retireAuthorization === true;
    const context = { ...deps, current };
    if (error?.retireAuthorization === true && !superseded) {
        deps.invalidate(settings, characterId);
        clearAuthorizationKeys(settings, characterId);
    } else if (superseded && !retired) {
        // A newer operation owns this avatar key.
    } else if (!retired && !identityChangedNow) {
        rollbackOptimisticAuthorization(settings, characterId, deps.baseline);
        restoreAuthorizationIdentity(settings, characterId, deps.hadPreviousIdentity, deps.previousIdentity);
    } else if ((retired || identityChangedNow) && deps.allowed) {
        retireMovedAuthorization(settings, versions, context);
    }
}
