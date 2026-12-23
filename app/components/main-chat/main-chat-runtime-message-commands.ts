import { createChatMessageCommands } from './chat-message-commands.ts';
import type { MainChatCommands } from '../../lib/workspace/commands.ts';
import { createChatMessageRowCommands } from '../../lib/chat/messages/chat-message-row-commands.ts';
import { uuidv4 } from '../../lib/utils/index.ts';
import { POPUP_TYPE, Popup, callGenericPopup } from '../../lib/dialogs/popup.ts';
import { t } from '../../lib/i18n/runtime.ts';
import { chat, chat_metadata, getChatMetadataSession, editedMessageId as this_edit_mes_id, setEditedMessageId } from '../../stores/chat-store.ts';
import { characters, this_chid, getCurrentChatId } from '../../lib/characters/workspace-characters.ts';
import { saveChatConditional, saveChatDebounced } from '../../lib/chat/chat-ops-service.js';
import { event_types, eventSource } from '../../lib/events.ts';
import { CHAT_TRUNCATION } from '../../lib/constants.ts';

export interface MainChatRuntimeMessageCommandsDeps {
    getRegexedString: (text: string, placement: number, options?: Record<string, unknown>) => string;
    regexPlacement: { REASONING: number };
    substituteParams: (text: string) => string;
    trimSpaces: (text: string) => string;
    isGenerating: () => boolean;
    isBlocked: () => boolean;
    getUiStates: () => Map<string, Record<string, unknown>>;
    getUiState: (id: number | string) => Record<string, unknown> | undefined;
    setUiState: (id: number | string, patch: Record<string, unknown>) => void;
    scheduleRefresh: () => void;
    visibleStartIndices: Map<string | undefined, number>;
    mountMessageList: (...args: unknown[]) => void | Promise<unknown>;
    scrollChatToBottom: (...args: unknown[]) => unknown;
    copyText: (text: string) => unknown;
    toastr: { info: (message: string, title?: string, options?: Record<string, unknown>) => unknown };
    messageEditDeleteCommands: {
        applyMessageEditText: (messageId: number, inputText: string | null | undefined) => unknown;
        openMessageDelete: () => unknown;
    };
    applyMessageEditText: (id: number, text: string | null | undefined) => unknown;
}

function getActiveCharacterAvatar(list: typeof characters, chid: number | string | undefined): string | null {
    if (chid === undefined) return null;
    return list[Number(chid)]?.avatar ?? null;
}

function createMainChatRuntimeMessageCommandCache(deps: MainChatRuntimeMessageCommandsDeps) {
    const {
        getRegexedString,
        regexPlacement,
        substituteParams,
        trimSpaces,
        isGenerating,
        isBlocked,
        getUiStates,
        getUiState,
        setUiState,
        scheduleRefresh,
        visibleStartIndices,
        mountMessageList,
        scrollChatToBottom,
        copyText,
        toastr,
        applyMessageEditText,
    } = deps;

    let chatMessageCommands: ReturnType<typeof createChatMessageCommands> | undefined;
    function getChatMessageCommands() {
        return chatMessageCommands ??= createChatMessageCommands({
            getChat: () => chat,
            getChatId: () => JSON.stringify([getActiveCharacterAvatar(characters, this_chid), getCurrentChatId()]),
            getUiStates,
            getUiState,
            setUiState,
            getEditingId: () => this_edit_mes_id,
            setEditingId: setEditedMessageId,
            isBlocked,
            isGenerating,
            prepareEdit: text => trimSpaces(text),
            applyEdit: (id, text) => applyMessageEditText(id, text),
            processReasoning: text => getRegexedString(substituteParams(text), regexPlacement.REASONING, { isEdit: true }),
            save: () => saveChatConditional(),
            saveDebounced: () => saveChatDebounced(),
            emit: (event, id) => eventSource.emit(event_types[event as keyof typeof event_types], id),
            refresh: () => scheduleRefresh(),
            resetWindow: () => visibleStartIndices.delete(getCurrentChatId()),
            prepareBulkWindow: start => {
                const chatId = getCurrentChatId();
                const visibleStart = visibleStartIndices.get(chatId);
                if (typeof visibleStart === 'number' && Number.isInteger(visibleStart) && visibleStart >= start) {
                    visibleStartIndices.set(chatId, Math.max(start - CHAT_TRUNCATION, 0));
                }
            },
            getBulkRefresh: () => {
                const identity = { character: getActiveCharacterAvatar(characters, this_chid), chat: getCurrentChatId(), metadata: chat_metadata };
                const isCurrent = () => getActiveCharacterAvatar(characters, this_chid) === identity.character && getCurrentChatId() === identity.chat && chat_metadata === identity.metadata;
                return async () => {
                    if (!isCurrent()) return;
                    await mountMessageList();
                    requestAnimationFrame(() => { if (isCurrent()) scrollChatToBottom(); });
                };
            },
            taint: () => { chat_metadata.tainted = true; },
            copyText: text => copyText(text),
            notifyCopied: () => toastr.info('Copied!', '', { timeOut: 2000 }),
            createId: () => uuidv4(),
            confirmDelete: () => callGenericPopup(t`Are you sure you want to delete this message?`, POPUP_TYPE.CONFIRM, undefined, {
                okButton: t`Delete Message`, cancelButton: 'Cancel',
            }),
            confirmReasoningDelete: () => Popup.show.confirm(
                'Remove Reasoning',
                'Are you sure you want to clear the reasoning?<br />Visible message contents will stay intact.',
            ),
        });
    }

    return getChatMessageCommands;
}

