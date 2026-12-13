import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = relativePath => fs.readFileSync(path.join(root, relativePath), 'utf8');

describe('F11 React-owned panel compatibility bridges', () => {
    test('uses native DOM visibility writes for the character shell compatibility nodes', () => {
        const source = read('app/lib/characters/character-lifecycle-service.js');

        expect(source).toContain('setLegacyCharacterShellVisibility');
        expect(source).not.toContain('$(\'#result_info\').toggle(');
        expect(source).not.toContain('$(\'#rm_button_selected_ch h2\').toggle(');
        expect(source).not.toContain('$(menu).css(');
        expect(source).not.toContain('$(menu).transition(');
    });

    test('uses native input events for the React character search bridge', () => {
        const source = read('app/lib/characters/library-runtime.js') + read('app/lib/characters/library-runtime-dom.js');
        const init = read('app/lib/characters/character-library-owner.js');

        expect(source).toContain('input.dispatchEvent(new globalObject.Event(\'input\', { bubbles: true }))');
        expect(source).not.toContain('$(\'#emberdesk-react-character-search\').val(normalizedQuery).trigger(\'input\')');
        expect(read('app/lib/characters/library-runtime.js')).not.toContain('$(\'#emberdesk-react-character-search\').val(\'\').trigger(\'input\')');
        expect(init).not.toContain('getElementById(\'character_search_bar\')');
        expect(init).not.toContain('getElementById(\'rm_button_search\')');
        expect(init).not.toContain('getElementById(\'form_character_search_form\')');
    });
});
