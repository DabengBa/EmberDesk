import { createAuxiliaryPanelController } from '../auxiliary-panel-service';
export { registerRegexShellContext } from '../regex/shell-context.ts';
export async function initRegexFeature(): Promise<void> {
    const { init } = await import('../regex/index.ts');
    await init();
}
import { dispatchDocumentEvent, subscribeDocumentEvent } from './panel-props-store';
import type { ChatMemoryPanelBridge } from '../../components/chat-memory/types';
import type { PromptInspectorBridge } from '../../components/prompt-panel/PromptInspector';
import type { WireLogPanelBridge } from '../../components/wire-log/WireLogPanel';

export type AuxiliaryPanelKind = 'promptInspector' | 'chatMemory' | 'wireLog';

export type AuxiliaryPanelBridges = {
    promptInspector: PromptInspectorBridge;
    chatMemory: ChatMemoryPanelBridge;
    wireLog: WireLogPanelBridge;
};

export interface AuxiliaryPanelSnapshot<K extends AuxiliaryPanelKind> {
    revision: number;
    bridge: AuxiliaryPanelBridges[K] | null;
}

type AuxiliaryPanelSnapshots = { [K in AuxiliaryPanelKind]: AuxiliaryPanelSnapshot<K> };

export interface AuxiliaryPanelPorts {
    canOpen(kind: AuxiliaryPanelKind): boolean;
    captureFocus(): HTMLElement | null;
    restoreFocus(focus: HTMLElement | null | undefined): void;
    onError: (kind: AuxiliaryPanelKind, error: unknown) => void;
}

type AuxiliaryPanelController = ReturnType<typeof createAuxiliaryPanelController<undefined, null, HTMLElement | null>>;

export const AUXILIARY_PANELS_EVENT = 'emberdesk:auxiliary-panels';
type AuxiliaryPanelScope = typeof globalThis & {
    __emberDeskAuxiliaryPanelPorts?: AuxiliaryPanelPorts;
    __emberDeskAuxiliaryPanelSnapshots?: AuxiliaryPanelSnapshots;
    __emberDeskAuxiliaryPanelControllers?: Record<AuxiliaryPanelKind, AuxiliaryPanelController>;
};

const emptySnapshots = (): AuxiliaryPanelSnapshots => ({
    promptInspector: { revision: 0, bridge: null },
    chatMemory: { revision: 0, bridge: null },
    wireLog: { revision: 0, bridge: null },
});

function scope(): AuxiliaryPanelScope {
    return globalThis as AuxiliaryPanelScope;
}

function snapshots(): AuxiliaryPanelSnapshots {
    return scope().__emberDeskAuxiliaryPanelSnapshots ??= emptySnapshots();
}

function commit<K extends AuxiliaryPanelKind>(kind: K, snapshot: AuxiliaryPanelSnapshot<K>): void {
    // useSyncExternalStore compares getSnapshot() with Object.is, so every
    // published transition must produce a new root object, not a mutated one.
    scope().__emberDeskAuxiliaryPanelSnapshots = { ...snapshots(), [kind]: snapshot };
    notify();
}

function notify(): void {
    dispatchDocumentEvent(AUXILIARY_PANELS_EVENT);
}

export function subscribeAuxiliaryPanels(listener: () => void): () => void {
    return subscribeDocumentEvent(AUXILIARY_PANELS_EVENT, listener);
}

export function getAuxiliaryPanels(): AuxiliaryPanelSnapshots {
    return snapshots();
}

/** Install the single native writer for auxiliary overlay bridges. */
export function installAuxiliaryPanelPorts(ports: AuxiliaryPanelPorts): () => void {
    const previous = scope().__emberDeskAuxiliaryPanelPorts;
    scope().__emberDeskAuxiliaryPanelPorts = ports;
    notify();
    return () => {
        scope().__emberDeskAuxiliaryPanelPorts = previous;
        notify();
    };
}

function controller(kind: AuxiliaryPanelKind): AuxiliaryPanelController {
    const controllers = scope().__emberDeskAuxiliaryPanelControllers ??= {} as NonNullable<AuxiliaryPanelScope['__emberDeskAuxiliaryPanelControllers']>;
    return controllers[kind] ??= createAuxiliaryPanelController<undefined, null, HTMLElement | null>({
        load: async () => undefined,
        createHost: () => null,
        isConnected: () => true,
        mount: () => undefined,
        unmount: () => undefined,
        remove: () => undefined,
        deferFocusRestore: true,
        onError: error => reportAuxiliaryPanelError(kind, error),
        // The lifecycle service owns focus capture/restoration. React renders
        // the dialog and calls back through the bridge to remove the snapshot.
        captureFocus: () => scope().__emberDeskAuxiliaryPanelPorts?.captureFocus() ?? null,
        restoreFocus: focus => {
            if (!focus) return;
            scope().__emberDeskAuxiliaryPanelPorts?.restoreFocus(focus);
        },
    });
}

