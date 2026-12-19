import { useEffect, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Button, Card, EmptyState, Heading, List, ListItem, Text } from '@astryxdesign/core';
import { apiFetch } from '../../lib/request';
import { formatLocaleDateTime, useTranslated } from '../../lib/i18n/index.ts';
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
    const [recentChats, setRecentChats] = useState<RecentChatEntry[]>([]);
    const [openingKey, setOpeningKey] = useState<string | null>(null);

    useEffect(() => {
        if (!routeHydrated || typeof fetch !== 'function') {
            return;
        }
        const controller = new AbortController();
        let active = true;
        void apiFetch('/api/chats/recent', { body: { max: 5 }, signal: controller.signal })
            .then(response => (response.ok ? response.json() : []))
            .then(data => {
                if (active) {
                    setRecentChats(normalizeRecentChatEntries(data));
                }
            })
            .catch(() => {
                if (active) {
                    setRecentChats([]);
                }
            });
        return () => {
            active = false;
            controller.abort();
        };
    }, [routeHydrated]);

    const handleChooseCharacter = () => {
        void import('../../lib/characters/character-lifecycle-service.js')
            .then(mod => mod.openWorkspaceShellCharacterLibrary());
    };

    const handleNewCharacter = () => {
        void import('../../lib/characters/character-lifecycle-service.js')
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
