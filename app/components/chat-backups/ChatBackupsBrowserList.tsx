import * as stylex from '@stylexjs/stylex';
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
                <div key={backup.file_name} {...stylex.props(styles.item)}>
                    <div {...stylex.props(styles.itemName)}>{backup.file_name}</div>
                    <div {...stylex.props(styles.itemInfo)}>{`${formatTimestamp(backup.last_mes)} (${backup.file_size}, ${backup.chat_items} 💬)`}</div>
                    <div {...stylex.props(styles.itemActions)}>
                        <button type="button" className={`right_menu_button fa-solid fa-eye ${stylex.props(styles.itemActionButton).className ?? ''}`} title={t('View backup')} aria-label={t('View backup')} disabled={busy !== null} onClick={event => viewBackup(backup.file_name, event.currentTarget)} />
                        <button type="button" className={`right_menu_button fa-solid fa-rotate-left ${stylex.props(styles.itemActionButton).className ?? ''}`} title={t('Restore backup')} aria-label={t('Restore backup')} disabled={busy !== null} onClick={() => restoreBackup(backup.file_name)} />
                        <button type="button" className={`right_menu_button fa-solid fa-trash ${stylex.props(styles.itemActionButton).className ?? ''}`} title={t('Delete backup')} aria-label={t('Delete backup')} disabled={busy !== null} onClick={event => confirmDelete(backup.file_name, event.currentTarget)} />
                    </div>
                </div>
            ))}
        </>
    );
}
