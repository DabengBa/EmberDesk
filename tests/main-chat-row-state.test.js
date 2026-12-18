import { expect, vi, test } from 'vitest';
import { createMainChatRowState } from '../app/lib/chat/main-chat-row-state.js';

test('row state keeps one expanded action menu and removes invisible state', () => {
    const refresh = vi.fn();
    const state = createMainChatRowState(refresh);
    state.setMainChatMessageActionsExpanded(1, true);
    state.setMainChatMessageActionsExpanded(2, true);
    expect(state.getMainChatMessageUiStateById()).toEqual({ 2: { actionsExpanded: true } });
    state.setMainChatMessageActionsExpanded(2, false);
    expect(state.getMainChatMessageUiStateById()).toEqual({});
    expect(refresh).toHaveBeenCalled();
});
