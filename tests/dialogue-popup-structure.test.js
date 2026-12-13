import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from '@jest/globals';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

function read(relativePath) {
    return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

describe('legacy dialogue popup structure', () => {
    test('the bootstrapped typed controller is the only dialogue result owner', () => {
        const script = read('app/compat/workspace-dialogue.ts');
        expect(script).toContain('const controller = createDialogueController()');
        expect(script).not.toContain('dialogueResolve');
        expect(script).toContain('controller,');
    });
    test('bulk deletion uses the typed selection rather than a second shell index', () => {
        const controls = read('app/components/dialogue-popups/DialoguePopups.tsx');
        expect(controls).toContain('controller.confirm(deletingLabel(), deleteFrom)');
        const entry = read('app/components/workspace/workspace-entry.ts');
        const chat = read('app/lib/chat/chat-ops-history.js');
        expect(entry).toContain('createWorkspaceBulkDeleteProps(deleteMessagesFrom, requestComposerFocus)');
        expect(chat).toMatch(/export async function deleteMessagesFrom\(index\)\s*\{\s*return getChatMessageCommands\(\)\.deleteFrom\(index\);/);
        expect(read('app/lib/chat/chat-ops-service.js')).toContain("export { deleteMessagesFrom } from './chat-ops-history.js';");
    });
    test('dialogue controls accept direct React command callbacks', () => {
        const source = read('app/components/dialogue-popups/DialoguePopups.tsx');
        expect(source).toContain('commands?.confirmDialoguePopup');
        expect(source).toContain('commands?.cancelDialoguePopup');
        expect(read('app/compat/workspace-dialogue.ts')).toContain('runDialoguePopupCommand');
        expect(read('app/components/workspace/WorkspaceHostDialoguePopup.tsx')).toContain('<DialoguePopupControls commands={panels.dialogue.commands}');
    });
    test('confirmation popup buttons are React-owned contract buttons bound by ID', () => {
        const source = read('app/components/dialogue-popups/DialoguePopups.tsx');

        expect(source).toMatch(/<ContractButton[^>]*id="dialogue_popup_ok"[^>]*className="menu_button"[^>]*label="Delete"[^>]*labelClassName="dialogue-popup-btn-label"[^>]*data-result="1"[^>]*\/>/);
        expect(source).toMatch(/<ContractButton[^>]*id="dialogue_popup_cancel"[^>]*className="menu_button"[^>]*label="Cancel"[^>]*data-result="0"[^>]*\/>/);
        expect(source).toMatch(/<ContractButton[^\n]*id="dialogue_del_mes_ok"[^\n]*className="menu_button"[^\n]*label="Delete"[^\n]*disabled=\{state.selected === null \|\| state.busy\}[^\n]*\/>/);
        expect(source).toMatch(/<ContractButton[^>]*id="dialogue_del_mes_cancel"[^>]*className="menu_button"[^>]*label="Cancel"[^>]*disabled=\{state.busy\}[^>]*\/>/);
    });

    test('popup shells retain their stable IDs while React owns bulk-delete visibility', () => {
        const index = read('app/components/workspace/WorkspaceHostDialoguePopup.tsx');
        const controls = read('app/components/dialogue-popups/DialoguePopups.tsx');

        expect(index).toContain('id="dialogue_popup_holder"');
        expect(index).toContain('id="dialogue_popup_text"');
        expect(read('app/components/dialogue-popups/DialoguePopups.tsx')).toContain('id="dialogue_popup_input"');
        expect(index).toContain('id="dialogue_popup_controls"');
        expect(controls).toContain('id="dialogue_del_mes"');
        expect(controls).toContain('hidden={!state.active}');
        expect(controls).toContain('aria-busy={state.busy || undefined}');
        expect(controls).not.toContain('composerNode.style.display');
        expect(index).not.toContain('id="dialogue_popup_ok" className="menu_button"');
        expect(index).not.toContain('id="dialogue_del_mes_ok"');
    });

    test('dialogue controls mount after their controller without native click handlers', () => {
        expect(read('app/components/workspace/workspace-entry.ts')).toContain('dialogue: createWorkspaceDialogueProps()');
        expect(read('app/compat/workspace-dialogue.ts')).toContain('input: { controller }');
        expect(read('app/components/workspace/workspace-entry.ts')).toContain('bulkDelete: createWorkspaceBulkDeleteProps(');
        expect(read('public/scripts/workspace-interaction-commands.js')).not.toContain('runDeleteMessageCommand');
        const host = read('app/components/workspace/WorkspaceHost.tsx');
        const dialogueHost = read('app/components/workspace/WorkspaceHostDialoguePopup.tsx');
        expect(dialogueHost).toContain('<DialoguePopupInput {...panels.dialogue.input} />');
        expect(dialogueHost).toContain('<DialoguePopupControls commands={panels.dialogue.commands} />');
        expect(host).toContain('<DialogueDelMesControls {...panels.bulkDelete}>');
    });
});
