import { useLayoutEffect } from 'react';
import { createPopper } from '@popperjs/core';
import type { ComponentProps } from 'react';
import type { ChatComposer } from '../composer/ChatComposer';
import type { CharacterPopup } from '../character-popup/CharacterPopup';
import type { RightNavPanel } from '../right-nav/RightNavPanel';
import type { WorkspacePromptPanel } from './WorkspacePromptPanel';
import type { SelectChatPopup } from '../select-chat/SelectChatPopup';
import type { WorldInfoSelectorRuntime } from '../panels/world-info-selector-types';
import type { ReactWorkspaceShellChromeProps, WorkspaceOptionsMenu } from '../../workspace-panels';
import type { DialogueDelMesRuntime, DialoguePopupContent, DialoguePopupControls, DialoguePopupInput } from '../dialogue-popups/DialoguePopups';
import { installWorkspaceI18n } from '../../compat/i18n.js';
import { getInstalledWorkspaceSettingsLifecycle, openWorkspaceSettingsDrawer } from '../../compat/workspace-settings';


import {
    activateWorkspaceRouteRuntime,
    applyWorkspaceRouteTargetFromRuntime,
    captureWorkspaceInitialRouteTarget,
    completeWorkspaceRouteHydration,
    syncWorkspaceSessionFromRuntime,
} from '../../lib/workspace-route-bridge';
import { installWorkspaceRouteTargetHandler } from '../../stores/workspace-session-store';
import { completeWorkspaceStartup, initializeWorkspace, initializeWorkspaceUi, initStandaloneMode, prepareWorkspaceRuntime, startWorkspaceRuntime } from '../../lib/workspace-startup';
import { patchMarkdownProcessor, reloadMarkdownProcessor } from '../../lib/generation/markdown.js';
import { createPopupRuntime } from '../local-dialogs/PopupRuntime';
import { createWorkspaceStartupProfile, getWorkspaceStartupProfile, roundStartupTime } from '../../lib/workspace-startup-profile.js';
import { getWorkspaceSettingsOwner } from '../../stores/workspace-settings-store';
import { editedMessageId, isChatSaving } from '../../stores/chat-store';
import { characters, getCharacterExportPopup, getWorkspaceShellChromeStateSnapshot, this_chid } from '../../compat/workspace-characters';
import { bindWorkspacePanelDismissal, createWorkspaceChildSlotOwner, createWorkspaceDrawerService, deactivateWorkspaceShellSlot, getInstalledWorkspaceDrawerService, installWorkspaceChildSlotOwner, installWorkspaceDrawerPorts, openWorkspaceShellPromptManager, openWorkspaceShellRegex, setWorkspaceShellSlotPinned } from '../../lib/workspace-drawer-domain';
import type { WorkspaceShellCommands, WorkspaceShellSlotKey } from '../../compat/workspace-commands';
import { clearWorldInfoPanelProps } from '../../compat/world-info-panel-props';
import { clearCharacterAuthoringPanelProps } from '../../compat/character-authoring-panel-props';
import { createExportPopupDismissal } from '../../lib/history-panel-service';
import { createWorkspaceShellChromeSync } from '../../lib/workspace-shell-chrome';
import { createWorkspaceBulkDeleteProps, createWorkspaceDialogueProps } from '../../compat/workspace-dialogue';
import { installSettingsDrawerCloseGuard } from './WorkspaceSettingsPanel';
import { getWorkspaceMainChat, refreshMainChatPresentation, scheduleMainChatMessageListPanelRefresh } from '../../compat/workspace-main-chat';
import { animation_duration, animation_easing } from '../../lib/workspace-motion';
import { updateOptionsMenuState } from '../options-menu/options-menu-state';
import { getWorkspaceHistoryProps } from '../../lib/chat/history-ops.js';

/* Font Awesome variants were previously injected alongside the retired legacy
   stylesheet; they only need a stable insertion point in the document head. */
const legacyFontStylesheets = ['/css/brands.min.css', '/css/bright.min.css'] as const;

