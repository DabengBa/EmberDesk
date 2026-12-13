import { createSingleFlightTask } from './startup-single-flight.js';

export { createSingleFlightTask };

export function resolveStartupSettingsPlan({ data, currentVersion: _currentVersion = null }) {
    const hasSettings = data?.result != 'file not find' && !!data?.settings;
    const settings = hasSettings ? normalizeSettingsPayload(data.settings) : null;

    return {
        hasSettings,
        settings,
    };
}

function normalizeSettingsPayload(settings) {
    if (typeof settings === 'string') {
        return JSON.parse(settings);
    }

    return structuredClone(settings ?? {});
}

export function resolvePersistedCurrentVersion({ currentVersion, settingsVersion = null }) {
    if (isPersistableCurrentVersion(currentVersion)) {
        return currentVersion;
    }

    if (isPersistableCurrentVersion(settingsVersion)) {
        return settingsVersion;
    }

    return null;
}

function isPersistableCurrentVersion(version) {
    return typeof version === 'string' && version.length > 0 && version !== '0.0.0';
}

export function parseTransitionDurationMs(transitionDuration) {
    if (typeof transitionDuration !== 'string' || transitionDuration.length === 0) {
        return 0;
    }

    return transitionDuration
        .split(',')
        .map(part => part.trim())
        .reduce((maxDuration, part) => {
            if (part.endsWith('ms')) {
                return Math.max(maxDuration, Number.parseFloat(part) || 0);
            }

            if (part.endsWith('s')) {
                return Math.max(maxDuration, (Number.parseFloat(part) || 0) * 1000);
            }

            return maxDuration;
        }, 0);
}

export function shouldAnimateOverlayHide({ transitionDuration, immediate = false }) {
    if (immediate) {
        return false;
    }

    return parseTransitionDurationMs(transitionDuration) > 0;
}
