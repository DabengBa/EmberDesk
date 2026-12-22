import { createChatMessageReasoningCommands, type ChatMessageReasoningCommandDeps } from './chat-message-reasoning-commands.ts';
import { createMessageCommandContext } from './chat-message-commands-core.ts';
import { createMessageEditingCommands, type MessageEditingDeps } from './chat-message-commands-editing.ts';
import { createMessageDeletionCommands, type MessageDeletionDeps } from './chat-message-commands-deletion.ts';

type ChatMessageCommandDeps = MessageEditingDeps
    & MessageDeletionDeps
    & Omit<ChatMessageReasoningCommandDeps, 'commitMessageEdit' | 'cancelMessageEdit'>;

/** One mutation entry for message actions; chat remains the compatibility authority. */
export function createChatMessageCommands(deps: ChatMessageCommandDeps) {
    const context = createMessageCommandContext(deps);
    const editing = createMessageEditingCommands(deps, context);
    const deletion = createMessageDeletionCommands(deps, context);
    const { commitMessageEdit, cancelMessageEdit } = editing;
    return {
        startMessageEdit: editing.startMessageEdit,
        updateMessageEdit: editing.updateMessageEdit,
        commitMessageEdit,
        cancelMessageEdit,
        copyMessage: editing.copyMessage,
        duplicateMessage: editing.duplicateMessage,
        deleteMessage: deletion.deleteMessage,
        deleteRange: deletion.deleteRange,
        moveMessage: editing.moveMessage,
        updateMessageFields: editing.updateMessageFields,
        deleteMatching: deletion.deleteMatching,
        deleteFrom: deletion.deleteFrom,
        ...createChatMessageReasoningCommands({ ...deps, commitMessageEdit, cancelMessageEdit }),
    };
}
