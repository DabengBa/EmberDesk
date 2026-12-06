import { Fragment, StrictMode, Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactElement } from 'react';
import { flushSync } from 'react-dom';
import { createWorkspacePortalMount, type WorkspacePortalMount } from './compat/workspace-portals';

import {
    attachGlobalCompatibilityBridge,
} from './compat/global-compatibility-bridge.js';
import { translate, useTranslated } from './compat/i18n.js';

import type {
    WorkspaceDockPanelKind,
    WorkspaceShellCommands,
    WorkspaceShellSlotKey,
} from './compat/workspace-commands';
import {
    getWorkspacePanelDockSnapshot,
    getWorkspaceShellChildSlot,
    recordWorkspacePanelDockIntent,
    recordWorkspacePanelDockClose,
    recordWorkspacePanelDockResult,
    subscribeWorkspacePanelDock,
} from './stores/workspace-panel-store.js';
import { getWorkspaceDrawer, useWorkspaceDrawerState } from './lib/workspace-drawer-state';
export { mountLocalDialog } from './components/local-dialogs/LocalDialog';
export { createPopupRuntime } from './components/local-dialogs/PopupRuntime';

import type { BulkTagEditorRuntime, TagManagementRuntime } from './components/tags/types';
import type { BulkTagEditorProps } from './components/tags/BulkTagEditor';
import type { TagManagementProps } from './components/tags/TagManagement';
import {
    publishBulkTagEditorProps as publishBulkTagEditorSnapshot,
    publishCharacterWorldInfoEditorProps as publishCharacterWorldInfoEditorSnapshot,
    publishTagManagementProps as publishTagManagementSnapshot,
} from './compat/declarative-popup-panels';





import { ChatComposer, type ChatComposerProps } from './components/composer/ChatComposer';

import type { CharacterWorldInfoEditorProps } from './components/character-world-info/CharacterWorldInfoEditor';

export { createWorkspaceDrawerService, updateCharacterSearchSort } from './lib/workspace-drawer-service';
export { createHistoryPanelController, createHistoryDisplayCommand, createExportPopupController, createExportPopupDismissal, projectHistoryChats, mergeAttachmentFiles } from './lib/history-panel-service';
export { SelectChatPopup } from './components/select-chat/SelectChatPopup';
export function mountFixtureSelectChatPopup(container: HTMLElement, props: React.ComponentProps<typeof SelectChatPopup>): WorkspacePortalMount {
    const portal = createWorkspacePortalMount(container);
    portal.render(
        <StrictMode>
            <Theme theme={emberDeskTheme} mode="dark">
                <SelectChatPopup {...props} />
            </Theme>
        </StrictMode>,
        true,
    );
    return portal;
}

import { WorkspacePromptPanel } from './components/workspace/WorkspacePromptPanel';
export { createPresetService } from './lib/preset-service';
export { connectProvider, testProviderConnection } from './lib/provider-connection-service';
import type { PresetService } from './lib/preset-service';
import type { PromptPanelBridge } from './components/prompt-panel/PromptPanel';




import { SelectChatPopup } from './components/select-chat/SelectChatPopup';

import { OptionsMenu, type OptionsMenuRuntime } from './components/options-menu/OptionsMenu';


import * as stylex from '@stylexjs/stylex';
import { characterOverlayStyles } from './styles/character-contract.styles';
import { workspaceShellStyles } from './styles/workspace-panels.styles.js';
import { Theme } from '@astryxdesign/core';
import { emberDeskTheme } from './lib/theme-tokens';
import '@astryxdesign/core/astryx.css';

type WorkspacePanelDockStatus = 'idle' | 'disabled' | 'loading' | 'empty' | 'success' | 'error';

interface WorkspacePanelDockDispatchResult {
    locked?: boolean;
    mounted?: boolean;
    pinned?: boolean;
    reason?: string;
    status?: string;
}

interface WorkspacePanelDockSnapshot {
    activePanelKind: WorkspaceDockPanelKind | null;
    activePanelStatus: WorkspacePanelDockStatus;
    fallbackReason: string | null;
    lockedPanelKinds: WorkspaceDockPanelKind[];
    openPanelKinds: WorkspaceDockPanelKind[];
    pinnedPanelKinds: WorkspaceDockPanelKind[];
    updatedAt: number;
}