export interface PendingMainChatEdit {
    session: unknown;
    result: unknown;
}

export function createMainChatRuntimeMessageCommands(deps: MainChatRuntimeMessageCommandsDeps) {
    const {
        messageEditDeleteCommands,
    } = deps;

    const getChatMessageCommands = createMainChatRuntimeMessageCommandCache(deps);

    const pendingMainChatEdits = new Set<PendingMainChatEdit>();

    async function trackMainChatEdit<T>(result: Promise<T> | T): Promise<T> {
        if (this_chid === undefined) return result;
        const edit: PendingMainChatEdit = { session: getChatMetadataSession(chat_metadata), result };
        pendingMainChatEdits.add(edit);
        try {
            return await result;
        } finally {
            pendingMainChatEdits.delete(edit);
        }
    }

    function applyMessageEditText(messageId: number, inputText: string | null | undefined) {
        return messageEditDeleteCommands.applyMessageEditText(messageId, inputText);
    }

    function openMessageDelete() {
        return messageEditDeleteCommands.openMessageDelete();
    }

    return {
        pendingMainChatEdits,
        trackMainChatEdit,
        getChatMessageCommands,
        applyMessageEditText,
        openMessageDelete,
    };
}

export interface MainChatBridgeCommandsDeps {
    getChatMessageCommands: () => ReturnType<typeof createChatMessageCommands>;
    trackMainChatEdit: <T>(result: Promise<T> | T) => Promise<T>;
    executeMainChatVisibleGenerationAction: (action: { kind?: string; messageId?: number }) => Promise<unknown>;
    runMainChatVisibleMessageActionsShellAction: (action: { kind?: string; messageId?: number }) => void;
    setScrollLock: (locked: boolean) => unknown;
    greetingDeps: () => {
        greetingSelectionPending: boolean;
        generationCaller: { generationEntryPending?: boolean; regenerateRequestInFlight?: boolean };
    };
    writeGreetingSelectionPending: (pending: boolean) => void;
    selectChatGreeting: (params: { index: number; characterId: unknown; chatId: unknown }) => Promise<unknown>;
    loadEarlierChatMessages: (count?: number | null) => Promise<unknown>;
    isProjectionCleared: () => boolean;
    getVisibleWindow: (projected: unknown[]) => { visibleMessageIds: string[]; showMoreVisible: boolean };
    readonly chat: typeof chat;
    getCurrentChatId: () => string | undefined;
    getChatMetadataSession: (metadata: typeof chat_metadata) => unknown;
    readonly chat_metadata: typeof chat_metadata;
    characters: typeof characters;
    readonly this_chid: number | string | undefined;
    getWorkspaceBulkDeleteController: () => { select: (index: number, description: string, label: string) => void };
    openWorkspaceShellCharacterLibrary: () => Promise<unknown>;
    getFailedWorkspaceReply: () => { id?: unknown; kind?: string } | null | undefined;
    readonly workspaceSendFailureToast: { id?: unknown; toast?: unknown } | null | undefined;
    toastr: { clear: (toast: unknown, options?: Record<string, unknown>) => void };
    writeWorkspaceSendFailureToast: (value: null) => void;
    continueLastReply: () => Promise<unknown>;
    sendTextareaMessage: (submission?: unknown) => Promise<unknown>;
    getComposerSnapshot: () => unknown;
    stopGeneration: () => unknown;
    createWorkspacePanelCommandPort: (config: {
        commands: Record<string, unknown>;
        shouldRemount?: (actionResult?: unknown, commandName?: string) => boolean;
        remount: () => void;
    }) => unknown;
    mount: () => Promise<unknown>;
    t: (strings: TemplateStringsArray, ...values: unknown[]) => string;
}

