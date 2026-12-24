function getBiasStrings(this: any, textareaText: any, _type: any) {
    let promptBias = '';
    let messageBias = this.extractMessageBias(textareaText);

    // If user input is not provided, retrieve the bias of the most recent relevant message
    if (!textareaText) {
        for (let i = this.chat.length - 1; i >= 0; i--) {
            const mes = this.chat[i];
            if (mes && (mes.is_user || mes.is_system || mes.extra?.type === this.system_message_types.NARRATOR)) {
                if (mes.extra?.bias?.trim()?.length > 0) {
                    promptBias = mes.extra.bias;
                }
                break;
            }
        }
    }

    promptBias = messageBias || promptBias || '';
    const isUserPromptBias = false;

    // Substitute params for everything
    messageBias = this.substituteParams(messageBias);
    promptBias = this.substituteParams(promptBias);

    return { messageBias, promptBias, isUserPromptBias };
}


export function createBiasStringReader(ports: any) {
    return getBiasStrings.bind(ports);
}
