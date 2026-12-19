import { Fragment, StrictMode, Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactElement } from 'react';
import { formatForDisplay } from '@tanstack/react-hotkeys';
import { appHotkeys, openHotkeysCheatSheet } from './lib/hotkeys/app-hotkeys';

import { createWorkspacePortalMount, type WorkspacePortalMount } from './components/workspace/workspace-portals';

import { translate, useTranslated } from './lib/i18n/index.ts';

import type {
    WorkspaceDockPanelKind,
    WorkspaceShellCommands,
    WorkspaceShellSlotKey,
} from './lib/workspace/commands';
import {
    getWorkspacePanelDockSnapshot,
    getWorkspaceShellChildSlot,
    recordWorkspacePanelDockIntent,
    recordWorkspacePanelDockClose,
    recordWorkspacePanelDockResult,
    subscribeWorkspacePanelDock,
} from './stores/workspace-panel-store.js';
import { getWorkspaceDrawer, useWorkspaceDrawerState } from './lib/workspace-drawer-state';
import { getWorkspaceChildSlotHostId } from './lib/workspace-drawer-domain';
export { mountLocalDialog } from './components/local-dialogs/LocalDialog';
export { createPopupRuntime } from './components/local-dialogs/PopupRuntime';

import type { BulkTagEditorRuntime, TagManagementRuntime } from './components/tags/types';
import type { BulkTagEditorProps } from './components/tags/BulkTagEditor';
import type { TagManagementProps } from './components/tags/TagManagement';
import {
    publishBulkTagEditorProps as publishBulkTagEditorSnapshot,
    publishCharacterWorldInfoEditorProps as publishCharacterWorldInfoEditorSnapshot,
    publishTagManagementProps as publishTagManagementSnapshot,
} from './lib/workspace/declarative-popup-panels';





import { ChatComposer, type ChatComposerProps } from './components/composer/ChatComposer';

import type { CharacterWorldInfoEditorProps } from './components/character-world-info/CharacterWorldInfoEditor';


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

import type { PresetService } from './lib/preset-service';
import type { PromptPanelBridge } from './components/prompt-panel/PromptPanel';




import { SelectChatPopup } from './components/select-chat/SelectChatPopup';

import { OptionsMenu, type OptionsMenuRuntime } from './components/options-menu/OptionsMenu';
import { getOptionsMenuAvailability, optionsMenuCloseRef, subscribeOptionsMenuAvailability, type OptionsMenuAvailability } from './components/options-menu/options-menu-state';


