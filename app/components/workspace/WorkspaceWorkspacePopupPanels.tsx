import { Stack } from '@astryxdesign/core';
import { Component, useEffect, useSyncExternalStore, type ErrorInfo, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
    getWorkspacePopupPanels,
    reportWorkspacePopupPanelError,
    releaseWorkspacePopupPanel,
    subscribeWorkspacePopupPanels,
    type WorkspacePopupPanelKind,
    type WorkspacePopupPanelSnapshot,
} from '../../lib/workspace/popup-panels';
import { RegexEditor } from '../regex/RegexEditor';
import { RegexDebugger } from '../regex/RegexDebugger';
import { RegexImportTargetControl } from '../regex/RegexImportTargetControl';
import { ToolBindingEditor } from '../regex/ToolBindingEditor';

class PopupPanelBoundary extends Component<{ kind: WorkspacePopupPanelKind; children: ReactNode }, { failed: boolean }> {
    state = { failed: false };

    static getDerivedStateFromError() {
        return { failed: true };
    }

    componentDidCatch(error: Error, _info: ErrorInfo) {
        reportWorkspacePopupPanelError(this.props.kind, error);
    }

    render() {
        return this.state.failed ? null : this.props.children;
    }
}

function observePanelHost<K extends WorkspacePopupPanelKind>(kind: K, host: HTMLElement, props: NonNullable<WorkspacePopupPanelSnapshot<K>['props']>) {
    host.dataset.reactWorkspacePopupPanel = kind;
    let wasConnected = host.isConnected;
    const observer = new MutationObserver(() => {
        if (wasConnected && !host.isConnected) {
            observer.disconnect();
            releaseWorkspacePopupPanel(kind, props);
        }
        wasConnected = host.isConnected;
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
        observer.disconnect();
        if (host.dataset.reactWorkspacePopupPanel === kind) delete host.dataset.reactWorkspacePopupPanel;
    };
}

function PanelHost<K extends WorkspacePopupPanelKind>({ kind, panel, children }: {
    kind: WorkspacePopupPanelKind;
    panel: WorkspacePopupPanelSnapshot<K>;
    children: ReactNode;
}) {
    useEffect(() => {
        const host = panel.host;
        if (!host || !panel.props) return;
        return observePanelHost(kind, host, panel.props);
    }, [kind, panel.host, panel.props]);

    if (!panel.host || !panel.props) return null;
    return <Stack data-react-workspace-popup-panel={kind} data-host={panel.host}>{createPortal(
        <PopupPanelBoundary kind={kind}>{children}</PopupPanelBoundary>,
        panel.host,
        `${kind}-${panel.instance}`,
    )}</Stack>;
}

/** Sole React owner for regex and tool-binding popup content. */
export function WorkspaceWorkspacePopupPanels() {
    const panels = useSyncExternalStore(subscribeWorkspacePopupPanels, getWorkspacePopupPanels, getWorkspacePopupPanels);
    return <>
        {panels.regexEditor.map(panel => <PanelHost key={panel.instance} kind="regexEditor" panel={panel}>
            <RegexEditor {...panel.props!} />
        </PanelHost>)}
        {panels.regexDebugger.map(panel => <PanelHost key={panel.instance} kind="regexDebugger" panel={panel}>
            <RegexDebugger {...panel.props!} />
        </PanelHost>)}
        {panels.regexImportTarget.map(panel => <PanelHost key={panel.instance} kind="regexImportTarget" panel={panel}>
            <RegexImportTargetControl {...panel.props!} />
        </PanelHost>)}
        {panels.toolBindingEditor.map(panel => <PanelHost key={panel.instance} kind="toolBindingEditor" panel={panel}>
            <ToolBindingEditor {...panel.props!} />
        </PanelHost>)}
    </>;
}
