import { createChatMessageReasoningCommands } from './chat-message-reasoning-commands.js';
import { createMessageCommandContext } from './chat-message-commands-core.js';
import { createMessageEditingCommands } from './chat-message-commands-editing.js';
import { createMessageDeletionCommands } from './chat-message-commands-deletion.js';

/** One mutation entry for message actions; chat remains the compatibility authority. */
export function createChatMessageCommands(deps) {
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
