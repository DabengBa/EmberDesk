import { expect, jest, test } from '@jest/globals';
import { createMainChatScrollWindow } from '../app/lib/chat/main-chat-scroll-window.js';

test('scroll window captures the first visible row and restores its viewport offset', () => {
    let frame;
    let rowTop = 30;
    const state = createMainChatScrollWindow({
        getCurrentChatId: () => 'chat-a',
        isReactPanelEnabled: () => true,
        requestAnimationFrame: callback => { frame = callback; },
    });
    const row = {
        getAttribute: name => name === 'mesid' ? '7' : null,
        closest: () => chat,
        getBoundingClientRect: () => ({ top: rowTop, bottom: rowTop + 30 }),
    };
    const chat = {
        scrollTop: 100,
        scrollHeight: 400,
        clientHeight: 100,
        getBoundingClientRect: () => ({ top: 10 }),
        querySelectorAll: () => [row],
        getAttribute: () => null,
        closest: () => chat,
        hasAttribute: () => false,
    };
    state.persistMainChatMessageListScrollSnapshotBeforeClear('chat-a', chat, 12);
    expect(state.hasMainChatMessageListScrollRestore('chat-a')).toBe(false);
    state.queueMainChatMessageListScrollRestore('chat-a');
    expect(state.hasMainChatMessageListScrollRestore()).toBe(true);
    expect(state.getMainChatMessageListScrollRestoreSnapshot()).toMatchObject({ anchorMessageId: '7' });
    expect(state.getMainChatMessageListScrollRestoreSnapshot('chat-a')).toMatchObject({ anchorMessageId: '7', anchorViewportOffset: 20 });
    state.scheduleMainChatMessageListScrollRestore('chat-a', chat);
    rowTop = 40;
    frame();
    expect(chat.scrollTop).toBe(110);
    expect(state.hasMainChatMessageListScrollRestore('chat-a')).toBe(false);
});

test('visible window clamps the saved start index to the projected chat', () => {
    const state = createMainChatScrollWindow({
        getCurrentChatId: () => 'chat-a',
        isReactPanelEnabled: () => true,
        requestAnimationFrame: () => {},
        chatTruncation: 2,
    });
    state.mainChatVisibleStartIndices.set('chat-a', 1);
    expect(state.getMainChatReactVisibleWindow([{}, {}, {}])).toEqual({ visibleMessageIds: ['1', '2'], showMoreVisible: true });
});
