// The original-URL workspace imports these TypeScript owners from one Vite entry.
export * from '../lib/generation/shared-state';
export { createGenerationCallerService } from '../lib/generation/caller';
export { createGenerationDispatch } from '../lib/generation/dispatch.js';
export { createUserMessageService } from '../lib/generation/user-message-service.js';
export * from '../lib/generation/workspace';
export { createSettingsWriteOwner } from '../lib/settings-write-owner';
export {
    useWorkspaceDrawerState,
    getWorkspaceDrawerState,
    getWorkspaceDrawer,
    setWorkspaceDrawer,
    subscribeWorkspaceDrawerState,
    WORKSPACE_DRAWER_STATE_EVENT,
} from '../lib/workspace-drawer-state';
export {
    createWorkspaceDrawerService,
    createWorkspaceDrawerAdapter,
    installWorkspaceDrawerPorts,
    installWorkspaceDrawerService,
    installWorkspaceChildSlotOwner,
    getWorkspaceChildSlotHostId,
    closeWorkspaceChildSlot,
    createWorkspaceChildSlotOwner,
    createWorkspaceShellPanelResult,
    notifyWorkspaceDrawerStateChange,
    getInstalledWorkspaceDrawerService,
    setWorkspaceDrawerCloseGuard,
    bindWorkspacePanelDismissal,
} from '../lib/workspace-drawer-domain';
export * from '../lib/workspace-runtime-commands';
export { createWorkspaceRealtimeCoordinator } from '../lib/workspace-realtime-coordinator.js';
export * from '../lib/workspace-runtime-helpers';
export * from '../lib/workspace-route-bridge';
export { teardownWorkspacePopupPanels as teardownWorkspaceDeclarativePopupPanels } from '../compat/declarative-popup-panels';
export { initializeWorkspace, initializeWorkspaceUi, completeWorkspaceStartup, createDeferredWorkspaceStartup, prepareWorkspaceRuntime, fixViewport, initStandaloneMode } from '../lib/workspace-startup';
export * from '../compat/world-info-panel-props';

export * from '../compat/character-authoring-panel-props';
export * from '../compat/character-library-panel-props';
export * from '../compat/auxiliary-panels';
export * from '../compat/declarative-popup-panels';
export {
    WORKSPACE_POPUP_PANELS_EVENT,
    activateWorkspacePopupPanels,
    closeWorkspacePopupPanel,
    getWorkspacePopupPanels,
    installWorkspacePopupPanelPorts,
    openWorkspacePopupPanel,
    releaseWorkspacePopupPanel,
    reportWorkspacePopupPanelError,
    subscribeWorkspacePopupPanels,

} from '../compat/workspace-popup-panels';
export { publishWorkspaceMainChat } from './workspace-main-chat';
export { createLegacyDialogueRuntime } from '../lib/dialogue-service';
