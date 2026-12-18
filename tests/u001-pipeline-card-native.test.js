import { expect, vi, test } from 'vitest';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../app/lib/generation/service-dispatch.ts', import.meta.url), 'utf8');
const start = source.indexOf('removeCardView: () => {');
const end = source.indexOf('emitDeleted:', start);
const entry = source.slice(start, end);

test('pipeline asks React to refresh without mutating its rows', () => {
    const mount = vi.fn();
    const ports = new Function('mountReactMainChatMessageListPanel', `return { ${entry} };`)(mount);
    ports.removeCardView(7);
    expect(mount).toHaveBeenCalledTimes(1);
});
