import toastr from '../../notifications.ts';
import { t } from '../../i18n/runtime.ts';
import { getFileExtension } from '../../utils/index.ts';

import { getRequestHeaders } from '../../request-context.ts';
import { characters, this_chid, name2 } from '../../characters/workspace-characters.ts';
import { name1 } from '../../generation/prompt-injections.js';

export type ImportCharacterChatFn = (formData: FormData, options?: { refresh?: boolean }) => Promise<string[]>;
export type DisplayPastChatsFn = (importedNames?: string[]) => Promise<unknown> | unknown;

export interface ChatBackupRestoreDeps {
    importCharacterChat: ImportCharacterChatFn;
    displayPastChats: DisplayPastChatsFn;
}

export function createChatBackupRestore({ importCharacterChat, displayPastChats }: ChatBackupRestoreDeps): (name: string) => Promise<string[] | null> {
    return async function restoreChatBackup(name: string): Promise<string[] | null> {
        return restoreBackup(name, importCharacterChat, displayPastChats);
    };
}

/**
 * Downloads a backup file and re-imports it as a chat for the active character.
 */
async function restoreBackup(
    name: string,
    importCharacterChat: ImportCharacterChatFn,
    displayPastChats: DisplayPastChatsFn,
): Promise<string[] | null> {
    const response = await fetch('/api/backups/chat/download', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ name: name }),
    });

    if (!response.ok) {
        toastr.error(t`Failed to download backup, try again later.`);
        console.error('Failed to download chat backup:', response.statusText);
        return null;
    }

    const blob = await response.blob();
    const file = new File([blob], name, { type: 'application/octet-stream' });

    const extension = getFileExtension(file);

    if (extension !== 'jsonl') {
        toastr.warning(t`Only .jsonl files are supported for chat imports.`);
        return null;
    }

    const formData = new FormData();
    formData.set('file_type', extension);
    formData.set('avatar', file);
    formData.set('avatar_url', (this_chid !== undefined ? characters[Number(this_chid)]?.avatar : '') || '');
    formData.set('user_name', name1);
    formData.set('character_name', name2);

    const result = await importCharacterChat(formData, { refresh: false });

    if (result.length === 0) {
        return null;
    }

    toastr.success(`Chat imported: ${result.join(', ')}`);
    await displayPastChats(result);
    return result;
}
