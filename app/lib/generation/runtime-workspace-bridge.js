import {
    createWorkspaceGenerationRequest,
    createWorkspaceGeneration,
    getWorkspaceGenerationTargetSnapshot,
    subscribeWorkspaceGenerationEvents,
    findRegenerateTurnStart,
} from '/react/login/workspace/generation-compat.js';
import toastr from '../../compat/workspace-notifications.js';
import { this_chid, name2 } from '/react/login/workspace/characters.js';
import { neutralCharacterName } from '../chat/session-runtime.js';


import { MAIN_CHAT_SCROLL_RESTORE_THRESHOLD_PX } from '/react/login/workspace/chat.js';

import { main_api } from '../../compat/workspace-settings.ts';
import { oai_settings, chat_completion_sources } from '/scripts/openai.js';
import { createToolAction } from '/scripts/tool-bindings-core.js';
import { hasPendingFileAttachment } from '/scripts/chats.js';


import { t } from '../i18n/runtime.ts';

import { getComposerValue, getComposerSnapshot } from '/scripts/main-chat-composer-service.js';
import { chat } from '/react/login/workspace/chat-state.js';
import { getChat, getCurrentChatGenerationTarget } from '../chat/chat-ops-service.js';
import { withWorkspaceTabHeader } from '/scripts/workspace-realtime.js';
import { fetchWithCsrfRecovery, getRequestHeaders } from '../request-context.ts';
import { getMainChatDistanceFromEnd, reactMainChatProjectionCleared } from '../../components/main-chat/main-chat-runtime.js';
import { syncWorkspaceConnectivityBanner, workspaceConnectivity } from '../workspace-connectivity-runtime.js';

import { createRuntimeWorkspaceGeneration } from './runtime-workspace.js';
import { createWorkspacePreparationBridge } from './runtime-workspace-preparation-bridge.js';
import { createWorkspaceEventInstaller } from './runtime-workspace-events.js';

export function createRuntimeWorkspaceBridge(ports) {
    const {
        workspaceState, canRegenerateLastReply, hasContinuableReply, setOptionsMenuRegenerateAvailability,
        syncOptionsMenuContinueAvailability,
    } = ports;
    const readState = () => ({
        chat,
        scroll: workspaceState.scroll,
        sendViewport: workspaceState.sendViewport,
    });
    function updateScrollableState(patch = {}) {
        if (Object.hasOwn(patch, 'scroll')) workspaceState.scroll = patch.scroll;
        if (Object.hasOwn(patch, 'sendViewport')) workspaceState.sendViewport = patch.sendViewport;
        return readState();
    }
    function updateSendViewport(value) {
        return updateScrollableState({ sendViewport: value }).sendViewport;
    }
    function usesWorkspaceGeneration() {
        return main_api === 'openai' && oai_settings.chat_completion_source === chat_completion_sources.OPENAI;
    }
    function getWorkspaceGenerationTarget({ preview = false } = {}) {
        return getWorkspaceGenerationTargetSnapshot({
            characterSelected: this_chid !== undefined, characterName: name2, neutralName: neutralCharacterName, preview,
            hasDraft: () => Boolean(getComposerValue().trim() || hasPendingFileAttachment()), history: chat, current: getCurrentChatGenerationTarget,
        });
    }
    const workspaceGenerationRequest = createWorkspaceGenerationRequest(() => withWorkspaceTabHeader(getRequestHeaders()), fetchWithCsrfRecovery);
    const runtimeWorkspace = createRuntimeWorkspaceGeneration({
        MAIN_CHAT_SCROLL_RESTORE_THRESHOLD_PX, canRegenerateLastReply, updateScrollableState, updateSendViewport,
        isProjectionCleared: () => reactMainChatProjectionCleared, createToolAction, createWorkspaceGeneration,
        findRegenerateTurnStart, getChat, getComposerSnapshot, getCurrentChatGenerationTarget,
        getMainChatDistanceFromEnd: (...args) => getMainChatDistanceFromEnd(...args),
        getWorkspaceGenerationTarget, hasContinuableReply, scheduleMainChatMessageListPanelRefresh: ports.scheduleMainChatMessageListPanelRefresh,
        setOptionsMenuRegenerateAvailability, subscribeWorkspaceGenerationEvents, syncOptionsMenuContinueAvailability,
        syncWorkspaceConnectivityBanner, t, toastr, usesWorkspaceGeneration, workspaceConnectivity, workspaceGenerationRequest,
    });
    const { workspaceGeneration } = runtimeWorkspace;
    const queueWorkspaceGenerationScroll = runtimeWorkspace.queueWorkspaceGenerationScroll;
    const installGenerationEvents = createWorkspaceEventInstaller({
        usesWorkspaceGeneration, updateScrollableState, updateSendViewport,
        getSendViewport: () => runtimeWorkspace.getState().sendViewport,
        workspaceGeneration,
    });
    const workspacePreparation = createWorkspacePreparationBridge({
        workspaceState, workspaceGeneration, workspaceGenerationRequest, getComposerSnapshot, getComposerValue,
        getWorkspaceGenerationTarget, queueWorkspaceGenerationScroll,
    });
    return {
        workspaceGeneration,
        workspaceGenerationRequest,
        usesWorkspaceGeneration,
        getWorkspaceGenerationTarget,
        getWorkspaceSendReplyViewport: runtimeWorkspace.getWorkspaceSendReplyViewport,
        getFailedWorkspaceReply: runtimeWorkspace.getFailedWorkspaceReply,
        installGenerationEvents,
        setScroll: value => runtimeWorkspace.setScroll(value),
        setFailureToast: value => { runtimeWorkspace.getState().failureToast = value; },
        start: workspacePreparation.start,
        preview: workspacePreparation.preview,
    };
}
