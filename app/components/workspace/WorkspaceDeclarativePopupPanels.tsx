import { Component, Suspense, lazy, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
    getBulkTagEditorProps,
    getCharacterWorldInfoEditorProps,
    getTagManagementProps,
    subscribeBulkTagEditorProps,
    subscribeCharacterWorldInfoEditorProps,
    subscribeTagManagementProps,
} from '../../lib/workspace/declarative-popup-panels';

const TagManagement = lazy(() => import('../tags/TagManagement').then(m => ({ default: m.TagManagement })));
const BulkTagEditor = lazy(() => import('../tags/BulkTagEditor').then(m => ({ default: m.BulkTagEditor })));
const CharacterWorldInfoEditor = lazy(() => import('../character-world-info/CharacterWorldInfoEditor').then(m => ({ default: m.CharacterWorldInfoEditor })));

class PopupPanelBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
    state = { failed: false };

    static getDerivedStateFromError() {
        return { failed: true };
    }

    componentDidCatch(error: Error) {
        console.error('Declarative popup panel failed to render', error);
    }

    render() {
        if (this.state.failed) return null;
        return this.props.children;
    }
}

/**
 * Sole React owner for the remaining popup surfaces. Native code only
 * publishes typed props and a host node; all markup, commands, focusable
 * controls, and unmounting are owned here through WorkspaceHost.
 */
export function WorkspaceDeclarativePopupPanels() {
    const tagManagement = useSyncExternalStore(subscribeTagManagementProps, getTagManagementProps, getTagManagementProps);
    const bulkTagEditor = useSyncExternalStore(subscribeBulkTagEditorProps, getBulkTagEditorProps, getBulkTagEditorProps);
    const characterWorld = useSyncExternalStore(subscribeCharacterWorldInfoEditorProps, getCharacterWorldInfoEditorProps, getCharacterWorldInfoEditorProps);

    return (
        <>
            {tagManagement.map(panel => panel.host && panel.props && createPortal(
                <PopupPanelBoundary>
                    <Suspense fallback={null}>
                        <TagManagement {...panel.props} />
                    </Suspense>
                </PopupPanelBoundary>,
                panel.host,
                `tag-management-${panel.instance}`,
            ))}
            {bulkTagEditor.map(panel => panel.host && panel.props && createPortal(
                <PopupPanelBoundary>
                    <Suspense fallback={null}>
                        <BulkTagEditor {...panel.props} />
                    </Suspense>
                </PopupPanelBoundary>,
                panel.host,
                `bulk-tag-editor-${panel.instance}`,
            ))}
            {characterWorld.map(panel => panel.host && panel.props && createPortal(
                <PopupPanelBoundary>
                    <Suspense fallback={null}>
                        <CharacterWorldInfoEditor {...panel.props} />
                    </Suspense>
                </PopupPanelBoundary>,
                panel.host,
                `character-world-info-editor-${panel.instance}`,
            ))}
        </>
    );
}