import * as stylex from '@stylexjs/stylex';
import { characterOverlayStyles } from './styles/character-contract.styles';
import { workspaceShellStyles } from './styles/workspace-panels.styles.js';
import { SlidingHighlight } from './components/controls/SlidingHighlight';
import { Button, Theme, ToggleButton } from '@astryxdesign/core';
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
    const contextTitle = state.contextTitle?.trim() || translate('Choose a character');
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
            const hostId = getWorkspaceChildSlotHostId(entry.slotKey);
            const drawer = hostId ? getWorkspaceDrawer(hostId) : null;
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
            const hostId = entry.slotKey ? getWorkspaceChildSlotHostId(entry.slotKey) : null;
            const drawer = hostId ? getWorkspaceDrawer(hostId) : null;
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
            <section {...stylex.props(workspaceShellStyles.context)} aria-label={translate('Current workspace context')}>
                <div {...stylex.props(workspaceShellStyles.title)}>{contextTitle}</div>
            </section>
            <nav {...stylex.props(workspaceShellStyles.nav)} aria-label={translate('Workspace navigation')}>
                <SlidingHighlight selected='button[aria-pressed="true"]' preferred={dockSnapshot.activePanelKind ? `button[data-workspace-shell-panel-entry="${dockSnapshot.activePanelKind}"][aria-pressed="true"]` : undefined} />
                {workspaceShellNavigationEntries.map(sourceEntry => {
                    const entry = { ...sourceEntry, label: translate(sourceEntry.label) };
                    const isPanelEntryActive = Boolean(entry.panelKind && dockSnapshot.activePanelKind === entry.panelKind);
                    const childSlot = entry.slotKey ? getWorkspaceShellChildSlot(entry.slotKey) : null;
                    const hostId = entry.slotKey ? getWorkspaceChildSlotHostId(entry.slotKey) : null;
                    const drawer = hostId
                        ? drawerState.get(hostId) ?? getWorkspaceDrawer(hostId)
                        : null;
                    const isNarrowViewport = typeof window !== 'undefined' && window.innerWidth <= 1000;
                    const isPinned = Boolean(drawer?.pinned) && !isNarrowViewport;
                    const isHostOpen = Boolean(drawer?.open);
                    const isNavActive = Boolean(isPanelEntryActive || isHostOpen);
                    const shouldCloseOnClick = Boolean(
                        entry.panelKind
                        && isNavActive
                        && dockSnapshot.activePanelStatus !== 'error'
                        && !isPinned,
                    );
                    const panelActionLabel = entry.panelKind
                        ? translate(shouldCloseOnClick ? 'Close ${0}' : 'Open ${0}').replace('${0}', entry.label)
                        : entry.label;
                    const handleNavClick = (event: React.MouseEvent<HTMLButtonElement>) => {
                        event.preventDefault();
                        event.stopPropagation();
                        if (shouldCloseOnClick && pendingCloseIntentRef.current !== entry.panelKind) {
                            pendingCloseIntentRef.current = entry.panelKind ?? null;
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
                    };
                    const navXstyle = [workspaceShellStyles.navButton, isNavActive ? workspaceShellStyles.navButtonActive : null];
                    const navIcon = <i className={`fa-solid ${entry.icon}`} aria-hidden="true" />;
                    const navLabel = <span {...stylex.props(workspaceShellStyles.navButtonLabel)}>{entry.label}</span>;
                    return (
                        <Fragment key={entry.command}>
                            {entry.panelKind ? (
                                <ToggleButton
                                    label={panelActionLabel}
                                    isPressed={isNavActive}
                                    icon={navIcon}
                                    xstyle={navXstyle}
                                    aria-label={panelActionLabel}
                                    tooltip={panelActionLabel}
                                    data-workspace-shell-panel-entry={entry.panelKind}
                                    data-workspace-shell-panel-active={isNavActive ? 'true' : 'false'}
                                    data-workspace-shell-child-slot={entry.slotKey}
                                    data-workspace-shell-child-slot-owner={childSlot?.contentOwner}
                                    onClick={handleNavClick}
                                >
                                    {navLabel}
                                </ToggleButton>
                            ) : (
                                <Button
                                    variant="ghost"
                                    label={panelActionLabel}
                                    icon={navIcon}
                                    xstyle={navXstyle}
                                    aria-label={panelActionLabel}
                                    tooltip={panelActionLabel}
                                    data-workspace-shell-panel-entry={entry.panelKind}
                                    data-workspace-shell-panel-active={isNavActive ? 'true' : 'false'}
                                    data-workspace-shell-child-slot={entry.slotKey}
                                    data-workspace-shell-child-slot-owner={childSlot?.contentOwner}
                                    onClick={handleNavClick}
                                >
                                    {navLabel}
                                </Button>
                            )}
                        </Fragment>
                    );
                })}
                <button
                    type="button"
                    {...stylex.props(workspaceShellStyles.navButton)}
                    aria-label={translate('Keyboard shortcuts')}
                    title={appHotkeys['workspace.shortcutsHelp'].hotkey
                        ? `${translate('Keyboard shortcuts')} (${formatForDisplay(appHotkeys['workspace.shortcutsHelp'].hotkey)})`
                        : translate('Keyboard shortcuts')}
                    data-workspace-shell-hotkeys-button="true"
                    onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        openHotkeysCheatSheet();
                    }}
                >
                    <i className="fa-solid fa-keyboard" aria-hidden="true" />
                    <span {...stylex.props(workspaceShellStyles.navButtonLabel)}>{translate('Shortcuts')}</span>
                </button>
            </nav>
        </header>
    );
}


const mountedSmallPanels = new WeakMap<HTMLElement, WorkspacePortalMount>();


function mountSmallPanel(container: HTMLElement, element: ReactElement) {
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





let optionsMenuPortal: WorkspacePortalMount | null = null;
let optionsMenuContainer: HTMLElement | null = null;


export function WorkspaceOptionsMenu({ onCommand, getRuntime }: {
    onCommand(id: string): void;
    getRuntime(): OptionsMenuRuntime | undefined;
}) {
    const state = useSyncExternalStore(subscribeOptionsMenuAvailability, getOptionsMenuAvailability);
    return <OptionsMenu {...state} onCommand={onCommand} getRuntime={getRuntime} closeRef={optionsMenuCloseRef} />;
}

export function mountOptionsMenu(container: HTMLElement, state?: Partial<OptionsMenuAvailability>, onCommand?: (id: string) => void, runtime?: OptionsMenuRuntime) {
    if (optionsMenuContainer !== container) {
        optionsMenuPortal?.unmount();
        optionsMenuPortal = null;
    }
    optionsMenuContainer = container;
    if (!container.isConnected) return;
    optionsMenuPortal ??= createWorkspacePortalMount(container);
    optionsMenuPortal.render(
        <StrictMode>
            <Theme theme={emberDeskTheme} mode="dark">
                <OptionsMenu {...state} onCommand={onCommand} runtime={runtime} closeRef={optionsMenuCloseRef} />
            </Theme>
        </StrictMode>,
        true,
    );
}


export { getWorkspaceBulkDeleteController } from './lib/dialogue-service';
