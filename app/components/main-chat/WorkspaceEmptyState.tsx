import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import * as stylex from '@stylexjs/stylex';
import { Button, Card, EmptyState, Heading, List, ListItem, Text } from '@astryxdesign/core';
import { apiFetch } from '../../lib/request';
import { formatLocaleDateTime, useTranslated } from '../../lib/i18n/index.ts';
import { recentChatsQueryKey } from '../../lib/workspace-queries';
import { applyWorkspaceRouteTargetFromRuntime } from '../../lib/workspace-route-sync';
import { workspaceEmptyStateStyles as styles } from './workspace-empty-state.styles';

interface RecentChatEntry {
    avatar: string;
    chatId: string;
    characterName: string;
    preview: string;
    lastMes: string;
}

function normalizeRecentChatEntries(payload: unknown): RecentChatEntry[] {
    if (!Array.isArray(payload)) {
        return [];
    }
    const entries: RecentChatEntry[] = [];
    for (const item of payload) {
        if (!item || typeof item !== 'object') continue;
        const record = item as Record<string, unknown>;
        const avatar = typeof record.avatar === 'string' && record.avatar.trim() ? record.avatar.trim() : '';
        const rawChatId = typeof record.file_id === 'string' && record.file_id.trim()
            ? record.file_id.trim()
            : (typeof record.file_name === 'string' ? record.file_name.replace(/\.jsonl$/i, '').trim() : '');
        if (!avatar || !rawChatId) continue;
        const characterName = avatar.replace(/\.png$/i, '');
        const rawPreview = typeof record.mes === 'string' ? record.mes.replace(/\s+/g, ' ').trim() : '';
        const preview = rawPreview && rawPreview !== '[The chat is empty]' ? rawPreview : '';
        const lastMes = typeof record.last_mes === 'string' || typeof record.last_mes === 'number'
            ? formatLocaleDateTime(record.last_mes)
            : '';
        entries.push({
            avatar,
            chatId: rawChatId,
            characterName,
            preview,
            lastMes,
        });
        if (entries.length >= 5) break;
    }
    return entries;
}

export function WorkspaceEmptyState({ routeHydrated }: { routeHydrated: boolean }) {
    const startConversationLabel = useTranslated('Start a conversation');
    const chooseCharacterLabel = useTranslated('Choose a character');
    const newCharacterLabel = useTranslated('New Character');
    const recentChatsLabel = useTranslated('Recent chats');
    const [openingKey, setOpeningKey] = useState<string | null>(null);

    const recentChatsQuery = useQuery<RecentChatEntry[]>({
        queryKey: recentChatsQueryKey(),
        enabled: routeHydrated && typeof fetch === 'function',
        staleTime: 0,
        gcTime: 0,
        retry: false,
        refetchOnWindowFocus: false,
        queryFn: async ({ signal }) => {
            try {
                const response = await apiFetch('/api/chats/recent', { body: { max: 5 }, signal });
                if (!response.ok) return [];
                const data: unknown = await response.json();
                return normalizeRecentChatEntries(data);
            } catch (error) {
                if (signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
                    throw error;
                }
                return [];
            }
        },
    });
    const recentChats = recentChatsQuery.data ?? [];

    const handleChooseCharacter = () => {
        void import('../../lib/characters/character-lifecycle-service.ts')
            .then(mod => mod.openWorkspaceShellCharacterLibrary());
    };

    const handleNewCharacter = () => {
        void import('../../lib/characters/character-lifecycle-service.ts')
            .then(mod => mod.openWorkspaceShellCharacterAuthoring());
    };

    const handleOpenRecent = (entry: RecentChatEntry) => {
        const key = `${entry.avatar}:${entry.chatId}`;
        if (openingKey === key) return;
        setOpeningKey(key);
        void applyWorkspaceRouteTargetFromRuntime({
            characterAvatar: entry.avatar,
            chatId: entry.chatId,
        }).finally(() => {
            setOpeningKey(current => (current === key ? null : current));
        });
    };

    return (
        <div
            {...stylex.props(styles.root)}
            data-workspace-empty-state="true"
        >
            <EmptyState
                isCompact
                title={startConversationLabel}
                actions={
                    <div {...stylex.props(styles.actions)}>
                        <Button
                            variant="primary"
                            label={chooseCharacterLabel}
                            icon={<i className="fa-solid fa-address-book" aria-hidden="true" />}
                            data-workspace-empty-action="choose-character"
                            onClick={handleChooseCharacter}
                        />
                        <Button
                            variant="secondary"
                            label={newCharacterLabel}
                            icon={<i className="fa-solid fa-user-plus" aria-hidden="true" />}
                            data-workspace-empty-action="new-character"
                            onClick={handleNewCharacter}
                        />
                    </div>
                }
            />
            {recentChats.length > 0 ? (
                <section aria-label={recentChatsLabel}>
                    <Card padding={3} xstyle={styles.recentCard}>
                        <List
                            density="compact"
                            edge="flush"
                            header={
                                <Heading level={2} color="secondary" xstyle={styles.recentHeading}>
                                    {recentChatsLabel}
                                </Heading>
                            }
                        >
                            {recentChats.map(entry => {
                                const key = `${entry.avatar}:${entry.chatId}`;
                                return (
                                    <ListItem
                                        key={key}
                                        label={entry.characterName}
                                        description={entry.preview || undefined}
                                        endContent={entry.lastMes ? (
                                            <Text type="supporting" color="secondary" xstyle={styles.recentTime}>
                                                {entry.lastMes}
                                            </Text>
                                        ) : undefined}
                                        isDisabled={openingKey !== null}
                                        onClick={() => handleOpenRecent(entry)}
                                    />
                                );
                            })}
                        </List>
                    </Card>
                </section>
            ) : null}
        </div>
    );
}
