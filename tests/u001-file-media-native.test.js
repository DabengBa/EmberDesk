import { expect, vi, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const source = stripTypeScriptTypes(readFileSync(new URL('../app/lib/chat/messages/message-service-media.ts', import.meta.url), 'utf8'), { mode: 'strip' });
const code = source.slice(source.indexOf('export function appendMediaToMessage(')).replace('export ', '');

test('media adapter normalizes the message and schedules a React refresh without accessing the legacy row', () => {
    const refresh = vi.fn();
    const normalize = vi.fn();
    const append = new Function('ensureMessageMediaIsArray', 'scheduleMainChatMessageListPanelRefresh', `${code}; return appendMediaToMessage;`)(normalize, refresh);
    const message = { extra: { files: [{ name: 'notes.txt', size: 12 }] } };
    const row = Object.freeze({});
    append(message, row, 'adjust');
    expect(normalize).toHaveBeenCalledWith(message);
    expect(refresh).toHaveBeenCalledTimes(1);
});
