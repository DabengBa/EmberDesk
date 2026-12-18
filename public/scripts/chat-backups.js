import toastr from '/react/login/workspace/notifications.js';
import { t } from '/react/login/workspace/foundation.js';
import { getFileExtension } from './utils.js';

import { getRequestHeaders } from '/react/login/workspace/foundation.js';
import { getContext } from './st-context.js';

export function createChatBackupRestore({ importCharacterChat, displayPastChats }) {
    return async function restoreChatBackup(name) {
        return restoreBackup(name, importCharacterChat, displayPastChats);
    };
}

/**
 * Downloads a backup file and re-imports it as a chat for the active character.

 * @param {string} name File name of the backup to restore.
 * @returns {Promise<string[]|null>} Imported chat names, or null on failure.
 */
async function restoreBackup(name, importCharacterChat, displayPastChats) {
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

    const context = getContext();

    const formData = new FormData();
    formData.set('file_type', extension);
    formData.set('avatar', file);
    formData.set('avatar_url', context.characters[context.characterId]?.avatar || '');
    formData.set('user_name', context.name1);
    formData.set('character_name', context.name2);

    const result = await importCharacterChat(formData, { refresh: false });

    if (result.length === 0) {
        return null;
    }

    toastr.success(`Chat imported: ${result.join(', ')}`);
    await displayPastChats(result);
    return result;
}
