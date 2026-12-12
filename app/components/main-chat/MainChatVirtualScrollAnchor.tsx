import { Component, type ReactNode } from 'react';
import type { MainChatSnapshot } from '../../stores/chat-store';

interface VirtualScrollAnchorProps {
    chatId: MainChatSnapshot['chatId'];
    firstMessageId: string | undefined;
    messageCount: number;
    virtualStart: number | undefined;
    children: ReactNode;
}

type ScrollAnchor = { chat: HTMLElement; row: HTMLElement; top: number } | null;

// Measure across the React commit when older rows replace part of the top spacer.
// Correcting the reverse swap too can oscillate at a row boundary due to rounding.
export class MainChatVirtualScrollAnchor extends Component<VirtualScrollAnchorProps, object, ScrollAnchor> {
    getSnapshotBeforeUpdate(previous: VirtualScrollAnchorProps): ScrollAnchor {
        const { chatId, firstMessageId, messageCount, virtualStart } = this.props;
        if (virtualStart === undefined || previous.virtualStart === undefined || virtualStart >= previous.virtualStart
            || previous.chatId !== chatId || previous.firstMessageId !== firstMessageId || previous.messageCount !== messageCount) {
            return null;
        }

        const chat = document.getElementById('chat');
        if (!chat || chat.scrollTop <= 0 || chat.hasAttribute('data-reply-viewport-following')) return null;
        const viewportTop = chat.getBoundingClientRect().top + chat.clientTop;
        const viewportBottom = viewportTop + chat.clientHeight;
        for (const row of chat.querySelectorAll<HTMLElement>(':scope > .mes[mesid], :scope > [data-turn-summary]')) {
            const rect = row.getBoundingClientRect();
            if (rect.bottom > viewportTop && rect.top < viewportBottom) return { chat, row, top: rect.top };
        }
        return null;
    }

    componentDidUpdate(_previous: VirtualScrollAnchorProps, _state: object, anchor: ScrollAnchor): void {
        if (!anchor || anchor.row.parentElement !== anchor.chat || anchor.chat.hasAttribute('data-reply-viewport-following')) return;
        const delta = anchor.row.getBoundingClientRect().top - anchor.top;
        if (Math.abs(delta) >= 1) anchor.chat.scrollTop += delta;
    }

    render(): ReactNode {
        return this.props.children;
    }
}