export interface WorkspaceShellChromeState {
    activeContext?: 'none' | 'assistant' | 'character';
    contextTitle?: string;
    status?: 'loading' | 'empty' | 'success' | 'error';
}

interface WorkspaceShellNavigationEntry {
    command: keyof WorkspaceShellCommands;
    icon: string;
    label: string;
    panelKind?: WorkspaceDockPanelKind;
    slotKey?: WorkspaceShellSlotKey;
}

const workspaceShellNavigationEntries: WorkspaceShellNavigationEntry[] = [
    { command: 'openPromptManager', icon: 'fa-sliders', label: 'Prompt', panelKind: 'promptManager', slotKey: 'promptManager' },
    { command: 'openCharacterLibrary', icon: 'fa-address-book', label: 'Character library', panelKind: 'characterLibrary', slotKey: 'characterLibrary' },
    { command: 'openWorldInfo', icon: 'fa-book-atlas', label: 'World book', panelKind: 'worldInfo', slotKey: 'worldInfo' },
    { command: 'openRegex', icon: 'fa-code', label: 'Regex', panelKind: 'regex', slotKey: 'regex' },
    { command: 'openSettings', icon: 'fa-gear', label: 'Settings', panelKind: 'settings', slotKey: 'settings' },
];

function asWorkspacePanelDockDispatchResult(result: unknown): WorkspacePanelDockDispatchResult {
    if (!result || typeof result !== 'object') {
        return {};
    }

    return result as WorkspacePanelDockDispatchResult;
}

function getWorkspacePanelDockFallbackReason(result: unknown) {
    const dispatchResult = asWorkspacePanelDockDispatchResult(result);
    return typeof dispatchResult.reason === 'string' && dispatchResult.reason.trim()
        ? dispatchResult.reason
        : null;
}

function normalizeWorkspacePanelDockStatus(result: unknown) {
    const dispatchResult = asWorkspacePanelDockDispatchResult(result);
    if (dispatchResult.mounted === true || dispatchResult.status === 'mounted') {
        return 'success';
    }

    if (dispatchResult.status === 'disabled') {
        return 'disabled';
    }

    if (dispatchResult.status === 'fallback') {
        return dispatchResult.reason === 'feature-disabled' ? 'disabled' : 'error';
    }

    if (
        dispatchResult.status === 'loading'
        || dispatchResult.status === 'empty'
        || dispatchResult.status === 'success'
        || dispatchResult.status === 'error'
    ) {
        return dispatchResult.status;
    }

    return 'success';
}

function useWorkspacePanelDockSnapshot() {
    const [dockSnapshot, setDockSnapshot] = useState<WorkspacePanelDockSnapshot>(
        () => getWorkspacePanelDockSnapshot() as WorkspacePanelDockSnapshot,
    );

    useEffect(() => subscribeWorkspacePanelDock((nextSnapshot: WorkspacePanelDockSnapshot) => {
        setDockSnapshot(nextSnapshot);
    }), []);

    return dockSnapshot;
}

function executeWorkspaceShellNavigationCommand(
    commands: WorkspaceShellCommands | undefined,
    command: WorkspaceShellNavigationEntry['command'],
) {
    if (!commands) {
        return undefined;
    }

    switch (command) {
        case 'openCharacterLibrary':
            return commands.openCharacterLibrary();
        case 'openWorldInfo':
            return commands.openWorldInfo();
        case 'openSettings':
            return commands.openSettings();
        case 'openCharacterAuthoring':
            return commands.openCharacterAuthoring();
        case 'openRegex':
            return commands.openRegex();
        case 'openPromptManager':
            return commands.openPromptManager();
        case 'activateWorkspaceShellSlot':
        case 'deactivateWorkspaceShellSlot':
        case 'closeWorkspacePanel':
        case 'setWorkspaceShellSlotPinned':
            throw new Error(`Workspace shell command requires explicit arguments: ${command}`);
    }
}