export function useWorkspacePresentation() {
    useLayoutEffect(() => {
        const { body, documentElement } = document;
        body.classList.remove('login');
        body.classList.add('no-blur');

        const fontAwesomeAnchor = document.head.querySelector('link[rel="stylesheet"][href="/css/fontawesome.min.css"]');
        const links = legacyFontStylesheets.map(path => {
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = path;
            if (fontAwesomeAnchor) {
                document.head.insertBefore(link, fontAwesomeAnchor.nextSibling);
            } else {
                document.head.append(link);
            }
            return link;
        });

        const updateHeight = () => documentElement.style.setProperty('--doc-height', `${window.innerHeight}px`);
        updateHeight();
        window.addEventListener('resize', updateHeight);
        return () => {
            for (const link of links) link.remove();
            window.removeEventListener('resize', updateHeight);
            documentElement.style.removeProperty('--doc-height');
            body.classList.remove('no-blur');
            body.classList.add('login');
        };
    }, []);
}

function loadClassicScript(src: string): Promise<void> {
    return new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.addEventListener('load', () => resolve(), { once: true });
        script.addEventListener('error', () => reject(new Error(`Unable to load ${src}`)), { once: true });
        document.head.append(script);
    });
}

let startup: Promise<void> | undefined;

function bindWorkspaceDismissal() {
    const popup = getCharacterExportPopup();
    bindWorkspacePanelDismissal({
        page: document,
        ElementType: Element,
        createExportDismissal: () => createExportPopupDismissal({
            isOpen: popup.getExportPopupOpen,
            close: restoreFocus => popup.closeCharacterExportPopup({ restoreFocus }),
        }),
        getDrawerService: getInstalledWorkspaceDrawerService,
    });
}

export type WorkspacePanelProps = {
    chrome: ReactWorkspaceShellChromeProps;
    composer: ComponentProps<typeof ChatComposer>;
    character: ComponentProps<typeof CharacterPopup>;
    library: ComponentProps<typeof RightNavPanel>;
    prompt: ComponentProps<typeof WorkspacePromptPanel>;
    history: ComponentProps<typeof SelectChatPopup>;
    worldInfoSelector: WorldInfoSelectorRuntime;
    options: ComponentProps<typeof WorkspaceOptionsMenu>;
    bulkDelete: DialogueDelMesRuntime;
    dialogue: {
        input: ComponentProps<typeof DialoguePopupInput>;
        content: ComponentProps<typeof DialoguePopupContent>;
        commands: NonNullable<ComponentProps<typeof DialoguePopupControls>>['commands'];
    };
    exportCharacter(format: string): void;
};

