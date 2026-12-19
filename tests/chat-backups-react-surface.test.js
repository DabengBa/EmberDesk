import { describe, expect, test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readRepoFile } from './helpers/frontend-compatibility-contract.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('chat backups React surface (Wave A)', () => {
    test('workspace-owned history presentation receives backup restore commands directly', () => {
        const adapter = readRepoFile('app/lib/chat/runtime/chat-backups.js');
        const history = readRepoFile('app/components/select-chat/SelectChatPopup.tsx');
        const host = (readRepoFile('app/components/workspace/WorkspaceHost.tsx') + readRepoFile('app/components/workspace/WorkspaceHostTemplates.tsx') + readRepoFile('app/components/workspace/WorkspaceHostSelectChatPopup.tsx'));

        expect(adapter).toContain('restoreChatBackup');
        expect(adapter).not.toContain('loadWorkspacePanelsModule');
        expect(adapter).not.toContain('mountChatBackupsBrowser');
        expect(history).toContain('<ChatBackupsBrowser');
        expect(history).toContain('backupCommands');
        expect(host).toContain('<SelectChatPopup {...panels.history} />');

        // Presentation must live in the React component now.
        expect(adapter).not.toContain('chatBackupsListItem');
        expect(adapter).not.toContain('createContextualFragment');
        expect(adapter).not.toContain('callGenericPopup');
        expect(adapter).not.toContain('classList.add(\'open\')');
    });

    test('the restore adapter receives the same import and refresh commands as history', () => {
        const adapter = readRepoFile('app/lib/chat/runtime/chat-backups.js');
        const historySource = readRepoFile('app/lib/chat/history-runtime.js');

        expect(adapter).toContain('importCharacterChat');
        expect(adapter).toContain('displayPastChats');
        expect(adapter).toContain('\'/api/backups/chat/download\'');
        expect(adapter).toContain('formData.set(\'file_type\', extension)');
        expect(adapter).toContain('import { getRequestHeaders } from \'../../request-context.ts\';');
        expect(adapter).not.toContain('/react/login/workspace/runtime.js');
        expect(historySource).toContain('restoreChatBackup: createChatBackupRestore({ importCharacterChat, displayPastChats })');
    });

    test('React component owns list rendering and keeps popup action contracts', () => {
        const component = (readRepoFile('app/components/chat-backups/ChatBackupsBrowser.tsx') + readRepoFile('app/components/chat-backups/ChatBackupsBrowserList.tsx'));
        const styles = readRepoFile('app/styles/chat-backups.styles.ts');

        expect(component).toContain('import * as stylex from \'@stylexjs/stylex\'');
        expect(component).toContain('\'/api/backups/chat/get\'');
        expect(component).toContain('\'/api/backups/chat/download\'');
        expect(component).toContain('\'/api/backups/chat/delete\'');
        expect(component).toContain('stylex.props(triggerStyle)');
        expect(component).toContain('right_menu_button fa-solid fa-eye');
        expect(component).toContain('right_menu_button fa-solid fa-rotate-left');
        expect(component).toContain('right_menu_button fa-solid fa-trash');
        expect(component).toContain('createPortal');

        expect(styles).toContain('stylex.create');
        expect(styles).toContain('--SmartThemeBorderColor');
        expect(styles).toContain('--SmartThemeBlurTintColor');
    });

    test('workspace panels no longer export an imperative chat-backups mount', () => {
        const workspacePanels = readRepoFile('app/workspace-panels.tsx');

        expect(workspacePanels).not.toContain('mountChatBackupsBrowser');
        expect(workspacePanels).not.toContain('unmountChatBackupsBrowser');
    });

    test('legacy chat-backups stylesheet is retired', () => {
        const styleCss = readRepoFile('app/styles/workspace-effects.css');
        expect(styleCss).not.toContain('css/chat-backups.css');
        expect(styleCss).not.toContain('.chatBackupsList');

        expect(fs.existsSync(path.join(repoRoot, 'public', 'css', 'chat-backups.css'))).toBe(false);
    });
});
