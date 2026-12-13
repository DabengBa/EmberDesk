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
        expect(viteSource).toContain('outDir: \'app/dist\'');
        expect(externalImportSource).toContain('export function ExternalImportDialog(');
        expect(externalImportSource).not.toContain('mountExternalImportDialog');
        expect(externalImportOwnerSource).toContain('<ExternalImportDialog');
        expect(fs.existsSync(path.join(repoRoot, 'app/character-library-panel.tsx'))).toBe(false);
        const rightNavSource = read('app/components/right-nav/RightNavPanel.tsx');
        expect(rightNavSource).toContain('<WorkspaceCharacterLibraryPanel part="toolbar" />');
        expect(rightNavSource).toContain('<WorkspaceCharacterLibraryPanel part="list" />');
        expect(panelSource).toContain('Virtualizer,');
        expect(panelSource).toContain('from \'@tanstack/react-virtual\';');
        expect(panelSource).toContain('new Virtualizer<HTMLElement, HTMLDivElement>');
        expect(panelSource).not.toContain('import { useQuery } from \'@tanstack/react-query\';');
        expect(panelSource).not.toContain('refetchOnMount');
        expect(panelSource).not.toContain('syncCharactersFromQuery');
        expect(panelSource).toContain('useCharacterLibraryRows(state.scrollElement, state.pageEntities.length, estimatedRowHeight)');
        expect(panelSource).toContain('getScrollElement: () => scrollElement');
        expect(toolbarSource).toContain('import { useForm } from \'@tanstack/react-form\';');
        expect(toolbarSource).toContain('characterLibraryToolbarSchema');
        expect(toolbarSource).toContain('getCharacterLibraryBulkSelectionShortText');
        expect(toolbarSource).toContain('toolbarForm.reset(nextDefaults);');
        expect(toolbarSource).toContain('bridge.applySearchQuery');
        expect(toolbarSource).toContain('bridge.applySortOption');
        expect(toolbarSource).toContain('disabled?: boolean;');
        expect(toolbarSource).toContain('className={`menu_button character-list-action${disabled ? \' disabled\' : \'\'}');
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
        expect(helperSource).toContain('translate(\'${0} sel\')');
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
        const librarySource = read('app/lib/characters/library-runtime.js');
        const bridgeSource = read('app/lib/characters/library-panel-bridge.js');
        const domSource = read('app/lib/characters/library-runtime-dom.js');
        const toolbarStateSource = read('app/lib/characters/library-toolbar-state.js');
        const listStateSource = read('public/scripts/character-list-state.js');
        const entrySource = read('app/compat/workspace-panels-entry.ts');

        expect(bridgeSource).toContain('globalObject.__emberDeskCharacterLibraryPanelBridge');
        expect(librarySource).toContain('globalObject: globalThis');
        expect(librarySource).not.toContain('/react/login/assets/character-library-panel.js');
        expect(entrySource).not.toContain('character-library-panel');
        expect(bridgeSource).toContain('openExternalCharacterImport: openExternalDialog');
        expect(librarySource).toContain('openExternalDialog: openCharacterLibraryExternalImportDialog');
        expect(domSource).toContain('externalImport: ports.externalImportPort.get()');
        expect(librarySource).toContain('get: () => characterLibraryExternalImport');
        expect(toolbarStateSource).toContain('const characterLibraryToolbarState = {');
        expect(domSource).toContain('ports.updateToolbarStateOwner({ searchQuery });');
        expect(librarySource).toContain('updateToolbarStateOwner: (...args) => updateCharacterLibraryToolbarStateOwner(...args)');
        expect(librarySource).toContain('updateCharacterLibraryToolbarStateOwner({ sortValue: getSelectedCharacterLibrarySortValue() });');
        expect(librarySource).toContain('void syncReactCharacterLibraryToolbarState();');
        expect(librarySource).toContain('parseList: parseCharacterLibraryFetchResponse');
        expect(librarySource).toContain('createCharacterListLifecycle(');
        expect(listStateSource).toContain('getCharacterLibraryFetchErrorData(error)');
        expect(listStateSource).toContain('hasPayloadChanged: hasCharacterLibraryPayloadChanged');
        expect(domSource).toContain('ports.publishPanelProps(');
        expect(librarySource).toContain('publishPanelProps: publishCharacterLibraryPanelProps');
        expect(librarySource).not.toContain('mountCharacterLibraryToolbar');
        expect(librarySource).not.toContain('updateCharacterLibraryToolbar(');
        expect(bridgeSource).toContain('applySearchQuery(searchQuery)');
        expect(bridgeSource).toContain('applySortOption(sortValue)');
        expect(librarySource).not.toContain('mountReactCharacterLibraryPanel');
        expect(librarySource).not.toContain('mountReactCharacterLibraryToolbar');
        expect(librarySource).toContain('renderPanel: publishCharacterLibraryState');
        expect(librarySource).not.toContain('openGroupById');
        expect(bridgeSource).toContain('chooseBogusFolderFn(null, String(id));');
        expect(bridgeSource).toContain('chooseBogusFolderFn(null, \'back\');');
        expect(librarySource).toContain('chooseBogusFolderFn: chooseBogusFolder');
        expect(librarySource).not.toContain('chooseBogusFolder($(\'#rm_print_characters_block\'), \'back\');');
        expect(librarySource).not.toContain('document.getElementById(\'BogusFolderBack\')?.click()');
        expect(librarySource).not.toContain('createEntityElement(entity)');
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
