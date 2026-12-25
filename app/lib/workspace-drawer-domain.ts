import type { WorkspaceDrawer } from './workspace-drawer-state';

export type { WorkspaceDrawer } from './workspace-drawer-state';

export type WorkspaceDrawerPorts = {
    get: (id: string) => WorkspaceDrawer | null | undefined;
    list: () => WorkspaceDrawer[];
    listVisible?: () => WorkspaceDrawer[];
    read: (key: string) => string | null;
    write: (key: string, value: string) => void;
    notify: () => void;
};

import {
    emitWorkspaceDrawerStateChange,
    getWorkspaceDrawer,
    getWorkspaceDrawerState,
    setWorkspaceDrawer,
} from './workspace-drawer-state';

export const workspaceChildSlotHostIds = {
    characterLibrary: 'right-nav-panel',
    worldInfo: 'WorldInfo',
    characterAuthoring: 'right-nav-panel',
    regex: 'RegexPanel',
    promptManager: 'left-nav-panel',
    settings: 'SettingsPanel',
} as const;

export type WorkspaceChildSlotKey = keyof typeof workspaceChildSlotHostIds;

export function getWorkspaceChildSlotHostId(slotKey: WorkspaceChildSlotKey): string {
    return workspaceChildSlotHostIds[slotKey];
}

export function createWorkspaceShellPanelResult(kind: WorkspaceChildSlotKey, resultOrMounted: unknown) {
    if (resultOrMounted && typeof resultOrMounted === 'object') {
        return resultOrMounted;
    }

    return resultOrMounted
        ? { kind, mounted: true, status: 'mounted' }
        : { kind, mounted: false, reason: 'feature-disabled', status: 'fallback' };
}

export type WorkspaceChildSlotOwnerPorts = {
    drawer: Pick<ReturnType<typeof createWorkspaceDrawerService>, 'close' | 'setPinned'>;
    isSupportedSlot?: (slotKey: string) => boolean;
    hasMountTarget?: (hostId: string) => boolean;
    clearWorldInfoProps?: () => void;
    clearCharacterAuthoringProps?: () => void;
};

export function createWorkspaceChildSlotOwner(ports: WorkspaceChildSlotOwnerPorts) {
    const supportedSlots = new Set<string>(Object.keys(workspaceChildSlotHostIds));
    const isSupportedSlot = (slotKey: string): slotKey is WorkspaceChildSlotKey => ports.isSupportedSlot
        ? ports.isSupportedSlot(slotKey)
        : supportedSlots.has(slotKey);
    const assertSupportedWorkspaceShellSlot: (slotKey: string) => asserts slotKey is WorkspaceChildSlotKey = slotKey => {
        if (!isSupportedSlot(slotKey)) {
            throw new Error(`Unsupported workspace shell slot: ${slotKey}`);
        }
    };
    const getSupportedWorkspaceShellSlotHostId = (slotKey: string): WorkspaceChildSlotKey => {
        assertSupportedWorkspaceShellSlot(slotKey);
        return slotKey;
    };
    const assertWorkspaceShellSlotMountTarget = (hasTarget: boolean, slotKey: string) => {
        if (!hasTarget) {
            throw new Error(`Workspace shell slot has no mount target: ${slotKey}`);
        }
    };

    const closeWorkspaceChildSlot = (slotKey: WorkspaceChildSlotKey, options: { force?: boolean } = {}) => {
        const hostId = getWorkspaceChildSlotHostId(slotKey);
        const closed = hostId ? ports.drawer.close(hostId, options) : false;
        if (slotKey === 'worldInfo' && closed) ports.clearWorldInfoProps?.();
        if (slotKey === 'characterAuthoring' && closed) ports.clearCharacterAuthoringProps?.();
        return {
            kind: slotKey,
            mounted: false,
            status: closed ? 'closed' : 'idle',
        };
    };

    return {
        closeWorkspaceChildSlot,
        deactivateWorkspaceShellSlot(slotKey: string) {
            assertSupportedWorkspaceShellSlot(slotKey);
            return closeWorkspaceChildSlot(slotKey);
        },
        setWorkspaceShellSlotPinned(slotKey: string, pinned: unknown) {
            const hostId = getSupportedWorkspaceShellSlotHostId(slotKey);
            const hasTarget = ports.hasMountTarget
                ? Boolean(hostId && ports.hasMountTarget(hostId))
                : Boolean(hostId);
            assertWorkspaceShellSlotMountTarget(hasTarget, slotKey);
            ports.drawer.setPinned(hostId as string, Boolean(pinned));
            return { kind: slotKey, mounted: true, status: 'mounted' };
        },
    };
}

