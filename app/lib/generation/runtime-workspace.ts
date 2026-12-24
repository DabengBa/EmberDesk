import {
    createWorkspaceGenerationRequest,
    createWorkspaceGeneration,
    getWorkspaceGenerationTargetSnapshot,
    subscribeWorkspaceGenerationEvents,
    findRegenerateTurnStart,
} from './facade.ts';
import toastr from '../notifications.ts';
import { this_chid, name2 } from '../characters/workspace-characters.ts';
import { neutralCharacterName } from '../chat/session-runtime.ts';
import { MAIN_CHAT_SCROLL_RESTORE_THRESHOLD_PX } from '../chat/index.ts';
import { main_api } from '../settings/workspace-settings.ts';
import { oai_settings, chat_completion_sources } from './openai/openai.ts';
import { createToolAction } from '../tool-bindings-core.ts';
import { hasPendingFileAttachment } from '../chat/pending-attachment.ts';
import { t } from '../i18n/runtime.ts';
import { getComposerValue, getComposerSnapshot } from '../../stores/composer-store.ts';
import { chat } from '../../stores/chat-store.ts';
import { getChat, getCurrentChatGenerationTarget } from '../chat/chat-ops-service.ts';
import { withWorkspaceTabHeader } from '../realtime/workspace-realtime.ts';
import { fetchWithCsrfRecovery, getRequestHeaders } from '../request-context.ts';
import { getMainChatDistanceFromEnd, reactMainChatProjectionCleared } from '../../components/main-chat/main-chat-runtime.ts';
import { syncWorkspaceConnectivityBanner, workspaceConnectivity } from '../workspace-connectivity-runtime.ts';
import { createWorkspacePreparationBridge } from './runtime-preparation.ts';
import { createWorkspaceEventInstaller } from './runtime-workspace-events.ts';

// Workspace generation run lifecycle helpers.
function finishWorkspaceRun(ports: any, state: any, getFailedWorkspaceReply: any, run: any, { discovered = false, reconciledChatVersion }: Record<string, any> = {}) {
    const { findRegenerateTurnStart, getChat, getCurrentChatGenerationTarget, t, toastr, updateScrollableState } = ports;
    if (!discovered && state.sendViewport?.requestId === run.requestId) {
        if (run.status === 'completed') state.sendViewport.completed = run;
        else state.sendViewport = null;
    }
    const showFailure = () => {
        if (run.kind === 'regenerate') {
            globalThis.console.warn('Regeneration failed:', run.error ?? run.status);
            toastr.error(t`Regeneration failed. Please try again.`);
        } else {
            const toast = toastr.error(run.error ?? run.status);
            if (toast && run.kind === 'send' && run.status === 'failed') state.failureToast = { id: run.id, toast };
        }
    };
    if (run.temporary) {
        const chat = updateScrollableState({}).chat;
        if (run.user) chat.push(run.user);
        if (run.assistant) {
            const start = run.kind === 'regenerate' ? findRegenerateTurnStart(chat)
                : run.kind === 'continue' ? chat.length - 1 : chat.length;
            const original = run.kind === 'continue' ? chat[start] : null;
            const invocations = run.assistant.extra?.tool_invocations;
            const replacement = original ? { ...original, mes: run.assistant.mes,
                ...(Array.isArray(invocations) ? { extra: { ...original.extra, tool_invocations: invocations } } : {}),
            } : run.assistant;
            chat.splice(start, chat.length - start, replacement);
        }
        if (run.status === 'interrupted' || (run.status === 'failed' && (run.kind === 'send' || !getFailedWorkspaceReply()))) showFailure();
        return;
    }
    const current = getCurrentChatGenerationTarget();
    // A historical run version does not describe the current chat returned by /find.
    const version = discovered ? run.chatVersion : run.version;
    // Do not retry the same version if the reconciliation read also came back stale.
    if ((!discovered && run.status === 'failed' && (run.kind === 'send' || !getFailedWorkspaceReply())) || (run.status === 'interrupted' && reconciledChatVersion === undefined)) {
        showFailure();
    }
    if (current && typeof version === 'string' && current.version !== version && version !== reconciledChatVersion) {
        return getChat({ strictReload: true, reconciledChatVersion: version }).catch((error: any) => toastr.error(error.message));
    }
}

