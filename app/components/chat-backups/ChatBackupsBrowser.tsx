import { Button, Dialog, Heading, Stack, Text, TextArea } from '@astryxdesign/core';
import { useCallback, useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as stylex from '@stylexjs/stylex';
import { apiFetch } from '../../lib/request';
import { formatLocaleDateTime, translate as t } from '../../lib/i18n/index.ts';
import { chatBackupsQueryKey } from '../../lib/workspace-queries';
import { chatBackupsStyles as styles } from '../../styles/chat-backups.styles';
import { ChatBackupsBrowserList, type ChatBackupInfo } from './ChatBackupsBrowserList';
import { AppIcon } from '@/components/icons/AppIcon';

export interface ChatBackupsCommands {
    restoreChatBackup(name: string): Promise<string[] | null>;
}

interface ChatBackupsBrowserProps {
    commands: ChatBackupsCommands;
    triggerStyle: stylex.StyleXStyles;
}

type ToastrLike = {
    success?(message: string): void;
    error?(message: string): void;
    warning?(message: string): void;
    info?(message: string): void;
};

function getToastr(): ToastrLike {
    return (globalThis as { emberDeskNotifications?: ToastrLike }).emberDeskNotifications ?? {};
}

function formatTimestamp(timestamp: string | number): string {
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) {
        return String(timestamp);
    }
    return formatLocaleDateTime(date);
}

function sortBackups(backups: ChatBackupInfo[]): ChatBackupInfo[] {
    return [...backups].sort((a, b) => new Date(b.last_mes).getTime() - new Date(a.last_mes).getTime());
}

function BackupDialog({ title, onClose, children, returnFocus, destructive = false }: { title: string; onClose: () => void; children: ReactNode; returnFocus: RefObject<HTMLElement | null>; destructive?: boolean }) {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const titleId = useId();
    useEffect(() => {
        const dialog = dialogRef.current;
        const trigger = returnFocus.current ?? document.activeElement;
        dialog?.querySelector<HTMLElement>('textarea, input:not([type="hidden"]), select, button:not([disabled])')?.focus();
        return () => {
            const target = trigger instanceof HTMLElement && trigger.isConnected
                ? trigger : document.querySelector<HTMLButtonElement>('[data-chat-backups-toggle]');
            target?.focus();
        };
    }, [returnFocus]);

    return createPortal(
        <Dialog
            isOpen
            onOpenChange={open => { if (!open) onClose(); }}
            padding={0}
            width="auto"
            ref={dialogRef}
            {...stylex.props(styles.dialogOverlay)}
            role={destructive ? 'alertdialog' : 'dialog'}
            aria-labelledby={titleId}
            onKeyDown={event => { if (event.key === 'Escape') event.stopPropagation(); }}
        >
            <Stack xstyle={[styles.dialog, destructive && styles.dialogCompact]}>
                <Heading level={3} id={titleId} xstyle={styles.dialogTitle}>{title}</Heading>
                {children}
            </Stack>
        </Dialog>,
        document.body,
    );
}

