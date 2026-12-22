import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type {
    PromptInspectorBridge,
    PromptInspectorSnapshot,
} from '../components/prompt-panel/PromptInspector';

export type PromptPreviewAction = 'send' | 'regenerate' | 'continue';

export function promptPreviewQueryKey(round: number, action: PromptPreviewAction, instanceId?: string) {
    return instanceId
        ? (['workspace', 'prompt-preview', action, round, instanceId] as const)
        : (['workspace', 'prompt-preview', action, round] as const);
}

export function characterChatsQueryKey(avatarUrl: string | null) {
    return ['workspace', 'character-chats', avatarUrl] as const;
}

export function recentChatsQueryKey() {
    return ['workspace', 'recent-chats'] as const;
}

export function chatBackupsQueryKey() {
    return ['workspace', 'chat-backups'] as const;
}

/**
 * Fetches request-level prompt previews cleanly via TanStack Query.
 */
export function usePromptPreviewQuery(
    bridge: PromptInspectorBridge,
    round: number,
    action: PromptPreviewAction,
    instanceId?: string,
): UseQueryResult<PromptInspectorSnapshot, Error> {
    return useQuery<PromptInspectorSnapshot, Error>({
        queryKey: promptPreviewQueryKey(round, action, instanceId),
        queryFn: () => bridge.preview(round, action),
        staleTime: 0,
        gcTime: 0,
        retry: false,
        refetchOnWindowFocus: false,
    });
}
