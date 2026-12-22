/// <reference types="vite/client" />

import './lib/polyfills';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { Theme } from '@astryxdesign/core';
import { createRouter } from './router';
import { emberDeskTheme } from './lib/theme-tokens';
import { readStoredUiLocale } from './lib/i18n/ui-locale.ts';
import { initializeUiLocale } from './lib/i18n/index.ts';
import { WorkspacePortalOutlet } from './components/workspace/workspace-portals';
import { AppHotkeysRoot } from './components/hotkeys/AppHotkeysRoot';
import './styles/workspace-effects.css';

const router = createRouter();
const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            retry: false,
            refetchOnWindowFocus: false,
            refetchOnReconnect: false,
        },
    },
});

type WorkspaceTestBridge = {
    load: (key: string) => Promise<Record<string, unknown>>;
    getContext: () => Promise<Record<string, unknown>>;
};

const shouldInstallTestBridge =
    globalThis.navigator?.webdriver === true
    || /[?&]emberdesk_(?:test|perf)_hooks=1(?:&|$)/.test(globalThis.location?.search ?? '');

if (shouldInstallTestBridge) {
    (globalThis as typeof globalThis & { __emberDeskTest?: WorkspaceTestBridge }).__emberDeskTest = {
        load: async (key: string) => {
            const { loadWorkspaceTestModule } = await import('./lib/workspace-test-bridge');
            return loadWorkspaceTestModule(key);
        },
        getContext: async () => {
            const { getWorkspaceTestContext } = await import('./lib/workspace-test-bridge');
            return getWorkspaceTestContext();
        },
    };
}

/**
 * Standalone React pages (/login, /setup, /settings) never load the legacy
 * shell, so this bundle owns the locale: it sets the document language from the
 * same saved value and loads the same locale JSON before the first render, so
 * no surface mounts with untranslated copy and then flips.
 */
document.documentElement.lang = readStoredUiLocale();

async function start() {
    await initializeUiLocale();

    const rootElement = document.getElementById('root');
    if (!rootElement) {
        return;
    }

    createRoot(rootElement).render(
        <Theme theme={emberDeskTheme} mode="dark">
            <QueryClientProvider client={queryClient}>
                <AppHotkeysRoot>
                    <WorkspacePortalOutlet />
                    <StrictMode>
                        <RouterProvider router={router} />
                    </StrictMode>
                </AppHotkeysRoot>
            </QueryClientProvider>
        </Theme>,
    );
}

void start();
