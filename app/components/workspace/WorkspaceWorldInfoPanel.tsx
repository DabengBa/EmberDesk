import { lazy, Suspense, useSyncExternalStore } from 'react';
import { WorkspacePanelShell } from '../panels/WorkspacePanelShell';
import { translate, useTranslated } from '../../compat/i18n.js';
import {
    getWorldInfoPanelProps,
    getWorldInfoServerProps,
    subscribeWorldInfoPanelProps,
} from '../../compat/world-info-panel-props';

const WorldInfoWorkbenchPanel = lazy(() => import('../../world-info-workbench').then(m => ({ default: m.WorldInfoWorkbenchPanel })));

/** Declarative sole-owner of the World Info workbench inside the drawer shell. */
export function WorkspaceWorldInfoPanel() {
    const props = useSyncExternalStore(subscribeWorldInfoPanelProps, getWorldInfoPanelProps, getWorldInfoServerProps);
    useTranslated('');
    if (!props) return null;

    const bridgeState = props.state;
    return (
        <div
            id="emberdesk-react-world-info-panel-host"
            className="emberdesk-react-world-info-panel-host"
            data-doc-id="feature.world_info_panel"
        >
            <Suspense fallback={null}>
                <WorldInfoWorkbenchPanel
                    state={props.state}
                    commands={props.commands}
                    shell={({ status, recoveryActions, children }) => (
                        <WorkspacePanelShell
                            kind="worldInfo"
                            title={translate('World book')}
                            status={status}
                            actions={recoveryActions}
                            legacyBoundary="activation-import-regex-prompt-delete"
                            hideDiagnostics={true}
                            hideTitle={true}
                            slots={[
                                { id: 'global-selector', label: 'Global selector', ready: bridgeState.globalSelectorPresent },
                                { id: 'editor-selector', label: 'Editor selector', ready: Boolean(bridgeState.editorSelectorPresent && bridgeState.selectorsSeparated) },
                                { id: 'import-controls', label: 'Import controls', ready: bridgeState.importMenuPresent },
                                { id: 'legacy-editor', label: 'Legacy editor', ready: bridgeState.dropTargetPresent },
                            ]}
                        >
                            {children}
                        </WorkspacePanelShell>
                    )}
                />
            </Suspense>
        </div>
    );
}
