import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

function readRepoFile(relativePath) {
    return fs.readFileSync(path.join(projectRoot, relativePath), 'utf8');
}

describe('select chat popup React surface', () => {
    test('history import is dispatched through React commands', () => {
        const component = readRepoFile('app/components/select-chat/SelectChatPopup.tsx');
        expect(component).toContain('onImportFile');
        expect(component).toContain('onClick={() => importInput.current?.click()}');
        expect(readRepoFile('app/lib/chat/runtime/chat-history-commands.ts')).toContain('importFiles: importHistoryFiles');
    });
    test('React history close invokes the explicit close command', () => {
        const component = readRepoFile('app/components/select-chat/SelectChatPopup.tsx');
        expect(component).toContain('onClick={onClose}');
        expect(runtime).toContain('onClose: () => command(\'close\')');
    });
    test('React history new chat invokes the explicit command', () => {
        expect(readRepoFile('app/components/select-chat/SelectChatPopup.tsx')).toContain('onClick={onNewChat}');
        expect(runtime).toContain('onNewChat: () => command(\'newChat\')');
    });
    const indexHtml = readRepoFile('app/components/workspace/WorkspaceHost.tsx');
    const popup = readRepoFile('app/components/select-chat/SelectChatPopup.tsx');
    const script = [readRepoFile('app/lib/chat/history-runtime.ts'), readRepoFile('app/lib/chat/session-runtime.ts')].join('\n');
    const runtime = readRepoFile('app/lib/chat/history-ops.ts');
    const selectChatPopupHost = readRepoFile('app/components/workspace/WorkspaceHostSelectChatPopup.tsx');
    const sessionShellState = readRepoFile('app/lib/chat/session-runtime-shell-state.ts');

    test('popup shells stay in index.html while inner markup is React-owned', () => {
        expect(selectChatPopupHost).toContain('id="shadow_select_chat_popup"');
        expect(selectChatPopupHost).toContain('id="select_chat_popup"');
        expect(indexHtml).not.toContain('id="select_chat_div"');
        expect(indexHtml).not.toContain('id="chat_import_button"');
    });

    test('React component preserves contract IDs', () => {
        const ids = [
            'select_chat_import', 'form_import_chat', 'chat_import_file',
            'chat_import_file_type', 'chat_import_avatar_url',
            'chat_import_character_name', 'selectChatPopupHeaderText',
            'ChatHistoryCharName', 'newChatFromManageScreenButton',
            'chat_import_button', 'select_chat_search', 'select_chat_cross',
            'select_chat_div',
        ];
        for (const id of ids) {
            expect(popup).toContain(`id="${id}"`);
        }
    });

    test('history rows dispatch React bridge actions directly when supplied', () => {
        const list = readRepoFile('app/components/select-chat/SelectChatList.tsx');
        for (const action of ['openChat', 'renameChat', 'exportChat', 'deleteChat']) {
            expect(list).toContain(`bridge.${action}?.`);
        }
    });

    test('the mounted history bridge invokes explicit row commands', () => {
        const commands = readRepoFile('app/lib/chat/runtime/chat-history-commands.ts');
        expect(commands).toContain('export function createChatHistoryCommands');
        for (const action of ['openChat', 'renameChat', 'exportChat', 'deleteChat']) {
            expect(runtime).toContain(`command('${action}'`);
        }
    });

    test('history highlights are committed by the React list after rows render', () => {
        const list = readRepoFile('app/components/select-chat/SelectChatList.tsx');
        expect(list).toContain('useLayoutEffect');
        expect(list).toContain('bridge.highlightRow');
        expect(list).toContain('state.highlightNames');
        expect(script).not.toContain('$(\'#select_chat_div .select_chat_block_wrapper\')');
    });

    test('mounted history rows subscribe to the typed history snapshot', () => {
        const list = readRepoFile('app/components/select-chat/SelectChatList.tsx');
        const component = readRepoFile('app/components/select-chat/SelectChatPopup.tsx');
        expect(list).toContain('useSyncExternalStore(controller.subscribe, controller.getSnapshot)');
        expect(component).toContain('<LiveSelectChatList');
        expect(component).toMatch(/id="select_chat_div"[^>]*>[\s\S]*?<LiveSelectChatList[\s\S]*?<\/div>/);
        expect(readRepoFile('app/workspace-panels.tsx')).not.toContain('mountSelectChatList');
    });

    test('explicit command adapters preserve arguments', () => {
        const commands = stripTypeScriptTypes(readRepoFile('app/lib/workspace/interaction-commands.ts'));
        const adapter = runInNewContext(`(() => { ${commands.replaceAll('export function', 'function')}
            return { runHistoryRowCommand, installWorkspaceInteractionCommands };
        })()`);
        const calls = [];
        adapter.installWorkspaceInteractionCommands({
            runHistoryRowCommand: (_action, ...args) => calls.push(['delete', ...args]),

        });
        adapter.runHistoryRowCommand('deleteChat', 'a', { fromSlashCommand: true });

        expect(calls).toEqual([['delete', 'a', { fromSlashCommand: true }]]);
    });

    test('mounts the history popup during startup and wires its close button to the history command', () => {
        expect(selectChatPopupHost).toContain('<SelectChatPopup {...panels.history} />');
        expect(readRepoFile('app/components/workspace/workspace-entry.ts')).toContain('history: getWorkspaceHistoryProps()');
        expect(script).not.toContain('function createWorkspaceHistoryProps()');
        const popup = readRepoFile('app/components/select-chat/SelectChatPopup.tsx');
        expect(popup).toMatch(/id="select_chat_cross"[^>]*onClick=\{onClose\}/);
        expect(script).toContain('command: dispatchHistoryRowCommand');
        expect(readRepoFile('app/lib/chat/history-ops.ts')).toContain('onClose: () => command(\'close\')');
    });

    test('React list replicates the past_chat_template row contract', () => {
        const list = readRepoFile('app/components/select-chat/SelectChatList.tsx');
        for (const cls of [
            'select_chat_block_wrapper', 'select_chat_block', 'select_chat_block_filename',
            'select_chat_block_mes', 'chat_file_size', 'chat_messages_num',
            'chat_messages_date', 'select_chat_actions', 'renameChatButton',
            'exportRawChatButton', 'exportChatButton', 'PastChat_cross',
        ]) {
            expect(list).toContain(cls);
        }
        // Row + delete button both carry the file_name attribute contract.
        expect(list.match(/file_name/g)?.length).toBeGreaterThanOrEqual(2);
        expect(list).toContain('highlight: \'true\'');
        // Empty states: no chats vs no search matches + clear-search action.
        expect(list).toContain('No saved chats yet.');
        expect(list).toContain('No chats match your search.');
        expect(list).toContain('Clear search');
    });

    test('displayChats is data/sort only; React owns #select_chat_div rows', () => {
        const service = readRepoFile('app/lib/chat/chat-ops-history.ts');
        const displayChatsBody = service.match(/export async function displayChats[\s\S]*?\n}/)?.[0] ?? '';
        expect(displayChatsBody).toContain('displayHistoryCompat');
        expect(displayChatsBody).not.toContain('$(\'#past_chat_template');
        expect(displayChatsBody).not.toContain('$(\'#select_chat_div\').append');
        // Stale responses must not overwrite newer searches.
        expect(readRepoFile('app/lib/history-panel-service.ts')).toContain('current !== generation');
        // The shell owns only data commands; declarative React owns the rows.
        expect(sessionShellState).toMatch(/displayHistoryCompat: \(\.\.\.args\b[^)]*\) => pastChatsPresenter\.displayHistoryCompat\(\.\.\.args\)/);
        expect(script).not.toContain('renderSelectChatListReact:');
        expect(script).not.toContain('mountSelectChatList');
    });

    test('React owns history presentation and native row fallback is removed', () => {
        const handlers = script;
        expect(indexHtml).not.toContain('id="past_chat_template"');
        expect(popup).toContain('createSelectChatPresentation(');
        expect(readRepoFile('app/lib/chat/runtime/chat-history-commands.ts')).toMatch(/await displayPastChats\(\);[\s\S]*?openHistory\(\)/);


        expect(script).toMatch(/openHistory: \(\) => getHistoryPanelRuntime\(\)\.presentation\(\)\?\.open\??\.\(\)/);
        expect(script).not.toContain('registerSelectChatPresentation');
        expect(script).not.toContain('focusSelectChatSearch');
        expect(runtime).toContain('controller.endSession()');
        for (const selector of ['.PastChat_cross', '.select_chat_block', '.renameChatButton', '.exportChatButton, .exportRawChatButton']) {
            expect(handlers).not.toContain(`delegate('click', '${selector}'`);
        }
        expect(script).not.toContain('document.getElementById(\'select_chat_search\')?.focus()');
        expect(script).not.toContain('getElementById(\'shadow_select_chat_popup\')?.addEventListener(\'close\'');
        expect(handlers).not.toContain('getElementById(\'shadow_select_chat_popup\').addEventListener');
        const displayPastChatsBody = script.match(/export async function displayPastChats[\s\S]*?\n}/)?.[0] ?? '';
        expect(displayPastChatsBody).not.toContain('$(\'#select_chat_div\').empty()');
    });
});
