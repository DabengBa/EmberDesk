function unblock(ports: any, type: any) {
    if (type === 'quiet' && ports.getStreamingProcessor() && !ports.getStreamingProcessor().isFinished) {
        return;
    }
    ports.setSending(false);
    ports.activateSendButtons();
    ports.setGenerationProgress(0);
    ports.flushEphemeralStoppingStrings();
    ports.flushWIInjections();
}

export function createGenerationUnblocker(ports: any) {
    return (type: any) => unblock(ports, type);
}
