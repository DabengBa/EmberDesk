let sharedSettingsSave: ((loopCounter?: number) => unknown) | undefined;

/**
 * Publishes the lifecycle-owned debounced writer to `/react/login/workspace/settings.js`.
 * This is wiring only: the lifecycle remains the sole debounce/write owner.
 */
export function installSharedSettingsSave(save: (loopCounter?: number) => unknown): () => void {
    const previous = sharedSettingsSave;
    sharedSettingsSave = save;
    return () => {
        if (sharedSettingsSave === save) sharedSettingsSave = previous;
    };
}

export function resetSharedSettingsSave(): void {
    sharedSettingsSave = undefined;
}

/**
 * Native settings-save entry backed by the lifecycle-owned writer.
 * Pre-init calls are no-ops, preserving the prior runtime forwarding behavior.
 */
export function requestSettingsSave(loopCounter?: number): unknown {
    return sharedSettingsSave?.(loopCounter);
}
