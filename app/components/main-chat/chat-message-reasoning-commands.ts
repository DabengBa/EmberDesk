/** Message reasoning commands operate on the authoritative chat and transient UI state. */
import { createReasoningCommandContext } from './chat-message-reasoning-commands-core.ts';
import { createReasoningViewCommands, type ReasoningViewDeps } from './chat-message-reasoning-commands-editing.ts';
import { createReasoningDraftCommands, type ReasoningDraftDeps } from './chat-message-reasoning-commands-draft.ts';

export type ChatMessageReasoningCommandDeps = ReasoningViewDeps & ReasoningDraftDeps;

export function createChatMessageReasoningCommands(deps: ChatMessageReasoningCommandDeps) {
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
