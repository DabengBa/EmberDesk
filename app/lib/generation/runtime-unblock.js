function unblock(type) {
    const ports = this;
    if (type === 'quiet' && ports.getStreamingProcessor() && !ports.getStreamingProcessor().isFinished) {
        return;
    }
    ports.setSending(false);
    ports.activateSendButtons();
    ports.setGenerationProgress(0);
    ports.flushEphemeralStoppingStrings();
    ports.flushWIInjections();
}

export function createGenerationUnblocker(ports) {
    return unblock.bind(ports);
}
