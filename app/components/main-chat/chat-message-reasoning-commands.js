/** Message reasoning commands operate on the authoritative chat and transient UI state. */
import { createReasoningCommandContext } from './chat-message-reasoning-commands-core.js';
import { createReasoningViewCommands } from './chat-message-reasoning-commands-editing.js';
import { createReasoningDraftCommands } from './chat-message-reasoning-commands-draft.js';

export function createChatMessageReasoningCommands(deps) {
    const context = createReasoningCommandContext(deps);
    const view = createReasoningViewCommands(deps, context);
    const draft = createReasoningDraftCommands(deps, context);
    return {
        setMessageReasoningOpen: view.setMessageReasoningOpen,
        copyMessageReasoning: view.copyMessageReasoning,
        startMessageReasoningEdit: draft.startMessageReasoningEdit,
        updateMessageReasoningEdit: draft.updateMessageReasoningEdit,
        commitMessageReasoningEdit: draft.commitMessageReasoningEdit,
        cancelMessageReasoningEdit: draft.cancelMessageReasoningEdit,
        deleteMessageReasoning: view.deleteMessageReasoning,
        collapseAllMessageReasoning: view.collapseAllMessageReasoning,
        setMessageReasoning: draft.setMessageReasoning,
    };
}