let installedChildSlotOwner: ReturnType<typeof createWorkspaceChildSlotOwner> | null = null;

export function installWorkspaceChildSlotOwner(owner: ReturnType<typeof createWorkspaceChildSlotOwner>): void {
    installedChildSlotOwner = owner;
}

export function closeWorkspaceChildSlot(slotKey: WorkspaceChildSlotKey, options: { force?: boolean } = {}) {
    if (!installedChildSlotOwner) throw new Error('Workspace child slot owner is not installed');
    return installedChildSlotOwner.closeWorkspaceChildSlot(slotKey, options);
}

export function deactivateWorkspaceShellSlot(slotKey: string) {
    if (!installedChildSlotOwner) throw new Error('Workspace child slot owner is not installed');
    return installedChildSlotOwner.deactivateWorkspaceShellSlot(slotKey);
}

export function setWorkspaceShellSlotPinned(slotKey: string, pinned: unknown) {
    if (!installedChildSlotOwner) throw new Error('Workspace child slot owner is not installed');
    return installedChildSlotOwner.setWorkspaceShellSlotPinned(slotKey, pinned);
}

const openedKeys: Record<string, string> = {
    'left-nav-panel': 'LNavOpened', 'right-nav-panel': 'NavOpened',
    WorldInfo: 'WINavOpened', RegexPanel: 'RegexNavOpened', SettingsPanel: 'SettingsNavOpened',
};
const lockedKeys: Record<string, string> = { 'left-nav-panel': 'LNavLockOn', 'right-nav-panel': 'NavLockOn' };
const outsidePointerExclusions = '#character_cross, #avatar-and-name-block, #export_format_popup, #shadow_popup, [role="dialog"], [data-popup], .popup, #world_popup, .ui-widget, input, textarea, select, [role="textbox"], .text_pole, #toast-container, .wi-content-editor-modal, dialog[data-local-dialog], [data-react-workspace-shell-chrome]';

export function bindWorkspacePanelDismissal(ports: {
    page: Document;
    ElementType: typeof Element;
    createExportDismissal: () => { key: (key: string) => boolean; pointer: (button: boolean, popup: boolean) => void };
    getDrawerService: () => Pick<ReturnType<typeof createWorkspaceDrawerService>, 'handleOutsidePointer'> | null;
}): void {
    const exportDismissal = ports.createExportDismissal();
    ports.page.addEventListener('keydown', event => {
        if (exportDismissal.key(event.key)) {
            event.preventDefault();
            event.stopImmediatePropagation();
        }
    });
    function onOutsidePointer(event: Event) {
        const target = event.target instanceof ports.ElementType ? event.target : (event.target as Node | null)?.parentElement;
        exportDismissal.pointer(Boolean(target?.closest('#export_button')), Boolean(target?.closest('#export_format_popup')));
        ports.getDrawerService()?.handleOutsidePointer(target ?? null);
    }
    ports.page.documentElement.addEventListener('touchstart', onOutsidePointer);
    ports.page.documentElement.addEventListener('mousedown', onOutsidePointer);
}

