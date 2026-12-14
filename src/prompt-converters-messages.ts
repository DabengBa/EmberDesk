export type PromptNames = { charName: string; userName: string };
export type CacheControl = { type: string; ttl?: string };
export type ContentPart = {
    type: string;
    text?: string;
    cache_control?: CacheControl;
    video_url?: { url?: string };
    audio_url?: { url?: string };
    input_audio?: { format: string; data: string };
    [key: string]: unknown;
};
type ToolCall = { id: string; function?: { name?: string }; [key: string]: unknown };
export type PromptMessage = {
    role: string;
    content: string | ContentPart[];
    name?: string;
    prefix?: boolean;
    tool_calls?: ToolCall[];
    tool_call_id?: string;
    reasoning_content?: string;
    cache_control?: CacheControl;
    [key: string]: unknown;
};
export type TextPromptMessage = PromptMessage & { content: string };

export type MergeOptions = { strict: boolean; placeholders: boolean; single: boolean; tools: boolean };

export function restoreMessageContentTokens(messages: PromptMessage[], contentTokens: Map<string, ContentPart>): void {
    if (contentTokens.size === 0) return;
    messages.forEach((message) => {
        const content = message.content;
        if (!Array.from(contentTokens.keys()).some(token => (content as string).includes(token))) return;
        const mergedContent: ContentPart[] = [];
        (content as string).split('\n\n').forEach((part) => {
            const token = contentTokens.get(part);
            if (token) {
                mergedContent.push(token);
            } else if (mergedContent.length > 0 && mergedContent[mergedContent.length - 1].type === 'text') {
                mergedContent[mergedContent.length - 1].text! += `\n\n${part}`;
            } else {
                mergedContent.push({ type: 'text', text: part });
            }
        });
        message.content = mergedContent;
    });
}

export function strictMessageRoles(messages: PromptMessage[], placeholders: boolean, placeholder: string): void {
    for (let i = 0; i < messages.length; i++) {
        if (i > 0 && messages[i].role === 'system') messages[i].role = 'user';
    }
    if (!messages.length || !placeholders) return;
    if (messages[0].role === 'system' && (messages.length === 1 || messages[1].role !== 'user')) {
        messages.splice(1, 0, { role: 'user', content: placeholder });
    } else if (messages[0].role !== 'system' && messages[0].role !== 'user') {
        messages.unshift({ role: 'user', content: placeholder });
    }
}

export function pushNamePrefixes(message: PromptMessage, names: PromptNames, options: MergeOptions): void {
    const content = () => message.content as string;
    if (message.role === 'system' && message.name === 'example_assistant') {
        if (names.charName && !content().startsWith(`${names.charName}: `)) {
            message.content = `${names.charName}: ${message.content}`;
        }
    }
    if (message.role === 'system' && message.name === 'example_user') {
        if (names.userName && !content().startsWith(`${names.userName}: `)) {
            message.content = `${names.userName}: ${message.content}`;
        }
    }
    if (message.name && message.role !== 'system' && !content().startsWith(`${message.name}: `)) {
        message.content = `${message.name}: ${message.content}`;
    }
    if (message.role === 'tool' && !options.tools) message.role = 'user';
    if (options.single) {
        if (message.role === 'assistant' && names.charName && !content().startsWith(`${names.charName}: `)) {
            message.content = `${names.charName}: ${message.content}`;
        }
        if (message.role === 'user' && names.userName && !content().startsWith(`${names.userName}: `)) {
            message.content = `${names.userName}: ${message.content}`;
        }
        message.role = 'user';
    }
    delete message.name;
}