export interface ReactWorkspaceShellChromeProps {
    state?: WorkspaceShellChromeState;
    commands?: WorkspaceShellCommands;
}

export function ReactWorkspaceShellChrome({
    state: initialState = {},
    commands,
}: ReactWorkspaceShellChromeProps) {
    useTranslated('');
    const [eventState, setEventState] = useState<WorkspaceShellChromeState | null>(null);
    useEffect(() => {
        const onChromeState = (event: Event) => {
            setEventState((event as CustomEvent<WorkspaceShellChromeState>).detail ?? null);
        };
        window.addEventListener('emberdesk:workspace-shell-chrome-state', onChromeState);
        return () => window.removeEventListener('emberdesk:workspace-shell-chrome-state', onChromeState);
    }, []);
    const state = eventState ?? initialState;
    const contextTitle = state.contextTitle?.trim() || 'Choose a character';
    const status = state.status ?? (state.activeContext === 'none' ? 'empty' : 'success');
    const dockSnapshot = useWorkspacePanelDockSnapshot();
    const drawerState = useWorkspaceDrawerState();
    const panelDispatchSequenceRef = useRef(0);
    // A close intent queues a deferred unmount behind setTimeout; while it is
    // pending the dock snapshot still reports the panel as active, so a second
    // click in that window must mean "reopen" (supersede the close), not a
    // second close that would outlive the reopen.
    const pendingCloseIntentRef = useRef<string | null>(null);


    // Drawers can close without a nav dispatch (Escape, the chrome close
    // button, mutual exclusion when another drawer opens). The legacy shell
    // emits emberdesk:workspace-drawer-change from its open/close funnels;
    // reconcile the dock highlight so a closed drawer's entry does not stay
    // pressed.
    useEffect(() => {
        const reconcileDockWithDrawer = () => {
            const dock = getWorkspacePanelDockSnapshot();
            const active = dock.activePanelKind;
            if (!active) return;
            const entry = workspaceShellNavigationEntries.find(
                candidate => candidate.panelKind === active && candidate.slotKey,
            );
            if (!entry?.slotKey || pendingCloseIntentRef.current === active) return;
            const slot = getWorkspaceShellChildSlot(entry.slotKey);
            const drawer = getWorkspaceDrawer(slot.mountTarget.startsWith('#') ? slot.mountTarget.slice(1) : slot.mountTarget);
            if (drawer && !drawer.open) {
                recordWorkspacePanelDockClose(active);
            }
        };
        document.addEventListener('emberdesk:workspace-drawer-state-change', reconcileDockWithDrawer);
        return () => document.removeEventListener('emberdesk:workspace-drawer-state-change', reconcileDockWithDrawer);
    }, []);

    const dispatchCommand = useCallback(async (entry: WorkspaceShellNavigationEntry) => {
        const dispatchSequence = panelDispatchSequenceRef.current + 1;
        if (entry.panelKind) {
            panelDispatchSequenceRef.current = dispatchSequence;
            recordWorkspacePanelDockIntent(entry.panelKind);
        }

        try {
            const result = entry.slotKey
                ? await commands?.activateWorkspaceShellSlot(entry.slotKey)
                : await executeWorkspaceShellNavigationCommand(commands, entry.command);
            if (entry.panelKind) {
                if (panelDispatchSequenceRef.current !== dispatchSequence) {
                    return;
                }
                recordWorkspacePanelDockResult(entry.panelKind, {
                    fallbackReason: getWorkspacePanelDockFallbackReason(result),
                    status: normalizeWorkspacePanelDockStatus(result),
                });
            }
        } catch (error) {
            if (entry.panelKind) {
                if (panelDispatchSequenceRef.current !== dispatchSequence) {
                    return;
                }
                recordWorkspacePanelDockResult(entry.panelKind, {
                    fallbackReason: 'action-failed',
                    status: 'error',
                });
            }
            console.warn('React workspace shell panel action failed.', error);
        }
    }, [commands]);

    const closePanel = useCallback(async (entry: WorkspaceShellNavigationEntry) => {
        if (!entry.panelKind) {
            return;
        }

        const dispatchSequence = panelDispatchSequenceRef.current + 1;
        panelDispatchSequenceRef.current = dispatchSequence;
        try {
            if (entry.slotKey) {
                await commands?.deactivateWorkspaceShellSlot(entry.slotKey);
            } else {
                await commands?.closeWorkspacePanel(entry.panelKind);
            }
            if (panelDispatchSequenceRef.current !== dispatchSequence) {
                return;
            }
            // A close guard (e.g. unsaved settings) may have refused the close;
            // the drawer is still open, so keep the dock highlight.
            const slot = entry.slotKey ? getWorkspaceShellChildSlot(entry.slotKey) : null;
            const drawer = slot ? getWorkspaceDrawer(slot.mountTarget.startsWith('#') ? slot.mountTarget.slice(1) : slot.mountTarget) : null;
            if (drawer?.open) {
                return;
            }
            recordWorkspacePanelDockClose(entry.panelKind);
        } catch (error) {
            if (panelDispatchSequenceRef.current !== dispatchSequence) {
                return;
            }
            recordWorkspacePanelDockResult(entry.panelKind, {
                fallbackReason: 'close-failed',
                status: 'error',
            });
            console.warn('React workspace shell panel close failed.', error);
        }
    }, [commands]);


    return (
        <header
            {...stylex.props(workspaceShellStyles.chrome)}
            data-react-workspace-shell-chrome="true"
            data-react-workspace-shell-chrome-status={status}
            data-react-workspace-shell-chrome-context={state.activeContext ?? 'none'}
            data-doc-id="feature.next_workspace_shell page.chat_workspace"
        >
            <section {...stylex.props(workspaceShellStyles.context)} aria-label="Current workspace context">
                <div {...stylex.props(workspaceShellStyles.title)}>{contextTitle}</div>
            </section>
            <nav {...stylex.props(workspaceShellStyles.nav)} aria-label={translate('Workspace navigation')}>
                {workspaceShellNavigationEntries.map(sourceEntry => {
                    const entry = { ...sourceEntry, label: translate(sourceEntry.label) };
                    const isPanelEntryActive = Boolean(entry.panelKind && dockSnapshot.activePanelKind === entry.panelKind);
                    const childSlot = entry.slotKey ? getWorkspaceShellChildSlot(entry.slotKey) : null;
                    const drawerId = childSlot?.mountTarget.startsWith('#')
                        ? childSlot.mountTarget.slice(1)
                        : childSlot?.mountTarget;
                    const drawer = drawerId
                        ? drawerState.get(drawerId) ?? getWorkspaceDrawer(drawerId)
                        : null;
                    const isPinned = Boolean(drawer?.pinned);
                    const panelActionLabel = entry.panelKind
                        ? `${isPanelEntryActive && dockSnapshot.activePanelStatus !== 'error' && !isPinned ? 'Close' : 'Open'} ${entry.label}`
                        : entry.label;
                    return (
                        <Fragment key={entry.command}>
                            <button
                                type="button"
                                {...stylex.props(workspaceShellStyles.navButton, isPanelEntryActive ? workspaceShellStyles.navButtonActive : null)}
                                aria-label={panelActionLabel}
                                title={panelActionLabel}
                                aria-pressed={entry.panelKind ? isPanelEntryActive : undefined}
                                data-workspace-shell-panel-entry={entry.panelKind}
                                data-workspace-shell-panel-active={isPanelEntryActive ? 'true' : 'false'}
                                data-workspace-shell-child-slot={entry.slotKey}
                                data-workspace-shell-child-slot-owner={childSlot?.contentOwner}
                                onClick={(event) => {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    if (entry.panelKind
                                        && isPanelEntryActive
                                        && pendingCloseIntentRef.current !== entry.panelKind
                                        && dockSnapshot.activePanelStatus !== 'error'
                                        && !isPinned) {
                                        pendingCloseIntentRef.current = entry.panelKind;
                                        window.setTimeout(() => {
                                            void closePanel(entry).finally(() => {
                                                if (pendingCloseIntentRef.current === entry.panelKind) {
                                                    pendingCloseIntentRef.current = null;
                                                }
                                            });
                                        }, 0);
                                        return;
                                    }
                                    window.setTimeout(() => {
                                        void dispatchCommand(entry);
                                    }, 0);
                                }}
                            >
                                <i className={`fa-solid ${entry.icon}`} aria-hidden="true" />
                                <span {...stylex.props(workspaceShellStyles.navButtonLabel)}>{entry.label}</span>
                            </button>
                        </Fragment>
                    );
                })}
            </nav>
        </header>
    );
}