export function buildMainChatBridgeCommands(deps: MainChatBridgeCommandsDeps): MainChatCommands {
    const identity = {
        character: getActiveCharacterAvatar(deps.characters, deps.this_chid),
        chat: deps.getCurrentChatId(),
        session: deps.getChatMetadataSession(deps.chat_metadata),
    };
    const rowCommands = createChatMessageRowCommands({
        commands: deps.getChatMessageCommands(),
        getChat: () => deps.chat,
        isCurrentChat: () => getActiveCharacterAvatar(deps.characters, deps.this_chid) === identity.character
            && deps.getCurrentChatId() === identity.chat
            && deps.getChatMetadataSession(deps.chat_metadata) === identity.session,
    });
    return deps.createWorkspacePanelCommandPort({
        commands: {
            setScrollLock: (locked: boolean) => { deps.setScrollLock(locked); return false; },
            selectBulkMessage: (index: number) => {
                const count = deps.chat.length - index;
                deps.getWorkspaceBulkDeleteController().select(index, deps.t`Delete ${count} messages, from message ${index + 1} through the end of this chat.`, deps.t`Delete ${count} messages`);
                return false;
            },
            openCharacterLibrary: async () => {
                await deps.openWorkspaceShellCharacterLibrary();
                return true;
            },
            loadMoreMessages: (messagesToLoad: unknown) => deps.loadEarlierChatMessages(
                Number.isInteger(Number(messagesToLoad)) ? Number(messagesToLoad) : null,
            ),
            selectGreeting: async (index: number, characterId: unknown, chatId: unknown) => {
                const greetingDeps = deps.greetingDeps();
                if (greetingDeps.greetingSelectionPending || greetingDeps.generationCaller.generationEntryPending || greetingDeps.generationCaller.regenerateRequestInFlight) return false;
                deps.writeGreetingSelectionPending(true);
                try {
                    return await deps.selectChatGreeting({ index, characterId, chatId });
                } finally {
                    deps.writeGreetingSelectionPending(false);
                }
            },
            loadMoreUntilMessage: async (anchorMessageId: string | number | null | undefined) => {
                if (!anchorMessageId) {
                    return true;
                }
                let visibleWindow = deps.getVisibleWindow(deps.isProjectionCleared() ? [] : deps.chat);
                while (
                    !visibleWindow.visibleMessageIds.includes(String(anchorMessageId))
                    && visibleWindow.showMoreVisible
                ) {
                    await deps.loadEarlierChatMessages();
                    visibleWindow = deps.getVisibleWindow(deps.isProjectionCleared() ? [] : deps.chat);
                }
                return true;
            },
            ...deps.getChatMessageCommands(),
            ...rowCommands,
            commitMessageEdit: (uid: string) => deps.trackMainChatEdit(rowCommands.commitMessageEdit(uid)),
            commitMessageReasoningEdit: (uid: string) => deps.trackMainChatEdit(rowCommands.commitMessageReasoningEdit(uid)),
            triggerVisibleGeneration: (command: { kind?: string; messageId?: number; composerSubmission?: unknown } | null | undefined) => triggerVisibleGeneration(command, deps),
            stopVisibleGeneration: () => {
                deps.stopGeneration();
                return true;
            },
            toggleMessageActionsShell: (command: { kind?: string; messageId?: string } | null | undefined) => {
                const messageId = command?.kind === 'open' ? rowCommands.resolveMessageUid(command.messageId) : undefined;
                if (command?.kind === 'open' && (messageId === undefined || messageId < 0)) return false;
                deps.runMainChatVisibleMessageActionsShellAction({
                    kind: String(command?.kind ?? ''),
                    messageId,
                });
                return false;
            },
        },
        shouldRemount(actionResult?: unknown, commandName = '') {
            return actionResult !== false
                && !['copyMessage', 'duplicateMessage', 'deleteMessage', 'updateMessageEdit'].includes(commandName);
        },
        remount: () => {
            void deps.mount();
        },
    }) as MainChatCommands;
}

function triggerVisibleGeneration(
    command: { kind?: string; messageId?: number; composerSubmission?: unknown } | null | undefined,
    deps: MainChatBridgeCommandsDeps,
) {
    const kind = String(command?.kind ?? '');
    if (kind === 'submitComposer') {
        return deps.sendTextareaMessage(command?.composerSubmission ?? deps.getComposerSnapshot());
    }
    if (kind === 'retryReply') {
        const failedReply = deps.getFailedWorkspaceReply();
        if (!failedReply) return false;
        const failureToast = deps.workspaceSendFailureToast;
        if (failureToast && failedReply.id === failureToast.id) {
            deps.toastr.clear(failureToast.toast, { force: true });
            deps.writeWorkspaceSendFailureToast(null);
        }
        if (failedReply.kind === 'continue') return deps.continueLastReply();
    }
    return deps.executeMainChatVisibleGenerationAction({
        kind: kind === 'retryReply' ? 'regenerate' : kind,
        messageId: typeof command?.messageId === 'number' && Number.isInteger(command.messageId) && command.messageId >= 0 ? command.messageId : undefined,
    });
}
