import { Stack } from '@astryxdesign/core';
import { Suspense, lazy, useCallback, useSyncExternalStore } from 'react';
import * as stylex from '@stylexjs/stylex';
import { getWorkspaceSettingsDrawerSnapshot, subscribeWorkspaceSettingsDrawer } from '../../lib/settings/workspace-settings';
import { translate } from '../../lib/i18n/index.ts';
import { WorkspacePanelChrome } from '../panels/WorkspacePanelChrome';
import { settingsDrawerStyles } from '@/styles/workspace-panels.styles';
import { setWorkspaceDrawerCloseGuard } from '../../lib/workspace-drawer-domain';

type SettingsScope = typeof globalThis & {
    __emberDeskSettingsDirty?: boolean;
};
const settingsScope = globalThis as SettingsScope;
const SettingsSurface = lazy(() => import('../settings/SettingsSurface').then(m => ({ default: m.SettingsSurface })));
const getServerSnapshot = () => null;

export function installSettingsDrawerCloseGuard() {
    setWorkspaceDrawerCloseGuard('SettingsPanel', () => {
        if (!settingsScope.__emberDeskSettingsDirty) return true;
        const discard = window.confirm(translate('The settings have unsaved changes. Leaving discards them. Close anyway?'));
        if (discard) window.dispatchEvent(new Event('emberdesk:discard-settings-draft'));
        return discard;
    });
}

export function WorkspaceSettingsPanel() {
    const props = useSyncExternalStore(subscribeWorkspaceSettingsDrawer, getWorkspaceSettingsDrawerSnapshot, getServerSnapshot);

    const onDirtyStateChange = useCallback((dirty: boolean) => {
        settingsScope.__emberDeskSettingsDirty = dirty;
    }, []);
    if (!props) return null;
    return <Stack id="emberdesk-react-settings-panel-host" data-react-settings-panel-host="true" {...stylex.props(settingsDrawerStyles.reactHost)}>
        <WorkspacePanelChrome settingsBody>
            <Suspense fallback={null}>
                <SettingsSurface variant="drawer" initialTab={props.initialTab} runtime={props.runtime} onDirtyStateChange={onDirtyStateChange} />
            </Suspense>
        </WorkspacePanelChrome>
    </Stack>;
}