const mountedSmallPanels = new WeakMap<HTMLElement, WorkspacePortalMount>();


function mountSmallPanel(container: HTMLElement, element: ReactElement) {
    attachGlobalCompatibilityBridge();
    if (mountedSmallPanels.get(container)?.isMounted()) {
        return;
    }

    const portal = createWorkspacePortalMount(container);
    mountedSmallPanels.set(container, portal);
    // Commit synchronously: adapters bind legacy handlers to the rendered
    // IDs immediately after the mount call returns.
    portal.render(
        <StrictMode>
            <Theme theme={emberDeskTheme} mode="dark">
                <Suspense fallback={null}>
                    {element}
                </Suspense>
            </Theme>
        </StrictMode>,
        true,
    );
}


/**
 * Publishes the Tag Management owner state. WorkspaceHost's declarative
 * owner renders into the popup host; this compatibility wrapper keeps the
 * native bridge surface while removing the second React root owner.
 */
export function publishTagManagementProps(
    container: HTMLElement,
    options: { runtime?: TagManagementRuntime; bogusFolders?: boolean },
    close?: () => void,
) {
    const { runtime, bogusFolders = true } = options;
    if (!runtime) return () => undefined;
    const props: TagManagementProps = { runtime, bogusFolders };
    return publishTagManagementSnapshot(container, props, close);
}

