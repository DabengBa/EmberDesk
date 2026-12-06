import { expect, test } from '@jest/globals';
import { formatMessageHistoryItem } from '../app/lib/chat/history-ops.js';
import { IGNORE_SYMBOL } from '../public/scripts/constants.js';

test('history formatter preserves names, narrator text, and ignored messages', () => {
    expect(formatMessageHistoryItem({ name: 'Alice', mes: '<b>Hello</b>' }, 'narrator')).toBe('Alice: <b>Hello</b>\n');
    expect(formatMessageHistoryItem({ name: 'Narrator', mes: 'Scene', extra: { type: 'narrator' } }, 'narrator')).toBe('Scene\n');
    expect(formatMessageHistoryItem({ name: '', mes: 'Unnamed' }, 'narrator')).toBe('Unnamed\n');
    expect(formatMessageHistoryItem({ name: 'Alice', mes: 'Hidden', extra: { [IGNORE_SYMBOL]: true } }, 'narrator')).toBe('');
});
