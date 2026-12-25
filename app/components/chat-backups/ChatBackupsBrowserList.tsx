import { Button, Stack, Text } from '@astryxdesign/core';
import { AppIcon } from '@/components/icons/AppIcon';
import { translate as t } from '../../lib/i18n/index.ts';
import { chatBackupsStyles as styles } from '../../styles/chat-backups.styles';

export interface ChatBackupInfo {
    file_name: string;
    last_mes: string | number;
    file_size: string;
    chat_items: number;
}

export interface ChatBackupsBrowserListProps {
    backups: ChatBackupInfo[];
    busy: 'view' | 'restore' | 'delete' | null;
    formatTimestamp: (timestamp: string | number) => string;
    viewBackup: (name: string, trigger: HTMLButtonElement) => void;
    restoreBackup: (name: string) => void;
    confirmDelete: (name: string, trigger: HTMLButtonElement) => void;
}

/** Backup rows rendered inside the chat backups browser list. */
export function ChatBackupsBrowserList({ backups, busy, formatTimestamp, viewBackup, restoreBackup, confirmDelete }: ChatBackupsBrowserListProps) {
    return (
        <>
            {backups.map(backup => (
                <Stack key={backup.file_name} xstyle={styles.item}>
                    <Text as="div" xstyle={styles.itemName}>{backup.file_name}</Text>
                    <Text as="div" xstyle={styles.itemInfo}>{`${formatTimestamp(backup.last_mes)} (${backup.file_size}, ${backup.chat_items} 💬)`}</Text>
                    <Stack direction="horizontal" xstyle={styles.itemActions}>
                        <Button type="button" variant="ghost" size="sm" isIconOnly className="right_menu_button" xstyle={styles.itemActionButton} icon={<AppIcon name="eye" />} tooltip={t('View backup')} label={t('View backup')} isDisabled={busy !== null} onClick={event => viewBackup(backup.file_name, event.currentTarget)} />
                        <Button type="button" variant="ghost" size="sm" isIconOnly className="right_menu_button" xstyle={styles.itemActionButton} icon={<AppIcon name="rotate-left" />} tooltip={t('Restore backup')} label={t('Restore backup')} isDisabled={busy !== null} onClick={() => restoreBackup(backup.file_name)} />
                        <Button type="button" variant="ghost" size="sm" isIconOnly className="right_menu_button" xstyle={styles.itemActionButton} icon={<AppIcon name="trash" />} tooltip={t('Delete backup')} label={t('Delete backup')} isDisabled={busy !== null} onClick={event => confirmDelete(backup.file_name, event.currentTarget)} />
                    </Stack>
                </Stack>
            ))}
        </>
    );
}
