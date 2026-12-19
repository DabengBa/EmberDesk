import { expect, vi, test } from 'vitest';

vi.doMock('../app/compat/workspace-notifications.js', () => ({ default: {} }));
vi.doMock('../app/lib/events.ts', () => ({ eventSource: {}, event_types: {} }));
vi.doMock('../public/scripts/frontend-frame.js', () => ({ isFrontendContent: () => false }));
vi.doMock('../public/scripts/utils.js', () => ({ uuidv4: () => 'id' }));
const { registerMessageShellContext } = await import('../app/lib/chat/message-shell-context.ts');
const { updateMessageElement } = await import('../app/lib/chat/messages/message-service.js');

test('compatibility row adapter preserves identity and schedules a React refresh without mutating the row', () => {
    const refresh = vi.fn();
    registerMessageShellContext({ state: {}, scheduleMainChatMessageListPanelRefresh: refresh });
    const row = Object.freeze({ content: 'React-owned content' });
    expect(updateMessageElement({}, { messageElement: row })).toBe(row);
    expect(row.content).toBe('React-owned content');
    expect(refresh).toHaveBeenCalledTimes(1);
});
