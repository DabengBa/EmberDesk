import { describe, expect, test } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

// Helpers are TypeScript source; validate via compiled-free source contract + lightweight dynamic transpile is not available.
// Assert source contracts and re-implement pure expectations by reading exported function bodies presence.

describe('character library React row helpers', () => {
    test('exports pure row projection and selector builders', () => {
        const helperSource = fs.readFileSync(path.join(repoRoot, 'app/lib/character-library-row-helpers.ts'), 'utf8');
        const rowSource = fs.readFileSync(path.join(repoRoot, 'app/components/character-library/CharacterLibraryCharacterRow.tsx'), 'utf8');
        const panelSource = fs.readFileSync(path.join(repoRoot, 'app/components/character-library/CharacterLibraryPanel.tsx'), 'utf8');
        const styleSource = [
            'app/styles/character-contract.styles.ts',
            'app/styles/character-contract.character-list-styles.styles.ts',
        ].map(stylePath => fs.readFileSync(path.join(repoRoot, stylePath), 'utf8')).join('\n');

        expect(helperSource).toContain('export function buildCharacterRowClassName');
        expect(helperSource).toContain('export function buildCharacterRowDomId');
        expect(helperSource).toContain('export function projectCharacterEntityToRowModel');
        expect(helperSource).toContain('export function selectVisibleCharacterTags');
        expect(helperSource).toContain("character_select entity_block flex-container wide100p alignitemsflexstart");
        expect(helperSource).toContain('CharID');

        expect(rowSource).toContain('ch_fav');
        expect(rowSource).toContain('tags_inline');
        expect(rowSource).toContain('className="bulk_select_checkbox"');
        expect(rowSource).toContain('data-chid={String(model.id)}');
        expect(rowSource).toContain('{...{ chid: String(model.id) }}');
        expect(rowSource).toContain('character_selected');
        expect(rowSource).toContain('event.stopPropagation();');
        expect(rowSource).toContain('onSelect?.(model.id);');
        expect(rowSource).toContain('shouldPrintTag: tag => Boolean(tag.forceVisible)');
        expect(helperSource).toContain('forceVisible?: boolean;');

        expect(panelSource).toContain('CharacterLibraryCharacterRow');
        expect(panelSource).toContain('projectCharacterEntityToRowModel');
        expect(panelSource).toContain("entity.type === 'character' && entity.item");
        expect(panelSource).toContain('resolveTags: () => entity.tags ?? []');
        expect(styleSource).toMatch(/virtualRow:[\s\S]*?height: 'max-content'/);
        expect(styleSource).toMatch(/rowInlineTags:[\s\S]*?maxHeight: 'none'/);
    });

    test('keeps protected selector contract names available for retirement gate', () => {
        const rowSource = fs.readFileSync(path.join(repoRoot, 'app/components/character-library/CharacterLibraryCharacterRow.tsx'), 'utf8');
        for (const marker of [
            'character_select',
            'data-chid',
            'ch_fav',
            'tags_inline',
            'bulk_select_checkbox',
            'character_selected',
        ]) {
            expect(rowSource).toContain(marker);
        }
    });
});