/**
 * Publishes the bulk tag editor owner state. Native code keeps the popup
 * chrome; React owns the tag editing surface from WorkspaceHost.
 */
export function publishBulkTagEditorProps(
    container: HTMLElement,
    options: {
        runtime: BulkTagEditorRuntime;
        avatars?: Array<{ id: string; name: string; url: string; isFav: boolean }>;
        onClose?: () => void;
        onOpenTagManager?: () => void;
    },
    close?: () => void,
) {
    const { className } = stylex.props(characterOverlayStyles.bulkShadow);
    if (className) container.parentElement?.classList.add(...className.split(' '));
    const bodyClass = stylex.props(characterOverlayStyles.bulkBody).className;
    if (bodyClass) container.classList.add(...bodyClass.split(' '));
    const props: BulkTagEditorProps = {
        runtime: options.runtime,
        avatars: options.avatars,
        onClose: options.onClose,
        onOpenTagManager: options.onOpenTagManager,
    };
    return publishBulkTagEditorSnapshot(container, props, close);
}

export function publishCharacterWorldInfoEditorProps(
    container: HTMLElement,
    props: CharacterWorldInfoEditorProps,
    close?: () => void,
) {
    return publishCharacterWorldInfoEditorSnapshot(container, props, close);
}

export function unmountSmallPanel(container: HTMLElement) {
    const root = mountedSmallPanels.get(container);
    mountedSmallPanels.delete(container);
    root?.unmount();
}

export { createPromptManagerDomain } from './lib/prompt-manager';
export { createPromptPanelService } from './lib/prompt-panel-service';
export { createToolBindingsService } from './lib/tool-bindings-service';


/**
 * Mounts the Macro documentation browser inside a caller-provided node
 * (e.g. inside a chat message). The adapter supplies live MacroDefinition
 * objects and the legacy detail/signature renderers as helpers.
 */



/**
 * Mounts the chat composer markup into #send_form. Synchronous commit:
 * script.js binds #send_but/#send_textarea handlers immediately after.
 */
export function mountChatComposer(container: HTMLElement, props: ChatComposerProps) {
    mountSmallPanel(container, <ChatComposer {...props} />);
}


/**
 * Mounts the AI response configuration drawer into #left-nav-panel.
 * The outer markup preserves legacy IDs so openai.js bindings, the preset
 * manager, and settings_map wiring reactivate unchanged; the prompt list
 * inside #completion_prompt_manager uses the prompt bridge; preset fields and
 * actions use the typed service over the same live settings authority.
 */
