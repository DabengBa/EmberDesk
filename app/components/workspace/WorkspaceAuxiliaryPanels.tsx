import { Stack } from '@astryxdesign/core';
import { Component, Suspense, lazy, useSyncExternalStore, type ErrorInfo, type ReactNode } from 'react';
import {
    getAuxiliaryPanels,
    reportAuxiliaryPanelError,
    subscribeAuxiliaryPanels,
} from '../../lib/workspace/auxiliary-panels';
import type { AuxiliaryPanelKind } from '../../lib/workspace/auxiliary-panels';
import { RubyPanelHost } from '../ruby/RubyPanel';

const PromptInspector = lazy(() => import('../prompt-panel/PromptInspector').then(m => ({ default: m.PromptInspector })));
const ChatMemoryPanel = lazy(() => import('../chat-memory/ChatMemoryPanel').then(m => ({ default: m.ChatMemoryPanel })));
const WireLogPanel = lazy(() => import('../wire-log/WireLogPanel').then(m => ({ default: m.WireLogPanel })));


class AuxiliaryPanelBoundary extends Component<{ kind: AuxiliaryPanelKind; children: ReactNode }, { failed: boolean }> {
    state = { failed: false };

    static getDerivedStateFromError() {
        return { failed: true };
    }

    componentDidCatch(error: Error, _info: ErrorInfo) {
        reportAuxiliaryPanelError(this.props.kind, error);
    }

    render() {
        if (this.state.failed) return null;
        return this.props.children;
    }
}

/**
 * Sole React owner for the three auxiliary overlays. Native code only publishes
 * a bridge snapshot; mounting, dialogs, keyboard, and teardown stay here.
 */
export function WorkspaceAuxiliaryPanels() {
    const panels = useSyncExternalStore(subscribeAuxiliaryPanels, getAuxiliaryPanels, getAuxiliaryPanels);
    return (
        <>
            <Suspense fallback={null}><RubyPanelHost /></Suspense>
            {panels.promptInspector.bridge && (
                <Stack id="emberdesk-prompt-inspector-host" data-react-auxiliary-panel="promptInspector">
                    <AuxiliaryPanelBoundary kind="promptInspector">
                        <Suspense fallback={null}>
                            <PromptInspector bridge={panels.promptInspector.bridge} />
                        </Suspense>
                    </AuxiliaryPanelBoundary>
                </Stack>
            )}
            {panels.chatMemory.bridge && (
                <Stack id="emberdesk-chat-memory-panel-host" data-react-auxiliary-panel="chatMemory">
                    <AuxiliaryPanelBoundary kind="chatMemory">
                        <Suspense fallback={null}>
                            <ChatMemoryPanel bridge={panels.chatMemory.bridge} />
                        </Suspense>
                    </AuxiliaryPanelBoundary>
                </Stack>
            )}
            {panels.wireLog.bridge && (
                <Stack id="emberdesk-wire-log-panel-host" data-react-auxiliary-panel="wireLog">
                    <AuxiliaryPanelBoundary kind="wireLog">
                        <Suspense fallback={null}>
                            <WireLogPanel bridge={panels.wireLog.bridge} />
                        </Suspense>
                    </AuxiliaryPanelBoundary>
                </Stack>
            )}
        </>
    );
}
