import { Suspense, lazy, useCallback, useSyncExternalStore } from 'react';
import * as stylex from '@stylexjs/stylex';
import type { RuntimePort } from '../../compat/runtime-port';
import { translate, useTranslated } from '../../compat/i18n';
import { WorkspacePanelChrome } from '../panels/WorkspacePanelChrome';
import { settingsDrawerStyles } from '@/styles/workspace-panels.styles';

type SettingsPanelProps = { runtime: RuntimePort; initialTab: string | null };
type SettingsScope = typeof globalThis & { __emberDeskSettingsPanelProps?: SettingsPanelProps };
const SettingsSurface = lazy(() => import('../settings/SettingsSurface').then(m => ({ default: m.SettingsSurface })));
const getSnapshot = () => (globalThis as SettingsScope).__emberDeskSettingsPanelProps ?? null;
const getServerSnapshot = () => null;
function subscribe(listener: () => void) {
    document.addEventListener('emberdesk:settings-panel-props', listener);
    return () => document.removeEventListener('emberdesk:settings-panel-props', listener);
}

export function WorkspaceSettingsPanel() {
    const props = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
    useTranslated('');
    const onDirtyStateChange = useCallback((dirty: boolean) => {
        (globalThis as Record<string, unknown>).__emberDeskSettingsDirty = dirty;
    }, []);
    if (!props) return null;
    return <div id="emberdesk-react-settings-panel-host" data-react-settings-panel-host="true" {...stylex.props(settingsDrawerStyles.reactHost)}>
        <WorkspacePanelChrome title={translate('Settings')} icon="fa-solid fa-gear" grabberId="SettingsPanelheader" settingsBody>
            <Suspense fallback={null}>
                <SettingsSurface variant="drawer" initialTab={props.initialTab} runtime={props.runtime} onDirtyStateChange={onDirtyStateChange} />
            </Suspense>
        </WorkspacePanelChrome>
    </div>;
}
