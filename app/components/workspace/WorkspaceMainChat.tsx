import { Component, useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { translate } from '../../lib/i18n/index.ts';
import { getWorkspaceMainChat, getWorkspaceMainChatServerSnapshot, subscribeWorkspaceMainChat } from '../../compat/workspace-main-chat';
import { MainChatMessageListWorkspacePanel } from '../main-chat/MainChatMessageListWorkspacePanel';
import { clearMainChatFailure, showMainChatFailure } from '../../../public/scripts/main-chat-failure.js';

type Revision = NonNullable<ReturnType<typeof getWorkspaceMainChat>>;

class ChatBoundary extends Component<{ revision: Revision; children: ReactNode }, { revision: Revision; failed: boolean }> {
    state = { revision: this.props.revision, failed: false };

    static getDerivedStateFromError() { return { failed: true }; }
    static getDerivedStateFromProps({ revision }: { revision: Revision }, state: { revision: Revision }) {
        return revision !== state.revision ? { revision, failed: false } : null;
    }

    componentDidCatch(error: Error) {
        console.error('React main chat render failed.', error);
        showMainChatFailure(document.getElementById('chat'), translate('Could not load chat data. Try reloading the page.'));
    }

    render() { return this.state.failed ? null : this.props.children; }
}

function ClearPreviousFailure({ revision }: { revision: Revision }) {
    useEffect(() => {
        const host = document.getElementById('chat');
        try {
            clearMainChatFailure(host, revision.failure);
        } catch (error) {
            console.error('React main chat effect failed.', error);
            showMainChatFailure(host, translate('Could not load chat data. Try reloading the page.'));
        }
    }, [revision]);
    return null;
}

export function WorkspaceMainChat() {
    const revision = useSyncExternalStore(subscribeWorkspaceMainChat, getWorkspaceMainChat, getWorkspaceMainChatServerSnapshot);
    if (!revision) return null;
    return <ChatBoundary revision={revision}>
        <MainChatMessageListWorkspacePanel commands={revision.commands} />
        <ClearPreviousFailure revision={revision} />
    </ChatBoundary>;
}