function useChatBackupMutations({
    commands,
    queryClient,
    busyRef,
    setActionError,
    setStatus,
    setViewing,
    setConfirmingDelete,
}: {
    commands: ChatBackupsBrowserProps['commands'];
    queryClient: ReturnType<typeof useQueryClient>;
    busyRef: React.RefObject<boolean>;
    setActionError: (value: string) => void;
    setStatus: (value: string) => void;
    setViewing: (value: { name: string; content: string } | null) => void;
    setConfirmingDelete: (value: string | null) => void;
}) {
    const viewMutation = useMutation({
        mutationFn: async (name: string) => {
            const response = await apiFetch('/api/backups/chat/download', { body: { name } });
            if (!response.ok) throw new Error('Backup download failed');
            const parsedLines: { name?: string; send_date?: string | number; mes?: string }[] = [];
            const fileText = await response.text();
            for (const line of fileText.split('\n').filter(line => line.trim())) {
                const lineData = JSON.parse(line);
                if (lineData?.mes) parsedLines.push(lineData);
            }
            const content = parsedLines.map(line => `${line.name ?? ''} [${formatTimestamp(line.send_date ?? '')}]\n${line.mes}`).join('\n\n\n');
            return { name, content };
        },
        onMutate: () => {
            setActionError('');
            setStatus('');
        },
        onSuccess: result => {
            setViewing(result);
        },
        onError: () => {
            setActionError(t('Could not view the backup. Try again.'));
        },
        onSettled: () => {
            busyRef.current = false;
        },
    });

    const restoreMutation = useMutation({
        mutationFn: async (name: string) => {
            const result = await commands.restoreChatBackup(name);
            if (!result?.length) throw new Error('Backup restore failed');
            return result;
        },
        onMutate: () => {
            setActionError('');
            setStatus('');
        },
        onSuccess: () => {
            setStatus(t('Backup restored successfully.'));
        },
        onError: () => {
            setActionError(t('Could not restore the backup. Try again.'));
        },
        onSettled: () => {
            busyRef.current = false;
        },
    });

    const deleteMutation = useMutation({
        mutationFn: async (name: string) => {
            const response = await apiFetch('/api/backups/chat/delete', { body: { name } });
            if (!response.ok) throw new Error('Backup deletion failed');
            return name;
        },
        onMutate: () => {
            setActionError('');
            setStatus('');
        },
        onSuccess: name => {
            queryClient.setQueryData<ChatBackupInfo[]>(
                chatBackupsQueryKey(),
                current => current?.filter(backup => backup.file_name !== name) ?? current,
            );
            setConfirmingDelete(null);
            setStatus(t('Backup deleted successfully.'));
            getToastr().success?.(t('Backup deleted successfully.'));
        },
        onError: () => {
            setActionError(t('Could not delete the backup. Try again.'));
        },
        onSettled: () => {
            busyRef.current = false;
        },
    });

    const busy: 'view' | 'restore' | 'delete' | null = viewMutation.isPending
        ? 'view'
        : restoreMutation.isPending
            ? 'restore'
            : deleteMutation.isPending
                ? 'delete'
                : null;

    return {
        busy,
        mutateView: viewMutation.mutate,
        mutateRestore: restoreMutation.mutate,
        mutateDelete: deleteMutation.mutate,
    };
}

