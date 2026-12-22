import { createStore } from 'zustand/vanilla';

export const WORKSPACE_PANEL_KINDS = Object.freeze([
    'worldInfo',
    'mainChatMessageList',
    'characterAuthoring',
] as const);

type WorkspacePanelKind = (typeof WORKSPACE_PANEL_KINDS)[number];

export const WORKSPACE_PANEL_DOCK_KINDS = Object.freeze([
    'characterLibrary',
    'worldInfo',
    'settings',
    'characterAuthoring',
    'regex',
    'promptManager',
] as const);

type WorkspacePanelDockKind = (typeof WORKSPACE_PANEL_DOCK_KINDS)[number];

type WorkspacePanelDockStatus =
    | 'idle'
    | 'disabled'
    | 'loading'
    | 'empty'
    | 'success'
    | 'error';

interface WorkspaceShellChildSlot {
    readonly accessibleNameKey: string;
    readonly allowedCapabilities: readonly string[];
    readonly contentOwner: string;
    readonly mountTarget: string;
}

/**
 * Legacy DOM may remain a feature-local content or compatibility host while the
 * React shell owns navigation and lifecycle. These contracts deliberately omit
 * drawer/open/pinned selectors: those are no longer shell state inputs.
 */
export const WORKSPACE_SHELL_CHILD_SLOTS = Object.freeze({
    characterLibrary: Object.freeze({
        accessibleNameKey: 'Character library',
        allowedCapabilities: Object.freeze(['selectCharacter', 'refreshLibrary']),
        contentOwner: 'character-library',
        mountTarget: '#rm_print_characters_block',
    }),
    worldInfo: Object.freeze({
        accessibleNameKey: 'World book',
        allowedCapabilities: Object.freeze(['refreshWorldInfo', 'openWorldEditor']),
        contentOwner: 'world-info-workbench',
        mountTarget: '#WorldInfo',
    }),
    characterAuthoring: Object.freeze({
        accessibleNameKey: 'Character authoring',
        allowedCapabilities: Object.freeze(['editCharacter']),
        contentOwner: 'character-authoring',
        mountTarget: '#rm_ch_create_block',
    }),
    regex: Object.freeze({
        accessibleNameKey: 'Regex',
        allowedCapabilities: Object.freeze(['editRegexScripts', 'openRegexEditor', 'openRegexDebugger']),
        contentOwner: 'regex',
        mountTarget: '#RegexPanel',
    }),
    promptManager: Object.freeze({
        accessibleNameKey: 'Prompt manager',
        allowedCapabilities: Object.freeze(['selectPromptPreset', 'editPrompts']),
        contentOwner: 'prompt-panel',
        mountTarget: '#left-nav-panel',
    }),
    settings: Object.freeze({
        accessibleNameKey: 'Settings',
        allowedCapabilities: Object.freeze(['openSettings']),
        contentOwner: 'settings-panel',
        mountTarget: '#SettingsPanel',
    }),
    mainChat: Object.freeze({
        accessibleNameKey: 'Main chat',
        allowedCapabilities: Object.freeze(['loadMoreMessages', 'submitComposer']),
        contentOwner: 'main-chat',
        mountTarget: '#chat, #send_form, #nonQRFormItems',
    }),
} as const);

type WorkspaceShellChildSlotKey = keyof typeof WORKSPACE_SHELL_CHILD_SLOTS;

interface WorkspacePanelSnapshot {
    bridgeAttached: boolean;
    kind: WorkspacePanelKind;
    mountStatus: 'unmounted' | 'mounted';
    state: unknown;
    updatedAt: number;
}

export interface WorkspacePanelDockSnapshot {
    activePanelKind: WorkspacePanelDockKind | null;
    activePanelStatus: WorkspacePanelDockStatus;
    fallbackReason: string | null;
    lockedPanelKinds: WorkspacePanelDockKind[];
    openPanelKinds: WorkspacePanelDockKind[];
    pinnedPanelKinds: WorkspacePanelDockKind[];
    updatedAt: number;
}

interface WorkspacePanelStoreState {
    dock: WorkspacePanelDockSnapshot;
    panels: Record<WorkspacePanelKind, WorkspacePanelSnapshot>;
}

const SUPPORTED_PANEL_KINDS = new Set<string>(WORKSPACE_PANEL_KINDS);
const SUPPORTED_PANEL_DOCK_KINDS = new Set<string>(WORKSPACE_PANEL_DOCK_KINDS);
const SUPPORTED_WORKSPACE_SHELL_CHILD_SLOT_KEYS = new Set<string>(Object.keys(WORKSPACE_SHELL_CHILD_SLOTS));

const WORKSPACE_PANEL_DOCK_STATUSES = new Set<string>([
    'idle',
    'disabled',
    'loading',
    'empty',
    'success',
    'error',
]);

