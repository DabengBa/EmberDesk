function describeGetter(ports: any, name: any) {
    return { get: () => ports[name], set: undefined, enumerable: true, configurable: true };
}

export function createGenerationShellAccessors(ports: any) {
    const propertyNames = [
        'addChatsSeparator', 'baseChatReplace', 'cleanUpMessage', 'clearGenerationAttemptMessage',
        'clearGenerationAutoRecoveryStatus', 'activateSendButtons', 'deactivateSendButtons',
        'deleteLastMessage', 'doChatInject', 'extractImagesFromData', 'extractJsonFromData',
        'extractMessageFromData', 'extractTitleFromData', 'flushWIInjections',
        'getAllExtensionPrompts', 'getBiasStrings', 'getCharacterCardFields', 'getExtensionPrompt',
        'getExtensionPromptRoleByName', 'getGenerationLifecycleStatusLabels', 'getMaxPromptTokens',
        'getNextMessageId', 'isAssistantRecoveryMessageId', 'isStreamingEnabled', 'parseMesExamples',
        'pingServer', 'rememberMainChatStreamingTransportProcessorTerminal', 'removeDepthPrompts',
        'removeLastMessage', 'removeMacros', 'removeRegenerateTurnTail', 'restoreRegenerateTurnTail',
        'replaceAssistantRecoveryMessage', 'saveChatConditional', 'saveReply',
        'scheduleMainChatMessageListPanelRefresh', 'sendGenerationRequest', 'sendMessageAsUser',
        'sendStreamingRequest', 'setExtensionPrompt', 'setGenerationProgress', 'setInContextMessages',
        'showGenerationAutoRecoveryStatus', 'showGenerationFailureRecovery', 'showStopButton',
        'substituteParams', 'unblockGeneration', 'unshallowCharacter', 'addCopyToCodeBlocks',
        'appendMediaToMessage', 'formatGenerationTimer', 'getStoppingStrings', 'messageFormatting',
        'mountReactMainChatMessageListPanel', 'processImageAttachment', 'scrollChatToBottom',
        'appendFileContent', 'extractReasoningFromData', 'extractReasoningSignatureFromData',
        'getFriendlyTokenizerName', 'getPresetManager', 'getRegexedString', 'getTokenCountAsync',
        'hasPendingFileAttachment', 'sendSystemMessage', 'collapseNewlines', 'prepareOpenAIMessages',
        'renderStoryString', 'setOpenAIMessages', 'shiftDownByOne', 'shiftUpByOne', 'countOccurrences',
        'isOdd', 'delay', 'Generate', 'addOneMessage', 'cancelDebouncedChatSave', 'closeMessageEditor',
        'isGenerating', 'redisplayChat', 'reloadCurrentChat', 'saveChatDebounced', 'clamp',
        'createTimeout', 'shakeElement', 'updateReasoningUI', 'setMainChatMessageUiFlag', 't',
    ];
    const descriptors: Record<string, any> = {};
    for (const name of propertyNames) descriptors[name] = describeGetter(ports, name);
    return descriptors;
}