export function createWorkspaceDrawerAdapter(ports: {
    read: (key: string) => string | null;
    write: (key: string, value: string) => void;
    notify: () => void;
}): WorkspaceDrawerPorts {
    const get = (id: string): WorkspaceDrawer | null => {
        let seeded = false;
        const readState = () => {
            let state = getWorkspaceDrawer(id);
            if (!state && !seeded) {
                seeded = true;
                const element = document.getElementById(id);
                if (element instanceof HTMLElement) {
                    state = setWorkspaceDrawer(id, {
                        open: element.dataset.drawerOpen === 'true' || element.classList.contains('openDrawer'),
                        pinned: element.dataset.drawerPinned === 'true' || element.classList.contains('pinnedOpen'),
                    });
                }
            }
            return state;
        };
        const state = readState();
        if (!state) {
            const element = document.getElementById(id);
            if (!(element instanceof HTMLElement)) return null;
            return {
                id,
                get open() { return element.dataset.drawerOpen === 'true' || element.classList.contains('openDrawer'); },
                set open(value: boolean) { setWorkspaceDrawer(id, { open: value }); },
                get pinned() { return element.dataset.drawerPinned === 'true' || element.classList.contains('pinnedOpen'); },
                set pinned(value: boolean) { setWorkspaceDrawer(id, { pinned: value }); },
            };
        }
        return {
            id,
            get open() { return getWorkspaceDrawer(id)?.open ?? false; },
            set open(value: boolean) { setWorkspaceDrawer(id, { open: value }); },
            get pinned() { return getWorkspaceDrawer(id)?.pinned ?? false; },
            set pinned(value: boolean) { setWorkspaceDrawer(id, { pinned: value }); },
        };
    };
    return {
        get,
        list: () => [...getWorkspaceDrawerState().values()]
            .filter(drawer => drawer.open)
            .map(drawer => {
                const wrapped = get(drawer.id);
                return wrapped ?? drawer;
            }),
        listVisible: () => {
            const contents = Array.from(document.querySelectorAll('.drawer-content'))
                .filter((element): element is HTMLElement => element instanceof HTMLElement && Boolean(element.offsetWidth || element.offsetHeight || element.getClientRects().length));
            return contents
                .map(element => get(element.id))
                .filter((drawer): drawer is WorkspaceDrawer => Boolean(drawer));
        },
        read: ports.read,
        write: ports.write,
        notify: ports.notify,
    };
}

export function installWorkspaceDrawerPorts(options: {
    factory: (ports: WorkspaceDrawerPorts) => ReturnType<typeof createWorkspaceDrawerService>;
    storage: { getItem(key: string): string | null; setItem(key: string, value: string): void };
}): void {
    installWorkspaceDrawerService({
        factory: options.factory,
        ports: createWorkspaceDrawerAdapter({
            read: key => options.storage.getItem(key),
            write: (key, value) => options.storage.setItem(key, value),
            notify: notifyWorkspaceDrawerStateChange,
        }),
    });
}

export function notifyWorkspaceDrawerStateChange(): void {
    emitWorkspaceDrawerStateChange();
    // Canonical shell event kept for compatibility consumers.
    globalThis.window?.dispatchEvent(new CustomEvent('emberdesk:workspace-drawer-change'));
}

const closeGuards = new Map<string, () => boolean>();
let workspaceDrawerService: ReturnType<typeof createWorkspaceDrawerService> | null = null;

export function installWorkspaceDrawerService(options: {
    factory: (ports: WorkspaceDrawerPorts) => ReturnType<typeof createWorkspaceDrawerService>;
    ports: WorkspaceDrawerPorts;
    setGuard?: (hostId: string, guard: (() => boolean) | null) => void;
}): void {
    const { factory, ports, setGuard = setWorkspaceDrawerCloseGuard } = options;
    workspaceDrawerService = factory(ports);
    for (const [id, guard] of closeGuards) setGuard(id, guard);
}

export function getInstalledWorkspaceDrawerService() {
    return workspaceDrawerService;
}

export async function openWorkspaceShellRegex() {
    const drawer = getInstalledWorkspaceDrawerService();
    if (!drawer) throw new Error('Workspace drawer service is not installed');
    await drawer.waitForOpen();
    await drawer.open(workspaceChildSlotHostIds.regex);
    await drawer.waitForOpen();
    return { kind: 'regex', mounted: true, status: 'success' };
}

export async function openWorkspaceShellPromptManager({ preserveOpenDrawers = false } = {}) {
    const drawer = getInstalledWorkspaceDrawerService();
    if (!drawer) throw new Error('Workspace drawer service is not installed');
    await drawer.waitForOpen();
    await drawer.open(workspaceChildSlotHostIds.promptManager, { preserveOpenDrawers });
    await drawer.waitForOpen();
    return { kind: 'promptManager', mounted: true, status: 'success' };
}

