import { createChatMessageRowCommands } from '/scripts/chat-message-row-commands.js';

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
