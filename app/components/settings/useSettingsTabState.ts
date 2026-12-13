import { startTransition, useCallback, useEffect, useState } from 'react';
import { settingsTabDefinitions } from '@/lib/settings-helpers.js';
import { resolveInitialSettingsTab, SETTINGS_ACTIVE_TAB_KEY } from './SettingsSurfaceHelpers';

export function useSettingsTabState(initialTab: string | null, isCompact: boolean) {
    const [activeTab, setActiveTab] = useState(() => resolveInitialSettingsTab(initialTab));

    const openSettingsTab = useCallback((tabId: string) => {
        if (settingsTabDefinitions.some(tab => tab.id === tabId)) {
            try {
                window.sessionStorage.setItem(SETTINGS_ACTIVE_TAB_KEY, tabId);
            } catch {
                // sessionStorage may be unavailable in private contexts
            }
        }
        // Dense tab bodies are non-urgent; leave the shell responsive while they mount.
        startTransition(() => {
            setActiveTab(current => (current === tabId ? current : tabId));
        });
    }, []);

    useEffect(() => {
        if (!isCompact) {
            return;
        }
        openSettingsTab(resolveInitialSettingsTab(initialTab));
    }, [initialTab, isCompact, openSettingsTab]);

    return { activeTab, openSettingsTab };
}
