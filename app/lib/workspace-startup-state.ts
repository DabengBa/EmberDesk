import { createDeferredWorkspaceStartup } from './workspace-startup';
import { createWorkspaceStartupProfile, getWorkspaceStartupProfile } from './workspace-startup-profile.ts';

export let CLIENT_VERSION = 'EmberDesk:UNKNOWN:dev';

export function cancelWorkspaceSpeech(): void {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
}

export const deferredStartup = createDeferredWorkspaceStartup({
    fetchVersion: async () => (await fetch('/version')).json(),
    setClientVersion: version => { CLIENT_VERSION = version; },
    measure: (stage, task) => createWorkspaceStartupProfile(getWorkspaceStartupProfile()).measureStartupStage(stage, task),
    initCoreFeatures: async () => {
        const { initCoreFeatures } = await import('./settings/feature-settings.ts');
        await initCoreFeatures();
    },
    notifyCoreFailure: async () => {
        const [{ t }, { default: toastr }] = await Promise.all([
            import('./i18n/runtime.ts'), import('./notifications.ts'),
        ]);
        toastr.error(t`Built-in features could not be loaded right now.`, t`Startup failed`);
    },
    logError: (message, error) => console.error(message, error),
    requestIdle: callback => requestIdleCallback(callback),
});
