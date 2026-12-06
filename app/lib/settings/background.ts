import {
    DEFAULT_BACKGROUND_SETTINGS,
    normalizeBackgroundSettings,
    resolveActiveBackgroundUrl,
} from '../../stores/workspace-settings-store.ts';

export type { BackgroundSettings } from '../../stores/workspace-settings-store';
export { DEFAULT_BACKGROUND_SETTINGS, normalizeBackgroundSettings, resolveActiveBackgroundUrl };

/** Applies the persisted active background to the legacy `#bg1` visual element. */
export function createBackgroundSettingsController(document: Document = globalThis.document) {
    let background = normalizeBackgroundSettings(undefined);
    const setFitting = (fitting: string) => {
        const element = document.getElementById('bg1');
        if (element?.dataset) element.dataset.backgroundFitting = fitting;
    };
    const applyActiveBackground = (chatMetadata?: { custom_background?: unknown } | null) => {
        const element = document.getElementById('bg1');
        if (element) element.style.backgroundImage = resolveActiveBackgroundUrl(chatMetadata, background.url);
    };
    return {
        getSettings: () => background,
        load(settings: unknown) {
            background = normalizeBackgroundSettings(settings);
            setFitting(background.fitting);
            applyActiveBackground();
            return background;
        },
        apply: applyActiveBackground,
    };
}