function assertWorkspacePanelKind(kind: string): asserts kind is WorkspacePanelKind {
    if (!SUPPORTED_PANEL_KINDS.has(kind)) {
        throw new Error(`Unsupported workspace panel kind: ${String(kind)}`);
    }
}

function assertWorkspacePanelDockKind(kind: string): asserts kind is WorkspacePanelDockKind {
    if (!SUPPORTED_PANEL_DOCK_KINDS.has(kind)) {
        throw new Error(`Unsupported workspace dock panel kind: ${String(kind)}`);
    }
}

function assertWorkspacePanelDockStatus(status: string): asserts status is WorkspacePanelDockStatus {
    if (!WORKSPACE_PANEL_DOCK_STATUSES.has(status)) {
        throw new Error(`Unsupported workspace dock panel status: ${String(status)}`);
    }
}

function createDefaultPanelSnapshot(kind: WorkspacePanelKind): WorkspacePanelSnapshot {
    return {
        bridgeAttached: false,
        kind,
        mountStatus: 'unmounted',
        state: null,
        updatedAt: 0,
    };
}

function createDefaultDockSnapshot(): WorkspacePanelDockSnapshot {
    return {
        activePanelKind: null,
        activePanelStatus: 'idle',
        fallbackReason: null,
        lockedPanelKinds: [],
        openPanelKinds: [],
        pinnedPanelKinds: [],
        updatedAt: 0,
    };
}

function createInitialWorkspacePanelState(): WorkspacePanelStoreState {
    return {
        dock: createDefaultDockSnapshot(),
        panels: Object.fromEntries(
            WORKSPACE_PANEL_KINDS.map(kind => [kind, createDefaultPanelSnapshot(kind)]),
        ) as Record<WorkspacePanelKind, WorkspacePanelSnapshot>,
    };
}

const workspacePanelStore = createStore<WorkspacePanelStoreState>(() => createInitialWorkspacePanelState());

export function resetWorkspacePanelStore(): void {
    workspacePanelStore.setState(createInitialWorkspacePanelState(), true);
}

export function getWorkspacePanelSnapshot(kind: string): WorkspacePanelSnapshot {
    assertWorkspacePanelKind(kind);
    return workspacePanelStore.getState().panels[kind];
}

export function getWorkspacePanelDockSnapshot(): WorkspacePanelDockSnapshot {
    return workspacePanelStore.getState().dock;
}

export function getWorkspaceShellChildSlot(slotKey: string): WorkspaceShellChildSlot {
    if (!SUPPORTED_WORKSPACE_SHELL_CHILD_SLOT_KEYS.has(slotKey)) {
        throw new Error(`Unsupported workspace shell child slot: ${String(slotKey)}`);
    }

    return WORKSPACE_SHELL_CHILD_SLOTS[slotKey as WorkspaceShellChildSlotKey];
}

function setWorkspacePanelSnapshot(kind: string, snapshot: WorkspacePanelSnapshot): void {
    assertWorkspacePanelKind(kind);
    workspacePanelStore.setState(currentState => ({
        panels: {
            ...currentState.panels,
            [kind]: snapshot,
        },
    }));
}

function rememberPanelKind(
    panelKinds: WorkspacePanelDockKind[],
    kind: WorkspacePanelDockKind,
    shouldRemember: boolean,
): WorkspacePanelDockKind[] {
    if (!shouldRemember) {
        return panelKinds;
    }

    return panelKinds.includes(kind) ? panelKinds : [...panelKinds, kind];
}

function reconcilePanelKindPresence(
    panelKinds: WorkspacePanelDockKind[],
    kind: WorkspacePanelDockKind,
    shouldRemember: boolean,
): WorkspacePanelDockKind[] {
    const nextPanelKinds = panelKinds.filter(panelKind => panelKind !== kind);
    return shouldRemember ? [...nextPanelKinds, kind] : nextPanelKinds;
}

function setWorkspacePanelDockSnapshot(
    kind: string,
    {
        fallbackReason = null,
        locked,
        pinned,
        status,
    }: {
        fallbackReason?: string | null;
        locked?: boolean;
        pinned?: boolean;
        status: string;
    },
): void {
    assertWorkspacePanelDockKind(kind);
    assertWorkspacePanelDockStatus(status);
    workspacePanelStore.setState(currentState => {
        const shouldKeepLocked = locked ?? currentState.dock.lockedPanelKinds.includes(kind);
        const shouldKeepPinned = pinned ?? currentState.dock.pinnedPanelKinds.includes(kind);

        return {
            dock: {
                activePanelKind: kind,
                activePanelStatus: status,
                fallbackReason,
                lockedPanelKinds: reconcilePanelKindPresence(currentState.dock.lockedPanelKinds, kind, shouldKeepLocked),
                openPanelKinds: rememberPanelKind(currentState.dock.openPanelKinds, kind, true),
                pinnedPanelKinds: reconcilePanelKindPresence(currentState.dock.pinnedPanelKinds, kind, shouldKeepPinned),
                updatedAt: Date.now(),
            },
        };
    });
}