function createRuntimeWorkspaceGeneration(ports: any) {
    const { MAIN_CHAT_SCROLL_RESTORE_THRESHOLD_PX, canRegenerateLastReply, createToolAction, createWorkspaceGeneration, getComposerSnapshot, getCurrentChatGenerationTarget, getMainChatDistanceFromEnd, getWorkspaceGenerationTarget, hasContinuableReply, isProjectionCleared, scheduleMainChatMessageListPanelRefresh, setOptionsMenuRegenerateAvailability, subscribeWorkspaceGenerationEvents, syncOptionsMenuContinueAvailability, syncWorkspaceConnectivityBanner, toastr, updateScrollableState, updateSendViewport, usesWorkspaceGeneration, workspaceConnectivity, workspaceGenerationRequest } = ports;
    const getChatLive = () => updateScrollableState({}).chat;
    const state: { sendViewport: any; scroll: any; failureToast: any } = { sendViewport: null, scroll: null, failureToast: null };
    Object.defineProperties(state, {
        scroll: {
            get: () => updateScrollableState({}).scroll,
            set: value => { updateScrollableState({ scroll: value }); },
            enumerable: true,
        },
        sendViewport: {
            get: () => updateScrollableState({}).sendViewport,
            set: value => { updateSendViewport(value); },
            enumerable: true,
        },
    });
    function getWorkspaceSendReplyViewport(view: any, assistant: any) {
        const send: any = state.sendViewport;
        if (!send || isProjectionCleared() || send.contextKey !== getComposerSnapshot().contextKey) return null;
        const optimistic = view?.requestId === send.requestId;
        const versionMatched = Boolean(send.completed
            && (send.completed.temporary || send.reconciled || getCurrentChatGenerationTarget()?.version === send.completed.version));
        if (versionMatched) send.reconciled = true;
        const chat = getChatLive();
        const validTurn = send.questionIndex === send.replyStart
            ? chat.length > send.replyStart
            : chat[send.questionIndex]?.is_user === true && chat.length > send.replyStart;
        const finished = !optimistic && versionMatched && validTurn;
        if (!optimistic && !finished) return null;
        return {
            requestId: send.requestId,
            questionId: String(send.questionIndex),
            replyId: finished ? String(chat.length - 1) : assistant
                ? String(send.replyStart + Number(Boolean(view.invocations?.length))) : null,
            finished: Boolean(finished),
        };
    }

    function queueWorkspaceGenerationScroll(explicit = false) {
        const container = globalThis.document.getElementById('chat');
        if (!container || (!explicit && (state.scroll || getMainChatDistanceFromEnd(container) > MAIN_CHAT_SCROLL_RESTORE_THRESHOLD_PX))) return;
        state.scroll = { explicit, top: container.scrollTop, contextKey: getComposerSnapshot().contextKey };
    }

    function getFailedWorkspaceReply() {
        const chat = getChatLive();
        const run = workspaceGeneration.failedReply();
        if (!run || !usesWorkspaceGeneration() || (run.kind === 'continue' ? !hasContinuableReply() : chat.at(-1)?.is_user !== true)) return;
        const target = getWorkspaceGenerationTarget();
        if (target && (run.temporary ? target.temporary : target.version === run.version)) return run;
    }

    const workspaceGeneration = createWorkspaceGeneration({
        request: workspaceGenerationRequest,
        subscribe(id: any, listener: any) {
            const stream = () => subscribeWorkspaceGenerationEvents(id, listener, {
                open: (url: any) => new globalThis.EventSource(url),
                notifyDisconnect: () => workspaceConnectivity.notifyDisconnect(),
                closedState: globalThis.EventSource.CLOSED,
            });
            return subscribeWithConnectionBudget(stream, (signal: any) => workspaceGenerationRequest(`/${encodeURIComponent(id)}?snapshot=1`, undefined, { signal }), listener);
        },
        changed() {
            globalThis.document.body.toggleAttribute('data-workspace-generation-running', workspaceGeneration.canStop());
            syncWorkspaceConnectivityBanner();
            const view = workspaceGeneration.display();
            if (state.sendViewport && (view || !state.sendViewport.completed) && view?.requestId !== state.sendViewport.requestId) {
                state.sendViewport = null;
            }
            if ((view && !state.sendViewport) || getFailedWorkspaceReply()) queueWorkspaceGenerationScroll();
            scheduleMainChatMessageListPanelRefresh();
            if (globalThis.document.getElementById('options_button')?.getAttribute('aria-expanded') === 'true') {
                syncOptionsMenuContinueAvailability();
                setOptionsMenuRegenerateAvailability(canRegenerateLastReply());
            }
        },
        lockStep: (id: any, run: any) => globalThis.navigator.locks?.request(`emberdesk-generation-step:${id}`, run) ?? run(),
        async executeStep({ actionBody, args }: any) {
            const result = await createToolAction(actionBody)(args);
            return typeof result === 'string' ? result : JSON.stringify(result) ?? '';
        },
        stepFailed(error: any) {
            toastr.error(error.message);
        },
        finished: (run: any, options: any) => finishWorkspaceRun(ports, state, getFailedWorkspaceReply, run, options),
    });
    return { workspaceGeneration, getWorkspaceSendReplyViewport, getFailedWorkspaceReply, queueWorkspaceGenerationScroll, getState: () => state, setScroll: (v: any) => { state.scroll = v; }, setSendViewport: (v: any) => { state.sendViewport = v; } };
}