export function mountPromptPanel(container: HTMLElement, bridge: PromptPanelBridge, presetService: PresetService) {
    mountSmallPanel(container, <WorkspacePromptPanel bridge={bridge} presetService={presetService} />);
}


export { importHistoryFiles, exportCharacter, createHistoryRenameCommand, deleteHistoryChat, exportHistoryChat, runHistoryMenuAction } from './lib/history-panel-service';
export { createChatRecoveryDrafts, createPendingChatRecovery, restoreChatRecoveryDraft, createConditionalHistoryDelete, createIndexedDbDeleteAtomic } from './lib/chat-recovery-drafts';


let optionsMenuPortal: WorkspacePortalMount | null = null;
let optionsMenuContainer: HTMLElement | null = null;
let optionsMenuState = { showBackToMain: false, canRegenerate: false, canContinue: false };
const optionsMenuListeners = new Set<() => void>();
const subscribeOptionsMenu = (listener: () => void) => {
    optionsMenuListeners.add(listener);
    return () => { optionsMenuListeners.delete(listener); };
};
const getOptionsMenuState = () => optionsMenuState;
let optionsMenuCommand: ((id: string) => void) | undefined;
let optionsMenuRuntime: OptionsMenuRuntime | undefined;
const optionsMenuCloseRef: { current: (() => void) | null } = { current: null };

export function WorkspaceOptionsMenu({ onCommand, getRuntime }: {
    onCommand(id: string): void;
    getRuntime(): OptionsMenuRuntime | undefined;
}) {
    const state = useSyncExternalStore(subscribeOptionsMenu, getOptionsMenuState);
    const [runtime, setRuntime] = useState<OptionsMenuRuntime>();
    useEffect(() => { setRuntime(getRuntime()); }, [getRuntime]);
    return <OptionsMenu {...state} onCommand={onCommand} runtime={runtime} closeRef={optionsMenuCloseRef} />;
}

function renderOptionsMenu() {
    if (!optionsMenuContainer?.isConnected) {
        return;
    }
    optionsMenuPortal ??= createWorkspacePortalMount(optionsMenuContainer);
    optionsMenuPortal.render(
        <StrictMode>
            <Theme theme={emberDeskTheme} mode="dark">
                <OptionsMenu {...optionsMenuState} onCommand={optionsMenuCommand} runtime={optionsMenuRuntime} closeRef={optionsMenuCloseRef} />
            </Theme>
        </StrictMode>,
        true,
    );
}

export function mountOptionsMenu(container: HTMLElement, state?: Partial<typeof optionsMenuState>, onCommand?: (id: string) => void, runtime?: OptionsMenuRuntime) {
    attachGlobalCompatibilityBridge();
    if (optionsMenuContainer !== container) {
        optionsMenuPortal?.unmount();
        optionsMenuPortal = null;
    }
    optionsMenuContainer = container;
    optionsMenuCommand = onCommand;
    optionsMenuRuntime = runtime;
    optionsMenuState = { ...optionsMenuState, ...state };
    renderOptionsMenu();
}

export function closeOptionsMenu() {
    optionsMenuCloseRef.current?.();
}

export function updateOptionsMenuState(patch: Partial<typeof optionsMenuState>): boolean {
    if (!optionsMenuContainer?.isConnected && optionsMenuListeners.size === 0) {
        return false;
    }
    const keys = Object.keys(patch) as (keyof typeof optionsMenuState)[];
    if (keys.every(key => patch[key] === optionsMenuState[key])) return true;
    optionsMenuState = { ...optionsMenuState, ...patch };
    optionsMenuListeners.forEach(listener => listener());
    renderOptionsMenu();
    return true;
}


export function openDialoguePresentation(controller: ReturnType<typeof import('./lib/dialogue-service').createDialoguePresentationController>, content: unknown) {
    flushSync(() => controller.open(content));
}

export { createDialogueController, createDialoguePresentationController, getWorkspaceBulkDeleteController } from './lib/dialogue-service';
