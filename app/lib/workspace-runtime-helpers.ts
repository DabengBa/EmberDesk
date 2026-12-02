export interface ExtractJsonOptions {
    mainApi?: string | null;
    chatCompletionSource?: string | null;
    returnInvalidJson?: boolean;
    removeReasoning?: (value: string) => string;
}

/**
 * Parses an examples string into normalized `<START>` dialogue blocks.
 */
export function parseMesExamples(examplesStr: string): string[] {
    if (!examplesStr || examplesStr.length === 0 || examplesStr === '<START>') {
        return [];
    }

    const normalized = !examplesStr.startsWith('<START>')
        ? '<START>\n' + examplesStr.trim()
        : examplesStr;

    const blockHeading = '<START>\n';
    return normalized
        .split(/<START>/gi)
        .slice(1)
        .map(block => `${blockHeading}${block.trim()}\n`);
}

interface TextPartLike {
    type?: unknown;
    text?: unknown;
}

interface ResponseDataLike {
    content?: TextPartLike[];
    choices?: Array<{
        message?: { content?: unknown };
        text?: unknown;
    }>;
    text?: unknown;
    message?: {
        content?: Array<{ text?: unknown }>;
        tool_plan?: unknown;
    };
}

/**
 * Extracts assistant message text from provider response payloads.
 */
export function extractMessageFromData(
    data: unknown,
    activeApi: string | null = null,
    fallbackMainApi = 'openai',
): string {
    const getResult = (): unknown => {
        if (typeof data === 'string') {
            return data;
        }

        const record = (data && typeof data === 'object' ? data : null) as ResponseDataLike | null;
        switch (activeApi ?? fallbackMainApi) {
            case 'openai':
                return record?.content?.filter(p => p?.type === 'text')?.map(p => p.text)?.join('\n\n')
                    ?? record?.choices?.[0]?.message?.content
                    ?? record?.choices?.[0]?.text
                    ?? record?.text
                    ?? record?.message?.content?.[0]?.text
                    ?? record?.message?.tool_plan
                    ?? '';
            default:
                return '';
        }
    };

    const result = getResult();
    if (Array.isArray(result)) {
        return result
            .map(item => (item && typeof item === 'object' ? (item as TextPartLike).text : undefined))
            .filter(Boolean)
            .join('');
    }
    return typeof result === 'string' ? result : String(result ?? '');
}

/**
 * Extracts structured JSON from provider response data.
 */
export function extractJsonFromData(
    data: unknown,
    options?: ExtractJsonOptions,
): string {
    const mainApi = options?.mainApi ?? 'openai';
    const chatCompletionSource = options?.chatCompletionSource ?? null;
    const returnInvalidJson = Boolean(options?.returnInvalidJson);

    const tryParse = (value: string): unknown => {
        try {
            return JSON.parse(value);
        } catch (e) {
            console.debug('Failed to parse content as JSON.', e);
            return undefined;
        }
    };

    let result: unknown = {};

    switch (mainApi) {
        case 'openai': {
            const text = extractMessageFromData(data, mainApi, mainApi);
            switch (chatCompletionSource) {
                case 'perplexity':
                    result = tryParse(options?.removeReasoning ? options.removeReasoning(text) : text);
                    if (!result && returnInvalidJson) {
                        return text;
                    }
                    break;
                default:
                    result = tryParse(text);
                    if (!result && returnInvalidJson) {
                        return text;
                    }
                    break;
            }
            break;
        }
    }

    return JSON.stringify(result ?? {});
}