/**
 * Native shell entry points. They own only lifecycle decisions; the rendered
 * overlay and its DOM teardown are owned by the declarative WorkspaceHost.
 */
export async function openAuxiliaryPanel<K extends AuxiliaryPanelKind>(kind: K, bridge: AuxiliaryPanelBridges[K]): Promise<void> {
    const current = controller(kind);
    if (current.isOpen) return;
    if (scope().__emberDeskAuxiliaryPanelPorts && !scope().__emberDeskAuxiliaryPanelPorts!.canOpen(kind)) return;
    const opening = current.open();
    // open() advances the generation synchronously before its first await; a
    // close (or reopen) during the load advances it again and invalidates us.
    const openGeneration = current.closedGeneration;
    await opening;
    if (current.closedGeneration !== openGeneration) return;
    const currentSnapshot = snapshots()[kind];
    commit(kind, { revision: currentSnapshot.revision + 1, bridge });
}

export function closeAuxiliaryPanel(kind: AuxiliaryPanelKind): void {
    const current = controller(kind);
    current.close();
    const currentSnapshot = snapshots()[kind];
    if (!currentSnapshot.bridge) {
        current.consumeFocus();
        return;
    }
    commit(kind, { revision: currentSnapshot.revision + 1, bridge: null });
    restoreAuxiliaryPanelFocus(kind);
}

/** Called by the React overlay after its dialog has closed. */
export function releaseAuxiliaryPanel(kind: AuxiliaryPanelKind): void {
    const currentSnapshot = snapshots()[kind];
    if (!currentSnapshot.bridge) return;
    commit(kind, { revision: currentSnapshot.revision + 1, bridge: null });
    restoreAuxiliaryPanelFocus(kind);
}

export function closeAndReleaseAuxiliaryPanel(kind: AuxiliaryPanelKind): void {
    closeAuxiliaryPanel(kind);
    releaseAuxiliaryPanel(kind);
}

export function openPromptInspector(bridge: PromptInspectorBridge): Promise<void> {
    return openAuxiliaryPanel('promptInspector', bridge);
}

export function closePromptInspector(): void {
    closeAndReleaseAuxiliaryPanel('promptInspector');
}

export function openChatMemory(bridge: ChatMemoryPanelBridge): Promise<void> {
    return new Promise(resolve => {
        const open = () => {
            if (controller('chatMemory').isOpen) {
                closeAuxiliaryPanel('chatMemory');
                if (typeof requestAnimationFrame === 'function') {
                    requestAnimationFrame(open);
                    return;
                }
            }
            void openAuxiliaryPanel('chatMemory', bridge).then(resolve);
        };
        open();
    });
}

export function closeChatMemory(): void {
    closeAndReleaseAuxiliaryPanel('chatMemory');
}

export function openWireLog(bridge: WireLogPanelBridge): Promise<void> {
    return new Promise(resolve => {
        const open = () => {
            if (controller('wireLog').isOpen) {
                closeAuxiliaryPanel('wireLog');
                if (typeof requestAnimationFrame === 'function') {
                    requestAnimationFrame(open);
                    return;
                }
            }
            void openAuxiliaryPanel('wireLog', bridge).then(resolve);
        };
        open();
    });
}

export function closeWireLog(): void {
    closeAndReleaseAuxiliaryPanel('wireLog');
}

export function reportAuxiliaryPanelError(kind: AuxiliaryPanelKind, error: unknown): void {
    scope().__emberDeskAuxiliaryPanelPorts?.onError(kind, error);
}

export function restoreAuxiliaryPanelFocus(kind: AuxiliaryPanelKind): void {
    const current = controller(kind);
    const focus = current.consumeFocus();
    scope().__emberDeskAuxiliaryPanelPorts?.restoreFocus(focus);
}

export function clearAuxiliaryPanels(): void {
    scope().__emberDeskAuxiliaryPanelSnapshots = emptySnapshots();
    scope().__emberDeskAuxiliaryPanelControllers = undefined;
    notify();
}