export function setWorkspaceDrawerCloseGuard(hostId: string, guard: (() => boolean) | null): void {
    if (guard) closeGuards.set(hostId, guard);
    else closeGuards.delete(hostId);
    workspaceDrawerService?.setCloseGuard(hostId, guard);
}

export function createWorkspaceDrawerService(ports: WorkspaceDrawerPorts) {
    const guards = new Map<string, () => boolean>();
    let queue = Promise.resolve();
    const allowed = (id: string) => {
        const guard = guards.get(id);
        return !guard || Boolean(guard());
    };
    const persistOpen = (drawer: WorkspaceDrawer, open: boolean) => {
        drawer.open = open;
        const key = openedKeys[drawer.id];
        if (key) ports.write(key, String(open));
    };
    const isNarrowViewport = () => typeof window !== 'undefined' && window.innerWidth <= 1000;
    const close = (id: string, { force = false } = {}) => {
        const drawer = ports.get(id);
        const effectiveForce = force || isNarrowViewport();
        if (!drawer || (!effectiveForce && drawer.pinned) || !allowed(id)) return false;
        if (effectiveForce) drawer.pinned = false;
        persistOpen(drawer, false);
        ports.notify();
        return true;
    };
    const open = (id: string, { preserveOpenDrawers = false } = {}) => {
        const next = queue.then(() => {
            const drawer = ports.get(id);
            if (!drawer) return;
            if (!preserveOpenDrawers) {
                for (const other of ports.list()) {
                    if (other.id !== id && other.open && !other.pinned && allowed(other.id)) persistOpen(other, false);
                }
            }
            persistOpen(drawer, true);
            ports.notify();
        });
        queue = next.catch(() => {});
        return next;
    };
    return {
        open, close,
        waitForOpen: () => queue,
        setCloseGuard(id: string, guard: (() => boolean) | null) {
            if (guard) guards.set(id, guard); else guards.delete(id);
        },
        setPinned(id: string, pinned: boolean) {
            const drawer = ports.get(id);
            if (!drawer) throw new Error(`Workspace drawer has no mount target: ${id}`);
            drawer.pinned = pinned;
            const key = lockedKeys[id];
            if (key) ports.write(key, String(pinned));
        },
        initializePins({ mobile, width }: { mobile: boolean; width: number }) {
            if (mobile || width <= 1000) {
                for (const id of Object.keys(lockedKeys)) {
                    const drawer = ports.get(id);
                    if (drawer) drawer.pinned = false;
                }
                return;
            }
            // Prioritize chat reading space on first visit: side rails start
            // collapsed and unpinned unless the user explicitly persisted them.
            for (const key of ['LNavOpened', 'NavOpened', 'LNavLockOn', 'NavLockOn']) {
                if (ports.read(key) === null) ports.write(key, 'false');
            }
            for (const [id, key] of Object.entries(lockedKeys)) {
                const drawer = ports.get(id);
                if (drawer) drawer.pinned = ports.read(key) === 'true';
            }
        },
        getRestorable({ mobile, width }: { mobile: boolean; width: number }) {
            if (mobile || width <= 1000) return [];
            return Object.entries(openedKeys).filter(([, key]) => ports.read(key) === 'true').map(([id]) => id);
        },
        closeUnpinned() {
            for (const drawer of ports.list()) if (drawer.open && !drawer.pinned) close(drawer.id);
        },
        handleEscape(phase: 'primary' | 'world' | 'right') {
            const visible = ports.listVisible ? ports.listVisible() : ports.list().filter(drawer => drawer.open);
            const narrow = isNarrowViewport();
            const selected = visible.filter(drawer => phase === 'primary'
                ? drawer.id !== 'WorldInfo' && drawer.id !== 'right-nav-panel'
                : phase === 'world' ? drawer.id === 'WorldInfo' : drawer.id === 'right-nav-panel' && (narrow || !drawer.pinned));
            for (const drawer of selected) close(drawer.id, { force: narrow });
            return selected.length > 0;
        },
        handleOutsidePointer(target: Pick<Element, 'closest'> | null) {
            if (!target || target.closest(outsidePointerExclusions) || target.closest('[data-drawer-open="true"], .openDrawer')) return;
            for (const drawer of ports.list()) {
                if (drawer.id && drawer.open && !drawer.pinned) close(drawer.id);
            }
        },
    };
}
