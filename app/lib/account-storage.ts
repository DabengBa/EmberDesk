import { requestSettingsSave } from './settings/save-entry';

const MIGRATED_MARKER = '__migrated';
const MIGRATABLE_KEYS = [
    /^AlertRegex_/,
    /^AlertWI_/,
    /^Assets_SkipConfirm_/,
    /^Characters_PerPage$/,
    /^DataBank_sortField$/,
    /^DataBank_sortOrder$/,
    /^extension_update_nag$/,
    /^extensions_sortByName$/,
    /^FeatherlessModels_PerPage$/,
    /^LNavLockOn$/,
    /^LNavOpened$/,
    /^mediaWarningShown:/,
    /^NavLockOn$/,
    /^NavOpened$/,
    /^Proxy_SkipConfirm_/,
    /^RegexNavOpened$/,
    /^SettingsNavOpened$/,
    /^qr--executeShortcut$/,
    /^qr--syntax$/,
    /^qr--tabSize$/,
    /^qr--wrap$/,
    /^SelectedNavTab$/,
    /^sendAsNamelessWarningShown$/,
    /^StoryStringValidationCache$/,
    /^WINavOpened$/,
    /^WI_PerPage$/,
    /^world_info_sort_order$/,
];

/**
 * Provides access to account storage of arbitrary key-value pairs.
 */
class AccountStorage {
    #state: Record<string, string> = {};
    #ready = false;

    #migrateLocalStorage(): void {
        if (typeof globalThis.localStorage === 'undefined') {
            return;
        }
        try {
            const localStorageKeys: string[] = [];
            for (let i = 0; i < globalThis.localStorage.length; i++) {
                const key = globalThis.localStorage.key(i);
                if (key !== null) {
                    localStorageKeys.push(key);
                }
            }
            for (const key of localStorageKeys) {
                if (MIGRATABLE_KEYS.some(k => k.test(key))) {
                    const value = globalThis.localStorage.getItem(key);
                    if (value !== null) {
                        this.#state[key] = value;
                    }
                    globalThis.localStorage.removeItem(key);
                }
            }
        } catch {
            // Ignore restricted or unavailable localStorage environments.
        }
    }

    init(state?: Record<string, string> | null): void {
        if (state && typeof state === 'object') {
            this.#state = Object.assign(this.#state, state);
        }

        if (!Object.hasOwn(this.#state, MIGRATED_MARKER)) {
            this.#migrateLocalStorage();
            this.#state[MIGRATED_MARKER] = '1';
            requestSettingsSave();
        }

        this.#ready = true;
    }

    getItem(key: string): string | null {
        if (!this.#ready) {
            console.warn(`AccountStorage not ready (trying to read from ${key})`);
        }

        return Object.hasOwn(this.#state, key) ? String(this.#state[key]) : null;
    }

    setItem(key: string, value: string | number | boolean): void {
        if (!this.#ready) {
            console.warn(`AccountStorage not ready (trying to write to ${key})`);
        }

        const hasPropertySet = Object.hasOwn(this.#state, key) && this.#state[key] === String(value);

        if (hasPropertySet) {
            return;
        }

        this.#state[key] = String(value);
        requestSettingsSave();
    }

    removeItem(key: string): void {
        if (!this.#ready) {
            console.warn(`AccountStorage not ready (trying to remove ${key})`);
        }

        if (!Object.hasOwn(this.#state, key)) {
            return;
        }

        delete this.#state[key];
        requestSettingsSave();
    }

    getState(): Record<string, string> {
        return structuredClone(this.#state);
    }

    /** Apply account storage from a reconciled settings save without scheduling another save. */
    replaceState(state: Record<string, string> | null | undefined): void {
        this.#state = structuredClone(state ?? {});
    }
}

export const accountStorage = new AccountStorage();