export function ChatBackupsBrowser({ commands, triggerStyle }: ChatBackupsBrowserProps) {
    const queryClient = useQueryClient();
    const [isOpen, setIsOpen] = useState(false);
    const [viewing, setViewing] = useState<{ name: string; content: string } | null>(null);
    const [confirmingDelete, setConfirmingDelete] = useState<string | null>(null);
    const dialogTriggerRef = useRef<HTMLElement | null>(null);
    const [actionError, setActionError] = useState('');
    const [status, setStatus] = useState('');
    const busyRef = useRef(false);
    const listId = useId();

    const backupsQuery = useQuery<ChatBackupInfo[]>({
        queryKey: chatBackupsQueryKey(),
        enabled: isOpen,
        staleTime: 0,
        gcTime: 0,
        retry: false,
        refetchOnWindowFocus: false,
        queryFn: async ({ signal }) => {
            const response = await apiFetch('/api/backups/chat/get', { signal });
            if (!response.ok) throw new Error('Backup list request failed');
            const data: unknown = await response.json();
            if (!Array.isArray(data)) throw new Error('Invalid backup list');
            return sortBackups(data as ChatBackupInfo[]);
        },
    });

    const refresh = useCallback(() => {
        void queryClient.resetQueries({ queryKey: chatBackupsQueryKey() });
    }, [queryClient]);

    useEffect(() => {
        window.addEventListener('emberdesk:chat-backups-refresh', refresh);
        return () => window.removeEventListener('emberdesk:chat-backups-refresh', refresh);
    }, [refresh]);

    const { busy, mutateView, mutateRestore, mutateDelete } = useChatBackupMutations({
        commands,
        queryClient,
        busyRef,
        setActionError,
        setStatus,
        setViewing,
        setConfirmingDelete,
    });

    const viewBackup = useCallback((name: string) => {
        if (busyRef.current) return;
        busyRef.current = true;
        mutateView(name);
    }, [mutateView]);

    const restoreBackup = useCallback((name: string) => {
        if (busyRef.current) return;
        busyRef.current = true;
        mutateRestore(name);
    }, [mutateRestore]);

    const deleteBackup = useCallback((name: string) => {
        if (busyRef.current) return;
        busyRef.current = true;
        mutateDelete(name);
    }, [mutateDelete]);

    const toggleOpen = useCallback(() => {
        const next = !isOpen;
        setIsOpen(next);
        if (!next) {
            queryClient.removeQueries({ queryKey: chatBackupsQueryKey() });
        }
    }, [isOpen, queryClient]);

    const backups = backupsQuery.data ?? null;
    const loadError = backupsQuery.isError;
    const isLoadingBackups = !loadError && (backups === null || backupsQuery.isFetching);

    return (
        <>
            <Button
                type="button"
                variant="ghost"
                size="sm"
                label={t('Backups')}
                tooltip={t('Browse chat backups')}
                icon={<AppIcon name="box-open" />}
                className="menu_button"
                xstyle={triggerStyle}
                data-chat-backups-toggle="true"
                aria-expanded={isOpen}
                aria-controls={listId}
                isDisabled={busy !== null}
                onClick={toggleOpen}
            />
            {isOpen && (
                <Stack as="section" id={listId} xstyle={styles.list} data-chat-backups-list="true" aria-label={t('Chat backups')} aria-busy={busy !== null || isLoadingBackups}>
                    {loadError ? <Stack role="alert" xstyle={styles.feedback}><Text as="span">{t('Could not load chat backups. Try again.')}</Text><Button type="button" variant="secondary" size="sm" label={t('Retry')} className="menu_button" onClick={refresh} /></Stack>
                        : backups === null ? <output {...stylex.props(styles.feedback)}>{t('Loading chat backups…')}</output>
                            : backups.length === 0 ? <output {...stylex.props(styles.feedback)}>{t('No chat backups yet.')}</output> : null}
                    {busy !== null || status ? <output {...stylex.props(styles.feedback)}>{busy ? t({ view: 'Loading backup preview…', restore: 'Restoring backup…', delete: 'Deleting backup…' }[busy]) : status}</output> : null}
                    {actionError && !confirmingDelete ? <Text as="p" role="alert" xstyle={styles.feedback}>{actionError}</Text> : null}
                    {backups !== null ? (
                        <ChatBackupsBrowserList
                            backups={backups}
                            busy={busy}
                            formatTimestamp={formatTimestamp}
                            viewBackup={(name, trigger) => { dialogTriggerRef.current = trigger; viewBackup(name); }}
                            restoreBackup={name => restoreBackup(name)}
                            confirmDelete={(name, trigger) => { dialogTriggerRef.current = trigger; setActionError(''); setConfirmingDelete(name); }}
                        />
                    ) : null}
                </Stack>
            )}
            {viewing !== null && (
                <BackupDialog title={viewing.name} returnFocus={dialogTriggerRef} onClose={() => setViewing(null)}>
                    <TextArea
                        label={t('Backup content')}
                        isLabelHidden
                        controlClassName={`text_pole monospace ${stylex.props(styles.dialogTextarea).className ?? ''}`}
                        isReadOnly
                        value={viewing.content}
                        aria-label={t('Backup content')}
                    />
                    <Stack direction="horizontal" xstyle={styles.dialogActions}>
                        <Button type="button" variant="secondary" size="sm" label={t('Close')} className="menu_button" onClick={() => setViewing(null)}>{t('Close')}</Button>
                    </Stack>
                </BackupDialog>
            )}
            {confirmingDelete !== null && (
                <BackupDialog title={t('Delete backup?')} returnFocus={dialogTriggerRef} destructive onClose={() => { if (!busyRef.current && busy === null) setConfirmingDelete(null); }}>
                    <Text as="p" xstyle={styles.dialogText}>{confirmingDelete}</Text>
                    <Text as="p" xstyle={styles.dialogText}>{t('This permanently deletes the backup file. Your current chat is not deleted.')}</Text>
                    {actionError ? <Text as="p" role="alert" xstyle={styles.feedback}>{actionError}</Text> : null}
                    {busy === 'delete' ? <output>{t('Deleting backup…')}</output> : null}
                    <Stack direction="horizontal" xstyle={styles.dialogActions}>
                        <Button type="button" variant="secondary" size="sm" label={t('Cancel')} className="menu_button" isDisabled={busy !== null} onClick={() => setConfirmingDelete(null)}>{t('Cancel')}</Button>
                        <Button type="button" variant="destructive" size="sm" label={t('Delete backup')} className="menu_button chat-action-danger" xstyle={styles.destructiveAction} isDisabled={busy !== null} onClick={() => deleteBackup(confirmingDelete)}>{t('Delete backup')}</Button>
                    </Stack>
                </BackupDialog>
            )}
        </>
    );
}