async function prepareWorkspaceBootstrap() {
captureWorkspaceInitialRouteTarget();
activateWorkspaceRouteRuntime();
installWorkspaceRouteTargetHandler(applyWorkspaceRouteTargetFromRuntime);
const { prepareWorkspacePanels } = await import('../../compat/workspace-panels-entry');
await prepareWorkspacePanels();

await loadClassicScript('/lib/polyfill.js');
// Use original URLs so dependencies and the browser entry share module state.
// The native graph must initialize i18n before loading any domain ports.
// Absolute URLs also prevent Vite dev from appending ?import to native module identities.
const eventsPath = new URL('/lib/eventemitter.js', location.href).href;
await import(/* @vite-ignore */ eventsPath);
const i18nPath = new URL('/scripts/i18n.js', location.href).href;
const i18n = await import(/* @vite-ignore */ i18nPath);
installWorkspaceI18n(i18n);
const storagePath = new URL('/scripts/util/AccountStorage.js', location.href).href;
const { accountStorage } = await import(/* @vite-ignore */ storagePath);
installWorkspaceDrawerPorts({ storage: accountStorage, factory: createWorkspaceDrawerService });
const drawer = getInstalledWorkspaceDrawerService();
if (!drawer) throw new Error('Workspace drawer service is not installed');
installWorkspaceChildSlotOwner(createWorkspaceChildSlotOwner({
    drawer,
    hasMountTarget: hostId => document.getElementById(hostId) instanceof HTMLElement,
    clearWorldInfoProps: clearWorldInfoPanelProps,
    clearCharacterAuthoringProps: clearCharacterAuthoringPanelProps,
}));
installSettingsDrawerCloseGuard();
    return i18n;
}
async function loadWorkspaceRuntimeModules() {
const domainUrl = (name: string) => new URL(`/react/login/workspace/${name}.js`, location.href).href;
const settings = await import(/* @vite-ignore */ domainUrl('settings-runtime'));
settings.installSettingsDrawer();
const perf = await import(/* @vite-ignore */ domainUrl('perf-hooks'));
perf.installWorkspacePerfHooks();
const worldInfo = await import(/* @vite-ignore */ domainUrl('world-info-owner'));
worldInfo.installWorldInfoRuntime();
const generation = await import(/* @vite-ignore */ domainUrl('generation-runtime'));
generation.installGenerationContext();
const history = await import(/* @vite-ignore */ domainUrl('chat-history-runtime'));
history.installHistoryCommands();
const chat = await import(/* @vite-ignore */ domainUrl('chat-session-runtime'));
chat.installChatSessionRuntime();
const library = await import(/* @vite-ignore */ domainUrl('character-library-runtime'));
library.installCharacterTags();
const character = await import(/* @vite-ignore */ domainUrl('character-lifecycle-ports'));
character.installCharacterLifecycle();
const mainChat = await import(/* @vite-ignore */ domainUrl('main-chat-runtime'));
mainChat.installMessageRuntime();
mainChat.installMainChatPresentation();
const authoring = await import(/* @vite-ignore */ domainUrl('character-authoring-runtime'));
authoring.installCharacterAuthoringEvents();
perf.markWorkspaceDomainStartup();
const notifications = await import(/* @vite-ignore */ domainUrl('toast-lifecycle'));
notifications.configureWorkspaceToasts();
library.installCharacterGroupOverlay();
history.installChatMemoryEvents();
library.installCharacterLibraryFilter();
library.installCharacterReadRuntime();
const connectivity = await import(/* @vite-ignore */ domainUrl('connectivity-runtime'));
connectivity.startWorkspaceConnectivity();
generation.installGenerationEvents();
generation.installGenerationFacade();
settings.installSettingsLifecycle();
connectivity.installWorkspaceRealtime();
character.installCharacterHotswapRuntime();
history.installChatHistoryRuntime();
const routes = await import(/* @vite-ignore */ domainUrl('route-owners'));
routes.installWorkspaceRoutes();
const chatOpsPath = new URL('/react/login/workspace/chat-ops.js', location.href).href;
const { deleteMessagesFrom } = await import(/* @vite-ignore */ chatOpsPath);
const characterLifecyclePath = new URL('/react/login/workspace/character-lifecycle.js', location.href).href;
const { createOrEditCharacter, getCharacters, startCharacterRealtime, openWorkspaceShellCharacterLibrary, openWorkspaceShellCharacterAuthoring, getCharacterAuthoringMirror, runCharacterNavigation, toggleCharacterFormFavorite } = await import(/* @vite-ignore */ characterLifecyclePath);
const { installFrontendFrameRuntime } = await import('../../compat/frontend-frames');
await installFrontendFrameRuntime();
const requestContextPath = new URL('/scripts/request-context.js', location.href).href;
const { getRequestHeaders, loadCsrfToken } = await import(/* @vite-ignore */ requestContextPath);
const { cancelWorkspaceSpeech, deferredStartup, loadWorkspaceNativeStartupTasks } = await import('../../compat/workspace-startup-native');
const { stopStreamingOnWorkspaceUnload } = await import('../../lib/generation/shared-state');
const { canContinueLastReply, canRegenerateLastReply, sendTextareaMessage, stopGeneration } = await import('../../compat/workspace-generation-compat.js');
const { composer, characterFiles, createCharacterExport, worldInfoSelector, openWorldInfo, showBranchChatButtons, emitAppReady, initLateNativeFeatures, initMessageActions, getChatPreparationTasks, getCharacterPreparationTasks, preparationTasks, uiTasks, installUiContexts, installOpenAIServices, installAuxiliaryPanels, hydrateFeatures, requestComposerFocus, createPromptPanelProps, runOptionsMenuCommand, ...nativeInitializationTasks } = await loadWorkspaceNativeStartupTasks();
    return { deleteMessagesFrom, createOrEditCharacter, getCharacters, startCharacterRealtime, openWorkspaceShellCharacterLibrary, openWorkspaceShellCharacterAuthoring, getCharacterAuthoringMirror, runCharacterNavigation, toggleCharacterFormFavorite, getRequestHeaders, loadCsrfToken, cancelWorkspaceSpeech, deferredStartup, stopStreamingOnWorkspaceUnload, canContinueLastReply, canRegenerateLastReply, sendTextareaMessage, stopGeneration, composer, characterFiles, createCharacterExport, worldInfoSelector, openWorldInfo, showBranchChatButtons, emitAppReady, initLateNativeFeatures, initMessageActions, getChatPreparationTasks, getCharacterPreparationTasks, preparationTasks, uiTasks, installUiContexts, installOpenAIServices, installAuxiliaryPanels, hydrateFeatures, requestComposerFocus, createPromptPanelProps, runOptionsMenuCommand, ...nativeInitializationTasks };
}
function createWorkspaceChromeCommands(openBySlot: Record<WorkspaceShellSlotKey, () => unknown>): WorkspaceShellCommands {
    return {
        openCharacterLibrary: openBySlot.characterLibrary,
        openCharacterAuthoring: openBySlot.characterAuthoring,
        openWorldInfo: openBySlot.worldInfo,
        openRegex: openBySlot.regex,
        openPromptManager: openBySlot.promptManager,
        openSettings: openBySlot.settings,
        async activateWorkspaceShellSlot(slotKey) {
            if (!Object.hasOwn(openBySlot, slotKey)) throw new Error(`Unsupported workspace shell slot: ${slotKey}`);
            return openBySlot[slotKey]();
        },
        deactivateWorkspaceShellSlot,
        setWorkspaceShellSlotPinned,
        async closeWorkspacePanel(kind) {
            await getInstalledWorkspaceDrawerService()?.waitForOpen();
            return { kind, mounted: false, status: 'success' };
        },
    };
}
function createWorkspaceMenuRuntime(showBranchChatButtons: () => void, canRegenerateLastReply: () => boolean, canContinueLastReply: () => boolean) {
    return {
        getRuntime: () => {
            const button = document.getElementById('options_button');
            const menu = document.getElementById('options');
            if (!button || !menu) return;
            return {
                button, menu, createPopper,
                getMotion: () => ({ duration: animation_duration, easing: animation_easing }),
                onOpen: () => {
                    showBranchChatButtons();
                    updateOptionsMenuState({ canRegenerate: canRegenerateLastReply(), canContinue: canContinueLastReply() });
                },
            };
        },
    };
}
function createWorkspaceInitializationOverrides(deps: any) {
    return {
        loadSettings: () => getInstalledWorkspaceSettingsLifecycle().getSettings(),
        loadCharacters: () => deps.getCharacters({ required: true }),
        measure: deps.measureStartupStage,
        mark: deps.markStartup,
        initializeUi: () => initializeWorkspaceUi({
            ...deps.uiTasks,
            installPopupRuntime: () => deps.uiTasks.installPopupRuntime(createPopupRuntime),
            installContexts: () => deps.installUiContexts(refreshMainChatPresentation),
            bindDismissal: bindWorkspaceDismissal, initStandaloneMode, patchMarkdownProcessor, reloadMarkdownProcessor,
        }),
        hydrateFeatureModules: () => deps.hydrateFeatures({
            scheduleChatPresentation: scheduleMainChatMessageListPanelRefresh,
            refreshChatPresentation: refreshMainChatPresentation,
            openWorkspaceShellSettings: openWorkspaceSettingsDrawer,
        }),
        lateFeatureInit: deps.initLateNativeFeatures,
    };
}
function createWorkspaceCompletionPorts(deps: any) {
    return {
        registerBeforeUnload: (handler: EventListener) => window.addEventListener('beforeunload', handler),
        shouldWarnBeforeUnload: () => isChatSaving || (editedMessageId !== undefined && editedMessageId >= 0),
        reveal: deps.revealWorkspace,
        measure: deps.measureStartupStage,
        emitAppReady: deps.emitAppReady,
        startRealtime: deps.startCharacterRealtime,
        hydrateRoute: () => completeWorkspaceRouteHydration(String(getWorkspaceSettingsOwner().getOnlineStatus() ?? 'no_connection')),
        recordReadyTime: () => { deps.profile.appReadyAtMs = roundStartupTime(performance.now()); },
        mark: deps.markStartup,
        startDeferred: deps.deferredStartup.start,
    };
}
export function startWorkspace(commitPanels: (panels: WorkspacePanelProps) => void, revealWorkspace: () => void): Promise<void> {
    // StrictMode can run mount effects twice. The native workspace has one runtime per document.
    return startup ??= (async () => {
        const i18n = await prepareWorkspaceBootstrap();
    const { deleteMessagesFrom, createOrEditCharacter, getCharacters, startCharacterRealtime, openWorkspaceShellCharacterLibrary, openWorkspaceShellCharacterAuthoring, getCharacterAuthoringMirror, runCharacterNavigation, toggleCharacterFormFavorite, getRequestHeaders, loadCsrfToken, cancelWorkspaceSpeech, deferredStartup, stopStreamingOnWorkspaceUnload, canContinueLastReply, canRegenerateLastReply, sendTextareaMessage, stopGeneration, composer, characterFiles, createCharacterExport, worldInfoSelector, openWorldInfo, showBranchChatButtons, emitAppReady, initLateNativeFeatures, initMessageActions, getChatPreparationTasks, getCharacterPreparationTasks, preparationTasks, uiTasks, installUiContexts, installOpenAIServices, installAuxiliaryPanels, hydrateFeatures, requestComposerFocus, createPromptPanelProps, runOptionsMenuCommand, ...nativeInitializationTasks } = await loadWorkspaceRuntimeModules();

        const characterExport = createCharacterExport({ createOrEditCharacter, getRequestHeaders });
        const profile = getWorkspaceStartupProfile();
        const { measureStartupStage, markStartup } = createWorkspaceStartupProfile(profile);
        const { importSelectedCharacterFiles, replaceCharacterFromFile } = characterFiles;
        const { handleInput } = getCharacterAuthoringMirror();
        const openBySlot = { characterLibrary: openWorkspaceShellCharacterLibrary, characterAuthoring: openWorkspaceShellCharacterAuthoring, worldInfo: openWorldInfo, regex: openWorkspaceShellRegex, promptManager: openWorkspaceShellPromptManager, settings: openWorkspaceSettingsDrawer } satisfies Record<WorkspaceShellSlotKey, () => unknown>;
        const chromeCommands = createWorkspaceChromeCommands(openBySlot);
        const syncWorkspaceShellChromeState = createWorkspaceShellChromeSync({ getState: getWorkspaceShellChromeStateSnapshot, dispatchEvent: event => window.dispatchEvent(event), CustomEventType: CustomEvent });

        await startWorkspaceRuntime({
            prepare: () => prepareWorkspaceRuntime({
                commitPanels: () => {
                    installAuxiliaryPanels();
                    installOpenAIServices();
                    commitPanels({
                        character: { onFieldInput: handleInput },
                        library: {
                            onNavigate: runCharacterNavigation,
                            onFieldInput: handleInput,
                            onToggleFavorite: toggleCharacterFormFavorite,
                            importSelectedCharacterFiles,
                            replaceCharacterFromFile,
                            onExport: getCharacterExportPopup().toggleCharacterExportPopup,
                        },
                        exportCharacter: characterExport,
                        history: getWorkspaceHistoryProps(),
                        chrome: { state: getWorkspaceShellChromeStateSnapshot(), commands: chromeCommands },
                        composer: { composer, submit: sendTextareaMessage, stop: stopGeneration, attachFile: () => { void runOptionsMenuCommand('attachFile'); } },
                        prompt: createPromptPanelProps(),
                        worldInfoSelector,
                        options: { onCommand: runOptionsMenuCommand, ...createWorkspaceMenuRuntime(showBranchChatButtons, canRegenerateLastReply, canContinueLastReply) },
                        dialogue: createWorkspaceDialogueProps(),
                        bulkDelete: createWorkspaceBulkDeleteProps(deleteMessagesFrom, requestComposerFocus),
                    });
                },
                ...preparationTasks,
                ...getChatPreparationTasks(openWorkspaceShellCharacterLibrary),
                ...getCharacterPreparationTasks(),
                mountChat: refreshMainChatPresentation,
                initMessageActions: () => initMessageActions(
                    () => { getWorkspaceMainChat()?.commands.toggleMessageActionsShell({ kind: 'close' }); },
                    refreshMainChatPresentation,
                ),

                initLocales: i18n.initLocales,
                measure: measureStartupStage,
                currentAvatar: () => this_chid === undefined ? null : characters[Number(this_chid)]?.avatar ?? null,
                syncSession: replace => syncWorkspaceSessionFromRuntime({ replace }),
                syncChrome: syncWorkspaceShellChromeState,
                registerBeforeUnload: handler => window.addEventListener('beforeunload', handler),
                cancelTts: cancelWorkspaceSpeech,
                stopStreaming: stopStreamingOnWorkspaceUnload,
            }),
            initialize: () => {
                return initializeWorkspace({
                    ...nativeInitializationTasks, loadCsrfToken,
                    ...createWorkspaceInitializationOverrides({ getCharacters, measureStartupStage, markStartup, uiTasks, installUiContexts, hydrateFeatures, initLateNativeFeatures }),
                });
            },
            complete: () => completeWorkspaceStartup({
                ...createWorkspaceCompletionPorts({ profile, measureStartupStage, markStartup, revealWorkspace, emitAppReady, startCharacterRealtime, deferredStartup }),
            }),
        });
    })();
}
