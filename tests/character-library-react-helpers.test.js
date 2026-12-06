import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from '@jest/globals';
import {
    CharacterLibraryFetchError,
    getCharacterLibraryFetchErrorData,
    hasCharacterLibraryPayloadChanged,
    parseCharacterLibraryFetchResponse,
    projectCharacterLibraryQueryAgainstDeletedAvatars,
} from '../public/scripts/character-library-query-helpers.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

function read(relativePath) {
    return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

describe('character library React panel scaffold', () => {
    test('ships a standalone React panel bundle with virtualized React-owned rows', () => {
        const packageSource = read('package.json');
        const viteSource = read('vite.config.ts');
        const panelSource = read('app/components/character-library/CharacterLibraryPanel.tsx');
        const toolbarSource = read('app/components/character-library/CharacterLibraryToolbar.tsx');
        const helperSource = read('app/lib/character-library-helpers.ts');
        const externalImportSource = read('app/components/character-library/ExternalImportDialog.tsx');
        const externalImportOwnerSource = read('app/components/workspace/WorkspaceCharacterExternalImportDialog.tsx');

        expect(packageSource).toContain('"@tanstack/react-virtual"');
        expect(viteSource).toContain("outDir: 'app/dist'");
        expect(externalImportSource).toContain('export function ExternalImportDialog(');
        expect(externalImportSource).not.toContain('mountExternalImportDialog');
        expect(externalImportOwnerSource).toContain('<ExternalImportDialog');
        expect(fs.existsSync(path.join(repoRoot, 'app/character-library-panel.tsx'))).toBe(false);
        const rightNavSource = read('app/components/right-nav/RightNavPanel.tsx');
        expect(rightNavSource).toContain('<WorkspaceCharacterLibraryPanel part="toolbar" />');
        expect(rightNavSource).toContain('<WorkspaceCharacterLibraryPanel part="list" />');
        expect(panelSource).toContain('import { useVirtualizer } from \'@tanstack/react-virtual\';');
        expect(panelSource).not.toContain('import { useQuery } from \'@tanstack/react-query\';');
        expect(panelSource).not.toContain('refetchOnMount');
        expect(panelSource).not.toContain('syncCharactersFromQuery');
        expect(panelSource).toContain(': state.pageEntities.length');
        expect(panelSource).toContain('getScrollElement: () => scrollElementRef.current');
        expect(toolbarSource).toContain('import { useForm } from \'@tanstack/react-form\';');
        expect(toolbarSource).toContain('characterLibraryToolbarSchema');
        expect(toolbarSource).toContain('getCharacterLibraryBulkSelectionShortText');
        expect(toolbarSource).toContain('toolbarForm.reset(nextDefaults);');
        expect(toolbarSource).toContain('bridge.applySearchQuery');
        expect(toolbarSource).toContain('bridge.applySortOption');
        expect(toolbarSource).toContain('disabled?: boolean;');
        expect(toolbarSource).toContain("className={`menu_button character-list-action${disabled ? ' disabled' : ''}");
        expect(toolbarSource).toContain('disabled={disabled}');
        expect(toolbarSource).toContain('aria-disabled={disabled}');
        expect(toolbarSource).toContain('character-library-bulk-selected-count paginationjs-nav');
        expect(toolbarSource).toContain('<output');
        expect(toolbarSource).toContain('aria-label={bulkSelectedLabel}');
        expect(toolbarSource).toContain('disabled={state.bulkSelectedCount === 0}');
        expect(toolbarSource).toContain('character-library-toolbar-filters');
        expect(helperSource).toContain('export const characterLibraryToolbarSchema = z.object(');
        expect(helperSource).toContain('export function getCharacterLibraryBulkSelectionShortText(');
        // The counter follows the UI locale through the i18n bridge, not the
        // browser locale, so a Chinese UI never shows an English counter.
        expect(helperSource).toContain("translate('${0} sel')");
        expect(helperSource).not.toContain('navigator?.language');
    });

    test('keeps bogus-folder back block additive to virtualized character rows', () => {
        const panelSource = read('app/components/character-library/CharacterLibraryPanel.tsx');

        expect(panelSource).toContain('const showVirtualRows = !state.renderPlan.showEmptyBlock;');
        expect(panelSource).not.toContain('const showVirtualRows = !state.renderPlan.includeBackBlock && !state.renderPlan.showEmptyBlock;');
        expect(panelSource).toContain('CharacterLibraryBackBlock');
        expect(panelSource).toContain('CharacterLibraryCharacterRow');
        expect(panelSource).toContain('const entity = state.pageEntities[item.index];');
    });

    test('bridges the legacy workspace shell into the SPA character-library panel', () => {
        const scriptSource = read('public/script.js');
        const listStateSource = read('public/scripts/character-list-state.js');
        const entrySource = read('app/compat/workspace-panels-entry.ts');

        expect(scriptSource).toContain('globalThis.__emberDeskCharacterLibraryPanelBridge');
        expect(scriptSource).not.toContain('/react/login/assets/character-library-panel.js');
        expect(entrySource).not.toContain('character-library-panel');
        expect(scriptSource).toContain('openExternalCharacterImport: openCharacterLibraryExternalImportDialog');
        expect(scriptSource).toContain('externalImport: characterLibraryExternalImport');
        expect(scriptSource).toContain('const characterLibraryToolbarState = {');
        expect(scriptSource).toContain('updateCharacterLibraryToolbarStateOwner({ searchQuery });');
        expect(scriptSource).toContain('updateCharacterLibraryToolbarStateOwner({ sortValue: getSelectedCharacterLibrarySortValue() });');
        expect(scriptSource).toContain('void syncReactCharacterLibraryToolbarState();');
        expect(scriptSource).toContain('parseList: parseCharacterLibraryFetchResponse');
        expect(scriptSource).toContain('createCharacterListLifecycle(');
        expect(listStateSource).toContain('getCharacterLibraryFetchErrorData(error)');
        expect(listStateSource).toContain('hasCharacterLibraryPayloadChanged(characters, normalizedCharacters)');
        expect(scriptSource).toContain('publishCharacterLibraryPanelProps(');
        expect(scriptSource).not.toContain('mountCharacterLibraryToolbar');
        expect(scriptSource).not.toContain('updateCharacterLibraryToolbar(');
        expect(scriptSource).toContain('applySearchQuery(searchQuery)');
        expect(scriptSource).toContain('applySortOption(sortValue)');
        expect(scriptSource).not.toContain('mountReactCharacterLibraryPanel');
        expect(scriptSource).not.toContain('mountReactCharacterLibraryToolbar');
        expect(scriptSource).toContain('renderCharacterListPageReact');
        expect(scriptSource).not.toContain('openGroupById');
        expect(scriptSource).toContain('chooseBogusFolder(null, String(id));');
        expect(scriptSource).toContain("chooseBogusFolder(null, 'back');");
        expect(scriptSource).not.toContain("chooseBogusFolder($('#rm_print_characters_block'), 'back');");
        expect(scriptSource).not.toContain("document.getElementById('BogusFolderBack')?.click()");
        expect(scriptSource).not.toContain('createEntityElement(entity)');
    });

    test('preserves structured /api/characters/all overflow errors for the legacy popup path', async () => {
        const response = {
            ok: false,
            status: 413,
            statusText: 'Payload Too Large',
            json: async () => ({ overflow: true }),
        };

        await expect(parseCharacterLibraryFetchResponse(response)).rejects.toMatchObject({
            name: 'CharacterLibraryFetchError',
            status: 413,
            data: { overflow: true },
        });

        const error = await parseCharacterLibraryFetchResponse(response).catch(caughtError => caughtError);

        expect(error).toBeInstanceOf(CharacterLibraryFetchError);
        expect(getCharacterLibraryFetchErrorData(error)).toEqual({ overflow: true });
    });

    test('detects changed character payload fields outside the row summary fingerprint', () => {
        const currentCharacters = [{
            avatar: 'alpha.png',
            name: 'Alpha',
            chat: 'Alpha - chat',
            fav: false,
            tags: ['old'],
        }];
        const nextCharacters = [{
            avatar: 'alpha.png',
            name: 'Alpha',
            chat: 'Alpha - chat',
            fav: false,
            tags: ['new'],
        }];

        expect(hasCharacterLibraryPayloadChanged(currentCharacters, nextCharacters)).toBe(true);
        expect(hasCharacterLibraryPayloadChanged(nextCharacters, structuredClone(nextCharacters))).toBe(false);
    });

    test('suppresses deleted avatars from stale query payloads until the server snapshot catches up', () => {
        const staleQueryPayload = [
            { avatar: 'alpha.png', name: 'Alpha' },
            { avatar: 'beta.png', name: 'Beta' },
        ];

        expect(projectCharacterLibraryQueryAgainstDeletedAvatars(staleQueryPayload, ['beta.png'])).toEqual({
            characters: [{ avatar: 'alpha.png', name: 'Alpha' }],
            pendingDeletedAvatars: ['beta.png'],
        });

        expect(projectCharacterLibraryQueryAgainstDeletedAvatars([
            { avatar: 'alpha.png', name: 'Alpha' },
        ], ['beta.png'])).toEqual({
            characters: [{ avatar: 'alpha.png', name: 'Alpha' }],
            pendingDeletedAvatars: [],
        });
    });
});