// Reserve a short-request slot for saves and cancellation alongside two shared
// notification streams. Excess runs read the same snapshot as an SSE reconnect.
function subscribeWithConnectionBudget(stream: any, snapshot: any, listener: any) {
    const locks = globalThis.navigator?.locks;
    if (!locks || ['h2', 'h3'].includes((globalThis.performance?.getEntriesByType?.('navigation')[0] as any)?.nextHopProtocol)) {
        return stream();
    }
    const controller = new AbortController();
    const { signal } = controller;
    let detach: any;
    let timer: any;
    async function poll() {
        try {
            const event = await snapshot(AbortSignal.any([signal, AbortSignal.timeout(45_000)]));
            if (signal.aborted) return;
            if (event.run.status !== 'running') return listener({ type: 'terminal', run: event.run });
            listener(event);
            if (!signal.aborted) timer = setTimeout(poll, 400);
        } catch {
            if (!signal.aborted) listener({ type: 'disconnected' });
        }
    }
    async function acquire(slot: any) {
        if (signal.aborted) return;
        if (slot === 3) return poll();
        await locks.request(`emberdesk:generation:${slot}`, { ifAvailable: true }, lock => {
            if (signal.aborted) return;
            if (!lock) return acquire(slot + 1);
            const stop = stream();
            return new Promise<void>(resolve => {
                detach = () => { stop(); resolve(); };
            });
        });
    }
    void acquire(0).catch(() => { if (!signal.aborted) void poll(); });
    return () => {
        controller.abort();
        clearTimeout(timer);
        detach?.();
    };
}

export function createRuntimeWorkspaceBridge(ports: any) {
    const {
        workspaceState, canRegenerateLastReply, hasContinuableReply, setOptionsMenuRegenerateAvailability,
        syncOptionsMenuContinueAvailability,
    } = ports;
    const readState = () => ({
        chat,
        scroll: workspaceState.scroll,
        sendViewport: workspaceState.sendViewport,
    });
    function updateScrollableState(patch: Record<string, any> = {}) {
        if (Object.hasOwn(patch, 'scroll')) workspaceState.scroll = patch.scroll;
        if (Object.hasOwn(patch, 'sendViewport')) workspaceState.sendViewport = patch.sendViewport;
        return readState();
    }
    function updateSendViewport(value: any) {
        return updateScrollableState({ sendViewport: value }).sendViewport;
    }
    function usesWorkspaceGeneration() {
        return main_api === 'openai' && oai_settings.chat_completion_source === chat_completion_sources.OPENAI;
    }
    function getWorkspaceGenerationTarget({ preview = false }: Record<string, any> = {}) {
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
        getMainChatDistanceFromEnd: (...args: any[]) => (getMainChatDistanceFromEnd as (...a: any[]) => any)(...args),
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
        setScroll: (value: any) => runtimeWorkspace.setScroll(value),
        setFailureToast: (value: any) => { runtimeWorkspace.getState().failureToast = value; },
        start: workspacePreparation.start,
        preview: workspacePreparation.preview,
    };
}
