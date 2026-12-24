/** Dispatches caller controls without owning chat, composer, or generation state. */
export function createGenerationDispatch(ports: any) {
    async function submitComposerMessage(composerSubmission: any) {
        if (ports.greetingPending()) return;
        if (ports.isSending() || ports.workspace.busy()) return;
        if (ports.caller.regenerateRequestInFlight || ports.caller.generationEntryPending) return;

        const attachmentPending = ports.hasAttachment();
        const textareaText = composerSubmission.value === '' && !attachmentPending && ports.usesWorkspace()
            ? ports.sendIfEmpty().trim() : composerSubmission.value;
        const currentComposer = ports.composerSnapshot();
        if (composerSubmission.contextKey !== currentComposer.contextKey || composerSubmission.contextRevision !== currentComposer.contextRevision) return;
        if (!ports.connected()) {
            ports.blocked();
            return;
        }
        if ((textareaText || attachmentPending) && !ports.characterSelected() && !ports.neutralCharacter()) {
            await ports.newAssistantChat();
            if (ports.characterSelected() || !ports.neutralCharacter()) return;
            const current = ports.composerSnapshot();
            composerSubmission = { ...composerSubmission, contextKey: current.contextKey, contextRevision: current.contextRevision };
        }
        if (ports.usesWorkspace() && (textareaText.trim() || ports.hasAttachment())) {
            const accepted = await ports.startWorkspace('send', textareaText);
            if (accepted) ports.clearComposer(composerSubmission);
            return accepted;
        }
        return await Generate('normal', { composerSubmission });
    }
    async function Generate(type: any, options: Record<string, any> = {}, dryRun = false) {
        if (type === 'continue' && !dryRun && ports.usesWorkspace() && ports.target()) return ports.startWorkspace('continue');
        return ports.caller.Generate(type, options, dryRun);
    }
    function canRegenerateLastReply() {
        return !ports.workspace.busy() && ports.caller.canRegenerateLastReply();
    }
    async function regenerateLastReply() {
        if (ports.usesWorkspace() && (ports.characterSelected() || ports.neutralCharacter())) {
            const session = ports.session();
            const edits = [...ports.pendingEdits()].filter(edit => edit.session === session);
            if (edits.length) {
                const results = await Promise.allSettled(edits.map(edit => edit.result));
                if (ports.session() !== session || results.some(result => result.status !== 'fulfilled' || result.value === false)) return false;
            }
            return canRegenerateLastReply() && ports.startWorkspace('regenerate');
        }
        return ports.caller.regenerateLastReply();
    }
    function hasContinuableReply() {
        const chat = ports.chat();
        const tail = chat.at(-1);
        return chat.length >= 2 && tail?.is_user === false && !tail.is_system;
    }
    function canContinueLastReply() {
        if (ports.isSending() || ports.greetingPending() || ports.caller.generationEntryPending || ports.caller.regenerateRequestInFlight
            || ports.workspace.busy() || !ports.usesWorkspace() || !hasContinuableReply()) return false;
        const target = ports.target();
        return Boolean(target?.temporary || target?.version);
    }
    function continueLastReply() { return canContinueLastReply() && ports.startWorkspace('continue'); }
    function stopGeneration() {
        if (ports.workspace.canStop()) return ports.workspace.cancel().catch(ports.cancelError);
        return ports.caller.stopGeneration();
    }
    return { submitComposerMessage, Generate, canRegenerateLastReply, regenerateLastReply, hasContinuableReply, canContinueLastReply, continueLastReply, stopGeneration };
}