export function recordWorkspacePanelMount(kind: string, state: unknown = null, bridge: unknown = null): void {
    assertWorkspacePanelKind(kind);
    setWorkspacePanelSnapshot(kind, {
        bridgeAttached: Boolean(bridge),
        kind,
        mountStatus: 'mounted',
        state: state ?? null,
        updatedAt: Date.now(),
    });
}

export function recordWorkspacePanelUpdate(kind: string, state: unknown = null, bridge: unknown = undefined): void {
    assertWorkspacePanelKind(kind);
    const previousSnapshot = getWorkspacePanelSnapshot(kind);
    setWorkspacePanelSnapshot(kind, {
        bridgeAttached: bridge === undefined ? previousSnapshot.bridgeAttached : Boolean(bridge),
        kind,
        mountStatus: 'mounted',
        state: state ?? null,
        updatedAt: Date.now(),
    });
}

export function recordWorkspacePanelUnmount(kind: string): void {
    assertWorkspacePanelKind(kind);
    setWorkspacePanelSnapshot(kind, createDefaultPanelSnapshot(kind));
}

export function recordWorkspacePanelDockIntent(
    kind: string,
    options: { locked?: boolean; pinned?: boolean } = {},
): void {
    setWorkspacePanelDockSnapshot(kind, {
        fallbackReason: null,
        locked: options.locked,
        pinned: options.pinned,
        status: 'loading',
    });
}

export function recordWorkspacePanelDockResult(
    kind: string,
    result: { fallbackReason?: string | null; locked?: boolean; pinned?: boolean; status?: string } = {},
): void {
    setWorkspacePanelDockSnapshot(kind, {
        fallbackReason: result.fallbackReason ?? null,
        locked: result.locked,
        pinned: result.pinned,
        status: result.status ?? 'success',
    });
}

/**
 * React shell owns the pinned state and projects it to the child slot only
 * after the store transition succeeds.
 */
export function recordWorkspacePanelDockPin(kind: string, pinned: boolean): void {
    assertWorkspacePanelDockKind(kind);
    const currentDock = getWorkspacePanelDockSnapshot();
    setWorkspacePanelDockSnapshot(kind, {
        fallbackReason: currentDock.activePanelKind === kind ? currentDock.fallbackReason : null,
        locked: pinned,
        pinned,
        status: currentDock.activePanelKind === kind ? currentDock.activePanelStatus : 'success',
    });
}

export function recordWorkspacePanelDockClose(
    kind: string,
    result: { locked?: boolean; pinned?: boolean; status?: string } = {},
): void {
    assertWorkspacePanelDockKind(kind);
    const shouldStayOpen = result.locked === true || result.pinned === true;
    if (shouldStayOpen) {
        setWorkspacePanelDockSnapshot(kind, {
            fallbackReason: null,
            locked: result.locked,
            pinned: result.pinned,
            status: result.status ?? 'success',
        });
        return;
    }

    workspacePanelStore.setState(currentState => ({
        dock: {
            ...currentState.dock,
            activePanelKind: currentState.dock.activePanelKind === kind ? null : currentState.dock.activePanelKind,
            activePanelStatus: currentState.dock.activePanelKind === kind ? 'idle' : currentState.dock.activePanelStatus,
            fallbackReason: currentState.dock.activePanelKind === kind ? null : currentState.dock.fallbackReason,
            openPanelKinds: currentState.dock.openPanelKinds.filter(panelKind => panelKind !== kind),
            updatedAt: Date.now(),
        },
    }));
}

export function subscribeWorkspacePanel(
    kind: string,
    listener: (snapshot: WorkspacePanelSnapshot) => void,
): () => void {
    assertWorkspacePanelKind(kind);
    let previousSnapshot = getWorkspacePanelSnapshot(kind);
    return workspacePanelStore.subscribe(currentState => {
        const nextSnapshot = currentState.panels[kind];
        if (nextSnapshot === previousSnapshot) {
            return;
        }
        previousSnapshot = nextSnapshot;
        listener(nextSnapshot);
    });
}

export function subscribeWorkspacePanelDock(
    listener: (snapshot: WorkspacePanelDockSnapshot) => void,
): () => void {
    let previousSnapshot = getWorkspacePanelDockSnapshot();
    return workspacePanelStore.subscribe(currentState => {
        const nextSnapshot = currentState.dock;
        if (nextSnapshot === previousSnapshot) {
            return;
        }
        previousSnapshot = nextSnapshot;
        listener(nextSnapshot);
    });
}
