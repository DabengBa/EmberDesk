
import { imageSize } from 'image-size';

import { isAudioInliningSupportedForSettings, isImageInliningSupportedForSettings } from '../../public/scripts/openai-provider-capabilities.js';
import { array, record, ServerPromptError, string, type RecordView } from './snapshot.ts';
import type { Role } from './world-info.ts';

type MediaPart = { type: 'image_url'; image_url: { url: string; detail: string } } | { type: 'audio_url'; audio_url: { url: string } };
export type ServerPromptMessage = { role: Role; content: string | ({ type: 'text'; text: string } | MediaPart)[]; name?: string };
export type MediaResolver = (attachment: { url: string; type: 'image' | 'audio' }, detail: string) => Promise<{ dataUrl: string; tokens?: number } | null>;
type HistoryRow = { row: RecordView; role: Role; text: string; name?: string; sourceKey: string; summaryText?: string };
type HistoryGroup = { messages: ServerPromptMessage[] };

function mediaTokens(dataUrl: string, type: 'image' | 'audio', detail: string) {
    if (type === 'audio') return 9600; // Browser fallback when duration is unavailable.
    if (detail === 'low') return 85;
    try {
        const { width, height } = imageSize(Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64'));
        if (detail === 'auto' && width <= 512 && height <= 512) return 85;
        const scale = 768 / Math.min(width, height);
        return Math.ceil(Math.round(width * scale) / 512) * Math.ceil(Math.round(height * scale) / 512) * 170 + 85;
    } catch { return 85; }
}



export const currentInputId = 'current-input';

/** Keep native media attached to the corresponding dialogue row. */
export async function projectHistory(history: HistoryRow[], options: {
    settings: RecordView; model: string; pipelineHistory: boolean; resolveMedia?: MediaResolver;
}) {
    const mediaCosts = new Map<ServerPromptMessage, number>();
    const { settings, model, pipelineHistory, resolveMedia } = options;
    const capabilities = { media_inlining: settings.media_inlining ?? true, chat_completion_source: 'openai', openai_model: model };
    const inlineImage = isImageInliningSupportedForSettings(capabilities);
    const inlineAudio = isAudioInliningSupportedForSettings(capabilities);
    const detail = string(settings.inline_image_quality) || 'auto';

    let currentUser = -1;
    for (const [index, { role, row }] of history.entries()) {
        if (role === 'user' && !row.is_system && !record(row.extra).chatMemorySummary) currentUser = index;
    }
    const groups = await Promise.all(history.map(async ({ row, role, text, name, sourceKey, summaryText }, index): Promise<HistoryGroup> => {
        const extra = record(row.extra);
        const calls = array(extra.tool_invocations).map(record);
        if (calls.length && calls.every(call => call.pipeline) && !text.trim()) return { messages: [] };
        const message = { role, content: text, ...(name ? { name } : {}) };
        if (pipelineHistory && summaryText !== undefined) return { messages: [{ ...message, role: role === 'system' ? 'user' : role,
            content: JSON.stringify({ source: 'memory-summary', block: sourceKey, ...(typeof row.name === 'string' && { speaker: row.name }), text: summaryText }),
        }] };
        if (row.is_system && extra.type !== 'narrator') return { messages: [] };
        const media = array(extra.media);

        const mediaIndex = Number(extra.media_index);
        const selection = extra.media_display === 'gallery' ? [media[mediaIndex] ?? media[0]] : media;
        const parts: MediaPart[] = [];
        let cost = 0;
        for (const entry of selection.map(record)) {
            const url = string(entry.url);
            const type = entry.type || 'image';
            if (!url || !(type === 'image' && inlineImage || type === 'audio' && inlineAudio)) continue;
            if (!url.startsWith(`data:${type}/`) && !resolveMedia) throw new ServerPromptError('invalid_config', 'Chat media projection requires a server media resolver');
            const resolved = url.startsWith(`data:${type}/`) ? { dataUrl: url } : await resolveMedia?.({ url, type }, detail);
            if (!resolved?.dataUrl.startsWith(`data:${type}/`)) continue;
            const { dataUrl } = resolved;
            parts.push(type === 'image' ? { type: 'image_url', image_url: { url: dataUrl, detail } } : { type: 'audio_url', audio_url: { url: dataUrl } });
            cost += resolved.tokens ?? mediaTokens(dataUrl, type, detail);
        }
        const anchorInput = pipelineHistory && index === currentUser;
        if (!parts.length) return { messages: [message] };
        const inlined: ServerPromptMessage = { ...message, content: [
            { type: 'text', text: anchorInput ? JSON.stringify({ input: { id: currentInputId, text } }) : text }, ...parts,
        ] };
        mediaCosts.set(inlined, cost);
        return { messages: [inlined] };
    }));
    return { groups, currentUser, mediaCosts };
}
