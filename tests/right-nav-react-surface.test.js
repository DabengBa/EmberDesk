import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

function readRepoFile(relativePath) {
    return fs.readFileSync(path.join(projectRoot, relativePath), 'utf8');
}

describe('right navigation panel React surface', () => {
    const indexHtml = readRepoFile('app/components/workspace/WorkspaceHost.tsx');
    const panel = readRepoFile('app/components/right-nav/RightNavPanel.tsx');
    const script = readRepoFile('app/lib/characters/library-runtime.ts');
    const rossMods = readRepoFile('app/lib/dom/RossAscends-mods.ts');
    const bulkOverlay = readRepoFile('app/lib/characters/bulk-edit/BulkEditOverlay.ts');

    test('nav shell stays in WorkspaceHost while inner markup is React-owned', () => {
        expect(indexHtml).toContain('id="right-nav-panel"');
        const block = indexHtml.match(/<Stack as="nav" id="right-nav-panel"[^>]*>([\s\S]*?)<\/Stack>/)?.[0] ?? '';
        expect(block).toContain('drawerLegacyClass(\'right-nav-panel\', \'drawer-content fillRight\', drawerState)');
        expect(block).not.toContain('id="form_create"');
        expect(block).not.toContain('id="rm_print_characters_block"');
    });

    test('React component preserves contract IDs and data attributes', () => {
        const ids = [
            'rm_button_characters',
            'rm_PinAndTabs', 'right-nav-panel-tabs',
            'rm_button_selected_ch', 'temporary_chat_status', 'result_info',
            'result_info_text', 'result_info_total_tokens', 'result_info_permanent_tokens',
            'chartokenwarning', 'hideCharPanelAvatarButton',
            'rm_ch_create_block', 'form_create', 'character_name_pole',
            'avatar_div', 'avatar_load_preview',
            'rm_button_back', 'favorite_button', 'world_button', 'delete_button',
            'fav_checkbox', 'create_button', 'create_button_label',
            'char-management-dropdown',
            'export_button', 'dupe_button', 'tags_div', 'tagInput', 'tagList',
            'spoiler_free_desc', 'creator_notes_spoiler', 'creator_notes_empty',
            'creators_note_desc_hidden', 'descriptionWrapper', 'description_textarea',
            'firstMessageWrapper', 'firstmessage_textarea', 'hidden-divs',
            'character_json_data', 'avatar_url_pole', 'selected_chat_pole',
            'create_date_pole', 'last_mes_pole', 'character_world',
            'rm_character_import', 'form_import', 'character_import_file',
            'character_import_file_type', 'character_replace_file',
            'rm_characters_block', 'charListFixedTop', 'rm_print_characters_pagination',
            'rm_print_characters_block',
        ];
        for (const id of ids) {
            expect(panel).toContain(`id="${id}"`);
        }
        // data-for editor_maximize targets are live.
        expect(panel).toContain('data-for="description_textarea"');
        // Protected character-list selectors and grid toggle contracts.
        expect(panel).toContain('<WorkspaceCharacterLibraryPanel part="toolbar" />');
        expect(panel).toContain('<WorkspaceCharacterLibraryPanel part="list" />');
    });

    test('right navigation is included in the initial workspace panel commit', () => {
        const entry = readRepoFile('app/components/workspace/workspace-entry.ts');
        expect(indexHtml).toContain('<RightNavPanel {...panels.library} />');
        expect(entry).toContain('onNavigate: runCharacterNavigation');
    });

    test('React navigation and toolbar use the lifecycle command without native navigation listeners', () => {
        const toolbar = readRepoFile('app/components/character-library/CharacterLibraryToolbar.tsx');
        const domHandlers = script;
        const entry = readRepoFile('app/components/workspace/workspace-entry.ts');
        expect(domHandlers).not.toContain('getElementById(\'rm_button_selected_ch\')?.addEventListener');
        for (const [id, action] of [['selected_character_action', 'current'], ['rm_button_characters', 'characters'], ['rm_button_back', 'back']]) {
            expect(panel).toMatch(new RegExp(`id="${id}"[^\\n]*onClick=\\{\\(\\) => onNavigate\\('${action}'\\)\\}`));
            expect(domHandlers).not.toContain(`getElementById('${id}')?.addEventListener`);
        }
        expect(toolbar).toContain('onClick={bridge.onCreateCharacter}');
        expect(readRepoFile('app/lib/characters/library-toolbar-state.ts')).toContain('onCreateCharacter: () => ports.runCharacterNavigation(\'create\')');
        expect(entry).toContain('onNavigate: runCharacterNavigation');
    });

    test('RossAscends resolves mounted controls at init and uses the live drawer service', () => {
        const initIdx = rossMods.indexOf('export function initRossMods(');
        const captureIdx = rossMods.indexOf('SelectedCharacterTab = document.getElementById(\'rm_button_selected_ch\')');
        const bindIdx = rossMods.indexOf('document.getElementById(\'rm_ch_create_block\')?.addEventListener(\'input\'');
        expect(initIdx).toBeGreaterThan(-1);
        expect(captureIdx).toBeGreaterThan(initIdx);
        expect(bindIdx).toBeGreaterThan(initIdx);
        expect(rossMods).toContain('drawerService.initializePins({ mobile: isMobile(), width: window.innerWidth })');
        const entry = readRepoFile('app/components/workspace/workspace-entry.ts');
        const installIdx = entry.indexOf('installWorkspaceDrawerPorts({ storage: accountStorage, factory: createWorkspaceDrawerService });');
        expect(installIdx).toBeGreaterThan(-1);
        expect(installIdx).toBeLessThan(entry.indexOf('await installFrontendFrameRuntime()'));
        expect(readRepoFile('app/lib/workspace-startup-orchestrator.ts')).toContain('initRossMods({ ...drawerCommands, openWorkspaceShellPromptManager, openWorkspaceShellWorldInfo, drawerService: getInstalledWorkspaceDrawerService() })');
        const domain = readRepoFile('app/lib/workspace-drawer-domain.ts');
        expect(domain).toContain('const element = document.getElementById(id)');
        expect(domain).toContain('get pinned() { return element.classList.contains(\'pinnedOpen\'); }');
    });

    test('BulkEditOverlay resolves its container lazily', () => {
        expect(bulkOverlay).toContain('get container()');
        expect(bulkOverlay).not.toContain('this.container = document.getElementById');
    });
});
