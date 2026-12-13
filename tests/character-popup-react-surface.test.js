import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

function readRepoFile(relativePath) {
    return fs.readFileSync(path.join(projectRoot, relativePath), 'utf8');
}

describe('Advanced Definitions popup React surface', () => {
    const indexHtml = readRepoFile('app/components/workspace/WorkspaceHost.tsx');
    const popup = readRepoFile('app/components/character-popup/CharacterPopup.tsx');
    const entry = readRepoFile('app/components/workspace/workspace-entry.ts');

    test('popup shell stays in WorkspaceHost while inner markup is React-owned', () => {
        expect(indexHtml).toContain('id="character_popup"');
        const block = indexHtml.match(/<div id="character_popup"[^>]*>([\s\S]*?)<\/div>/)?.[0] ?? '';
        expect(block).toContain('className={mergeSx(\'flex-container flexFlowColumn flexNoGap\', characterShellStyles.popupShell).className}');
        expect(block).not.toContain('id="character_popup_ok"');
        expect(block).not.toContain('id="system_prompt_textarea"');
    });

    test('React component preserves all contract IDs', () => {
        const ids = [
            'character_popup_text', 'character_popup-button-h3', 'character_cross',
            'system_prompt_textarea', 'post_history_instructions_textarea',
            'creator_textarea', 'character_version_textarea',
            'creator_notes_textarea', 'tags_textarea',
            'scenario_div', 'scenario_pole',
            'depth_prompt_div', 'depth_prompt_prompt', 'depth_prompt_depth',
            'depth_prompt_role',
            'character_popup_ok',
        ];
        for (const id of ids) {
            expect(popup).toContain(`id="${id}"`);
        }
        // form= association with the character form is a live contract.
        expect(popup).toContain('form="form_create"');
        // editor_maximize uses data-for to locate its target textarea.
        expect(popup).toContain('<PromptField id="system_prompt_textarea"');
        expect(popup).toContain('data-for={id}');
        expect(popup).toContain('data-macros');
    });

    test('character popup is included in the initial workspace panel commit', () => {
        expect(indexHtml).toContain('<CharacterPopup {...panels.character} />');
        expect(entry).toContain('const { handleInput } = getCharacterAuthoringMirror();');
        expect(entry).toContain('character: { onFieldInput: handleInput }');
    });

    test('React wires close and save instead of native shell click listeners', () => {
        expect(popup).toMatch(/id="character_cross"[^\n]+onClick=\{onClose\}/);
        expect(popup).toMatch(/id="character_popup_ok"[^\n]+onClick=\{onConfirm\}/);
    });
});
