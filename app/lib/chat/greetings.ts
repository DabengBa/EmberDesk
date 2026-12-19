export interface GreetingOption {
    index: number;
    text: string;
}

export interface GreetingSwitchContext {
    characterId: string | number | null | undefined;
    chat: Array<Record<string, any>> | null | undefined;
    metadata: Record<string, any> | null | undefined;
    isGenerating?: boolean;
    isChatSaving?: boolean;
    isEditing?: boolean;
}

export function buildGreetingOptions(character: { first_mes?: unknown; data?: { alternate_greetings?: unknown } } | null | undefined): GreetingOption[] {
    const authored = [
        character?.first_mes,
        ...(Array.isArray(character?.data?.alternate_greetings) ? character.data.alternate_greetings : []),
    ];
    return authored.flatMap((text, index) => (
        typeof text === 'string' && text.trim()
            ? [{ index, text }]
            : []
    ));
}

export function summarizeGreeting(text: unknown): string {
    return typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';
}

export function getAdjacentGreetingIndex(
    options: readonly GreetingOption[] | null | undefined,
    selectedIndex: number | null | undefined,
    direction: number,
): number | null {
    if (!Array.isArray(options) || options.length === 0) return null;
    const current = options.findIndex(option => option?.index === selectedIndex);
    const step = direction < 0 ? -1 : 1;
    const base = current === -1 ? (step < 0 ? 0 : -1) : current;
    return options[(base + step + options.length) % options.length]?.index ?? null;
}

export function canSwitchGreeting({
    characterId,
    chat,
    metadata,
    isGenerating,
    isChatSaving,
    isEditing,
}: GreetingSwitchContext): boolean {
    if (
        characterId === undefined
        || characterId === null
        || metadata?.tainted
        || isGenerating
        || isChatSaving
        || isEditing
        || !Array.isArray(chat)
        || chat.length === 0
        || chat.length > 1
    ) {
        return false;
    }
    const [message] = chat;
    return message?.is_user !== true
        && message?.is_system !== true
        && message?.extra?.streaming !== true
        && message?.extra?.editing !== true;
}

export function replaceGreeting({
    characterId,
    chat,
    metadata,
    isGenerating,
    isChatSaving,
    isEditing,
    message,
}: GreetingSwitchContext & { message: Record<string, any> }): { chat: Array<Record<string, any>>; metadata: Record<string, any> } | null {
    if (!canSwitchGreeting({ characterId, chat, metadata, isGenerating, isChatSaving, isEditing })) return null;
    const replacement: Record<string, any> = { ...message, extra: {} };
    for (const key of ['swipe_id', 'swipes', 'swipe_info', 'gen_started', 'gen_finished', 'gen_started_at', 'gen_finished_at']) {
        delete replacement[key];
    }
    return { chat: [replacement], metadata: structuredClone(metadata ?? {}) };
}
