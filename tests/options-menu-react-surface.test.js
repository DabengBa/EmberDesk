import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

function readRepoFile(relativePath) {
    return fs.readFileSync(path.join(projectRoot, relativePath), 'utf8');
}

describe('options menu + character context menu React surfaces', () => {
    test('bubbled button clicks do not immediately dismiss the opened menu without hover or focus', async () => {
        const { loadTsModule } = await import('./helpers/load-ts-module.mjs');
        const { createOptionsMenuController } = await loadTsModule('app/lib/history-panel-service.ts');
        const effects = [];
        const button = new EventTarget(), documentTarget = new EventTarget(), icon = new EventTarget();
        const menu = createOptionsMenuController({ show: () => effects.push('show'), hide: () => effects.push('hide'), focus: () => effects.push('focus') });
        menu.attach(button, documentTarget, () => false);
        button.dispatchEvent(new Event('click'));
        const bubbled = new Event('click');
        Object.defineProperty(bubbled, 'composedPath', { value: () => [icon, button, documentTarget] });
        documentTarget.dispatchEvent(bubbled);
        expect(menu.getSnapshot()).toBe(true);
        expect(effects).toEqual(['show']);
        documentTarget.dispatchEvent(new Event('click'));
        expect(menu.getSnapshot()).toBe(false);
        expect(effects).toEqual(['show', 'hide']);
    });
    test('menu controller owns outside and Escape events and removes listeners', async () => {
        const { loadTsModule } = await import('./helpers/load-ts-module.mjs');
        const { createOptionsMenuController } = await loadTsModule('app/lib/history-panel-service.ts');
        const effects = [];
        const button = new EventTarget();
        const documentTarget = new EventTarget();
        const menu = createOptionsMenuController({ show: () => effects.push('show'), hide: () => effects.push('hide'), focus: () => effects.push('focus') });
        const detach = menu.attach(button, documentTarget, () => false);
        button.dispatchEvent(new Event('click'));
        expect(menu.getSnapshot()).toBe(true);
        documentTarget.dispatchEvent(new Event('click'));
        expect(menu.getSnapshot()).toBe(false);
        button.dispatchEvent(new Event('click'));
        const escape = new Event('keydown');
        Object.defineProperty(escape, 'key', { value: 'Escape' });
        documentTarget.dispatchEvent(escape);
        expect(effects).toEqual(['show', 'hide', 'show', 'hide', 'focus']);
        detach();
        button.dispatchEvent(new Event('click'));
        expect(menu.getSnapshot()).toBe(false);
    });
    test('menu lifecycle has a typed command owner', async () => {
        const { loadTsModule } = await import('./helpers/load-ts-module.mjs');
        const { createOptionsMenuController } = await loadTsModule('app/lib/history-panel-service.ts');
        const effects = [];
        const menu = createOptionsMenuController({ show: () => effects.push('show'), hide: () => effects.push('hide'), focus: () => effects.push('focus') });
        menu.toggle();
        expect(menu.getSnapshot()).toBe(true);
        menu.close(true);
        expect(menu.getSnapshot()).toBe(false);
        expect(effects).toEqual(['show', 'hide', 'focus']);
        menu.close(true);
        expect(effects).toEqual(['show', 'hide', 'focus']);
    });
    const workspaceHost = readRepoFile('app/components/workspace/WorkspaceHost.tsx');
    const options = readRepoFile('app/components/options-menu/OptionsMenu.tsx');
    const ctxMenu = readRepoFile('app/components/context-menu/CharacterContextMenu.tsx');
    const script = [readRepoFile('app/lib/chat/history-runtime.js'), readRepoFile('app/lib/generation/runtime.js')].join('\n');

    test('the options portal owns visibility and the history command closes it through the same owner', () => {
        const block = workspaceHost.match(/<div id="options"[^>]*>([\s\S]*?)<\/div>/)?.[0] ?? '';
        const handlers = script;
        expect(block).toContain('id="options"');
        expect(block).toContain('style={{ display: "none" }}');
        expect(options).toContain('createOptionsMenuController(');
        expect(options).toContain("placement: 'top-start', modifiers: [{ name: 'offset', options: { offset: [0, 7] } }]");
        expect(handlers).not.toContain('document.getElementById(\'options\').style.display');
        expect(handlers).not.toContain('getOptionsMenuControllerFactory');
        expect(readRepoFile('public/scripts/chat-history-commands.js')).toContain('hideMenu: closeOptionsMenu');
    });

    test('options component preserves item IDs', () => {
        const ids = [
            'option_back_to_main',
            'option_start_new_chat', 'option_close_chat', 'option_select_chat', 'option_regenerate', 'option_continue', 'option_delete_mes',

        ];
        for (const id of ids) {
            expect(options).toContain(`id="${id}"`);
        }
        expect(options).not.toContain('id="attachFile"');
    });

    test('options use four ordered action blocks with compact warm styling', () => {
        const ids = ['option_regenerate', 'option_continue', 'option_start_new_chat', 'option_select_chat', 'option_close_chat', 'option_chat_memory', 'option_wire_log', 'option_delete_mes'];
        const positions = ids.map(id => options.indexOf(`id="${id}"`));
        expect(positions.every((position, index) => position >= 0 && (index === 0 || position > positions[index - 1]))).toBe(true);
        expect((options.match(/<hr \/>/g) ?? [])).toHaveLength(3);
        expect(options).toContain('strokeWidth={1.5}');
        expect(options).toContain('disabled={!canRegenerate}');
        expect(options).toContain('disabled={!canContinue}');
        const styles = readRepoFile('app/components/options-menu/options-menu.styles.ts');
        for (const value of ["'min(196px, calc(100dvw - 20px))'", "'10px'", "'5px'", "'blur(14px)'", "'7px'", "'15px'", '0.06', '65%']) {
            expect(styles).toContain(value);
        }
        expect(styles).toContain(':hover');
        expect(styles).toContain('inset 0 1px');
    });

    test('React options invoke explicit menu commands', () => {
        const handlers = script;
        expect(options).toContain('onCommand');
        expect(script).toContain('runOptionsMenuCommand');
        expect(readRepoFile('public/scripts/chat-history-commands.js')).toContain('async function runOptionsMenuCommand');
    });

    test('current-chat memory is a Wire Log peer with lazy panel lifecycle and chat-change cleanup', () => {
        const domHandlers = script;
        const historyService = readRepoFile('app/lib/history-panel-service.ts');
        expect(options).toContain('id="option_chat_memory"');
        expect(options.indexOf('id="option_chat_memory"')).toBeLessThan(options.indexOf('id="option_wire_log"'));
        expect(historyService).toContain('id === \'option_chat_memory\'');
        expect(historyService).toContain('await ports.memory()');
        expect(readRepoFile('public/scripts/chat-history-commands.js')).toContain('memory: openChatMemoryPanel');
        expect(script).toContain('openChatMemoryPanel,');
        expect(script).toContain('eventSource.on(event_types.CHAT_CHANGED, closeChatMemoryPanel)');
        expect(script).toContain('await openChatMemory({');
        expect(script).toContain('onDraftDiscarded: () => toastr.warning(');
        expect(script).toContain('closeChatMemory()');
        expect(readRepoFile('app/components/workspace/WorkspaceHost.tsx')).toContain('<WorkspaceAuxiliaryPanels />');
        expect(readRepoFile('app/components/workspace/WorkspaceAuxiliaryPanels.tsx')).toContain('<ChatMemoryPanel bridge={panels.chatMemory.bridge}');
        expect(readRepoFile('app/workspace-panels.tsx')).not.toContain('export function mountChatMemoryPanel');
        expect(readRepoFile('app/workspace-panels.tsx')).not.toContain('export function unmountChatMemoryPanel');
    });

    test('regenerate availability is a React state projection with a shell sync point', () => {
        const domHandlers = script;
        expect(options).toContain('canRegenerate');
        expect(script).toContain('export function setOptionsMenuRegenerateAvailability');
        expect(script).toContain('export function canRegenerateLastReply');
        expect(script).toContain('export async function regenerateLastReply');
        // The React command supplies the live eligibility check and action to
        // the shared history command owner.
        expect(readRepoFile('public/scripts/chat-history-commands.js')).toContain('canRegenerate: canRegenerateLastReply');
        expect(readRepoFile('public/scripts/chat-history-commands.js')).toContain('regenerate: () => { void regenerateLastReply(); }');
        // Availability is synced every time the menu opens.
        expect(readRepoFile('app/lib/generation/runtime-workspace.js')).toContain('setOptionsMenuRegenerateAvailability(canRegenerateLastReply())');
    });

    test('character context menu items are React-owned with shell preserved', () => {
        expect(workspaceHost).toContain('id="character_context_menu"');
        expect(workspaceHost).not.toContain('id="character_context_menu_favorite"');
        const ids = [
            'character_context_menu_favorite', 'character_context_menu_tag',
            'character_context_menu_duplicate',
            'character_context_menu_delete',
        ];
        for (const id of ids) {
            expect(ctxMenu).toContain(`id="${id}"`);
        }
    });

    test('branch-chat visibility is owned by the React options-menu state, not jQuery writes', () => {
        const chatBranch = readRepoFile('public/scripts/chat-branch.js');
        const panels = readRepoFile('app/workspace-panels.tsx');
        expect(chatBranch).toContain('from \'/react/login/workspace/options-menu-state.js\'');
        expect(chatBranch).not.toContain('requestWorkspaceSetOptionsMenuBranchVisibility');
        const owner = readRepoFile('app/components/options-menu/options-menu-state.ts');
        expect(owner).toContain('export function setOptionsMenuBranchVisibility');
        expect(panels).not.toContain('showBackToMain');
        expect(script).not.toContain('export function setOptionsMenuBranchVisibility');
        expect(script).not.toContain('setOptionsMenuBranchVisibility:');
        // Menu keeps the item mounted and toggles via React-driven style.
        expect(options).toContain('subscribeOptionsMenuBranchVisibility');
        expect(options).toContain('useSyncExternalStore');
        expect(options).toContain('display: \'none\'');
    });

    test('destructive action is marked and Escape closes the menu', () => {
        expect(options).toContain('options-menu-danger');
        const service = readRepoFile('app/lib/history-panel-service.ts');
        expect(service).toContain('keyEvent.key === \'Escape\' && !keyEvent.isComposing');
    });

    test('both menus are included in the initial workspace panel commit', () => {
        expect(workspaceHost).toContain('{panels && <CharacterContextMenu />}');
        expect(workspaceHost).toContain('{panels && <WorkspaceOptionsMenu {...panels.options} />}');
        const entry = readRepoFile('app/components/workspace/workspace-entry.ts');
        expect(entry).toContain('onCommand: runOptionsMenuCommand');
        expect(entry).toContain('canRegenerate: canRegenerateLastReply()');
        expect(entry).toContain('canContinue: canContinueLastReply()');
        expect(script).not.toContain('optionsMenuCommands:');
        expect(script).not.toContain('onCommand: runOptionsMenuCommand');
    });
});
