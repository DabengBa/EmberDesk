import { loader, type ActionLoaderHandle } from './action-loader.ts';

/**
 * Handle for the legacy loader created by showLoader().
 */
let legacyLoaderHandle: ActionLoaderHandle | null = null;

/**
 * Shows the loader overlay.
 *
 * @deprecated Use `showActionLoader()` from action-loader.ts instead.
 * This function now creates a blocking action loader with no toast.
 * The new system supports stacking multiple loaders and provides better control.
 */
export function showLoader(): void {
    // Hide any existing legacy loader first to maintain old behavior
    if (legacyLoaderHandle && legacyLoaderHandle.isActive) {
        void legacyLoaderHandle.hide();
    }

    // Create a blocking loader with no toast (matches old behavior)
    legacyLoaderHandle = loader.show({
        slug: 'legacy-loader',
        blocking: true,
        toastMode: loader.ToastMode.NONE,
    });
}

/**
 * Hides the loader overlay.
 *
 * @deprecated Use `hideActionLoader()` or `handle.hide()` from action-loader.ts instead.
 * This function now hides the legacy loader created by showLoader().
 */
export async function hideLoader(): Promise<void> {
    if (!legacyLoaderHandle || !legacyLoaderHandle.isActive) {
        console.warn('There is no loader showing to hide');
        return Promise.resolve();
    }

    await legacyLoaderHandle.hide();
    legacyLoaderHandle = null;
}
