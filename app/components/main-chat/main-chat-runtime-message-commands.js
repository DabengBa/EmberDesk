import { createChatMessageCommands } from './chat-message-commands.js';
import { createChatMessageRowCommands } from '../../lib/chat/messages/chat-message-row-commands.js';
import { uuidv4 } from '../../lib/utils/index.ts';
import { POPUP_TYPE, Popup, callGenericPopup } from '../../lib/dialogs/popup.js';
import { t } from '../../lib/i18n/runtime.ts';
import { chat, chat_metadata, getChatMetadataSession, editedMessageId as this_edit_mes_id, setEditedMessageId } from '/react/login/workspace/chat-state.js';
import { characters, this_chid, getCurrentChatId } from '/react/login/workspace/characters.js';
import { saveChatConditional, saveChatDebounced } from '../../lib/chat/chat-ops-service.js';
import { event_types, eventSource } from '../../lib/events.ts';
import { CHAT_TRUNCATION } from '../../lib/constants.ts';

function createMainChatRuntimeMessageCommandCache(deps) {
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

    let chatMessageCommands;
    function getChatMessageCommands() {
        return chatMessageCommands ??= createChatMessageCommands({
            getChat: () => chat,
            getChatId: () => JSON.stringify([characters[this_chid]?.avatar ?? null, getCurrentChatId()]),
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
            emit: (event, id) => eventSource.emit(event_types[event], id),
            refresh: () => scheduleRefresh(),
            resetWindow: () => visibleStartIndices.delete(getCurrentChatId()),
            prepareBulkWindow: start => {
                const chatId = getCurrentChatId();
                const visibleStart = visibleStartIndices.get(chatId);
                if (Number.isInteger(visibleStart) && visibleStart >= start) {
                    visibleStartIndices.set(chatId, Math.max(start - CHAT_TRUNCATION, 0));
                }
            },
            getBulkRefresh: () => {
                const identity = { character: characters[this_chid]?.avatar, chat: getCurrentChatId(), metadata: chat_metadata };
                const isCurrent = () => characters[this_chid]?.avatar === identity.character && getCurrentChatId() === identity.chat && chat_metadata === identity.metadata;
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
            confirmDelete: () => callGenericPopup(t`Are you sure you want to delete this message?`, POPUP_TYPE.CONFIRM, null, {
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

export function createMainChatRuntimeMessageCommands(deps) {
    const {
        messageEditDeleteCommands,
    } = deps;

    const getChatMessageCommands = createMainChatRuntimeMessageCommandCache(deps);

    const pendingMainChatEdits = new Set();

    async function trackMainChatEdit(result) {
        if (this_chid === undefined) return result;
        const edit = { session: getChatMetadataSession(chat_metadata), result };
        pendingMainChatEdits.add(edit);
        try {
            return await result;
        } finally {
            pendingMainChatEdits.delete(edit);
        }
    }

    function applyMessageEditText(messageId, inputText) {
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

export function buildMainChatBridgeCommands(deps) {
    const identity = { character: deps.characters[deps.this_chid]?.avatar, chat: deps.getCurrentChatId(), session: deps.getChatMetadataSession(deps.chat_metadata) };
    const rowCommands = createChatMessageRowCommands({
        commands: deps.getChatMessageCommands(),
        getChat: () => deps.chat,
        isCurrentChat: () => deps.characters[deps.this_chid]?.avatar === identity.character && deps.getCurrentChatId() === identity.chat && deps.getChatMetadataSession(deps.chat_metadata) === identity.session,
    });
    return deps.createWorkspacePanelCommandPort({
        commands: {
            setScrollLock: locked => { deps.setScrollLock(locked); return false; },
            selectBulkMessage: index => {
                const count = deps.chat.length - index;
                deps.getWorkspaceBulkDeleteController().select(index, deps.t`Delete ${count} messages, from message ${index + 1} through the end of this chat.`, deps.t`Delete ${count} messages`);
                return false;
            },
            openCharacterLibrary: async () => {
                await deps.openWorkspaceShellCharacterLibrary();
                return true;
            },
            loadMoreMessages: messagesToLoad => deps.loadEarlierChatMessages(
                Number.isInteger(Number(messagesToLoad)) ? Number(messagesToLoad) : null,
            ),
            selectGreeting: async (index, characterId, chatId) => {
                const greetingDeps = deps.greetingDeps();
                if (greetingDeps.greetingSelectionPending || greetingDeps.generationCaller.generationEntryPending || greetingDeps.generationCaller.regenerateRequestInFlight) return false;
                deps.writeGreetingSelectionPending(true);
                try {
                    return await deps.selectChatGreeting({ index, characterId, chatId });
                } finally {
                    deps.writeGreetingSelectionPending(false);
                }
            },
            loadMoreUntilMessage: async anchorMessageId => {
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
            commitMessageEdit: uid => deps.trackMainChatEdit(rowCommands.commitMessageEdit(uid)),
            commitMessageReasoningEdit: uid => deps.trackMainChatEdit(rowCommands.commitMessageReasoningEdit(uid)),
            triggerVisibleGeneration: command => triggerVisibleGeneration(command, deps),
            stopVisibleGeneration: () => {
                deps.stopGeneration();
                return true;
            },
            toggleMessageActionsShell: command => {
                const messageId = command?.kind === 'open' ? rowCommands.resolveMessageUid(command.messageId) : undefined;
                if (command?.kind === 'open' && messageId < 0) return false;
                deps.runMainChatVisibleMessageActionsShellAction({
                    kind: String(command?.kind ?? ''),
                    messageId,
                });
                return false;
            },
        },
        shouldRemount(actionResult, commandName) {
            return actionResult !== false
                && !['copyMessage', 'duplicateMessage', 'deleteMessage', 'updateMessageEdit'].includes(commandName);
        },
        remount: () => {
            void deps.mount();
        },
    });
}

function triggerVisibleGeneration(command, deps) {
    const kind = String(command?.kind ?? '');
    if (kind === 'submitComposer') {
        return deps.sendTextareaMessage(command.composerSubmission ?? deps.getComposerSnapshot());
    }
    if (kind === 'retryReply') {
        const failedReply = deps.getFailedWorkspaceReply();
        if (!failedReply) return false;
        if (failedReply.id === deps.workspaceSendFailureToast?.id) {
            deps.toastr.clear(deps.workspaceSendFailureToast.toast, { force: true });
            deps.writeWorkspaceSendFailureToast(null);
        }
        if (failedReply.kind === 'continue') return deps.continueLastReply();
    }
    return deps.executeMainChatVisibleGenerationAction({
        kind: kind === 'retryReply' ? 'regenerate' : kind,
        messageId: Number.isInteger(command?.messageId) && command.messageId >= 0 ? command.messageId : undefined,
    });
}
