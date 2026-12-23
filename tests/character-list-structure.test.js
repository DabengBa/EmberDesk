import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

function read(relativePath) {
    return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

function extractFunctionSource(source, functionName) {
    const declaration = source.indexOf(`function ${functionName}(`);
    const functionStart = declaration >= 0 ? declaration : Math.max(
        source.indexOf(`const ${functionName} =`),
    );
    expect(functionStart).toBeGreaterThanOrEqual(0);

    let bodyStart = -1;
    let parenDepth = 0;
    for (let i = functionStart; i < source.length; i++) {
        if (source[i] === '(') parenDepth++;
        if (source[i] === ')') parenDepth--;
        if (source[i] === '{' && parenDepth === 0) {
            bodyStart = i;
            break;
        }
    }
    expect(bodyStart).toBeGreaterThanOrEqual(0);

    let depth = 0;
    for (let i = bodyStart; i < source.length; i++) {
        if (source[i] === '{') depth++;
        if (source[i] === '}') depth--;
        if (depth === 0) {
            return source.slice(functionStart, i + 1);
        }
    }

    throw new Error(`Could not extract function source for ${functionName}`);
}

function expectElementWithId(source, id) {
    const escapedId = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    expect(source).toMatch(new RegExp(`<[a-z][^>]*\\bid="${escapedId}"[^>]*>`, 'i'));
}

describe('character list structure', () => {
    test('keeps the character library panel skeleton stable', () => {
        const indexHtml = read('app/components/workspace/WorkspaceHost.tsx');
        const rightNavSource = read('app/components/right-nav/RightNavPanel.tsx');

        [
            'id="rm_characters_block"',
            'id="charListFixedTop"',
            'id="rm_button_characters"',
            '<WorkspaceCharacterLibraryPanel part="toolbar" />',
            'rm_tag_filter',
            'rm_tag_bogus_drilldown',
            'id="rm_print_characters_pagination"',
            'id="rm_print_characters_block"',
        ].forEach(marker => expect(rightNavSource).toContain(marker));

        // Legacy drawer icon is retired; React shell chrome owns the Character Library nav entry.
        expect(indexHtml).not.toContain('id="rightNavDrawerIcon"');
        expect(indexHtml).toContain('id="rightNavHolder"');
        expect(rightNavSource).toMatch(/id="rm_button_characters"[^>]*\blabel="Characters"/);
        expect(rightNavSource).toMatch(/id="rm_button_characters"[^>]*\btabIndex=\{0\}/);

        const toolbarSource = read('app/components/character-library/CharacterLibraryToolbar.tsx');
        for (const marker of [
            'id="emberdesk-react-character-search"',
            'id="emberdesk-react-character-sort"',
            'command="bulk-toggle"',
            'command="bulk-select-all"',
            'command="bulk-delete"',
            'id="rm_buttons_container"',
            'title="Create New Character"',
            'title="Import Character from File"',
            'title="Import content from external URL"',
            'title="Bulk edit characters"',
            'title="Bulk select all characters"',
            'title="Bulk delete characters"',
        ]) {
            expect(toolbarSource).toContain(marker);
        }

        [
            'rm_characters_block',
            'charListFixedTop',
            'rm_print_characters_pagination',
            'rm_print_characters_block',
        ].forEach(id => expectElementWithId(rightNavSource, id));
    });

    test('does not reintroduce retired group or folder actionable filters', () => {
        const tagsSource = read('app/lib/tags/index.ts') + read('app/lib/tags/filters.ts');

        expect(tagsSource).not.toContain('ACTIONABLE_TAGS.FOLDER');
        expect(tagsSource).not.toContain('FILTER_TYPES.FOLDER');
        expect(tagsSource).not.toContain('ACTIONABLE_TAGS.GROUP');
        expect(tagsSource).not.toContain('FILTER_TYPES.GROUP');
    });

    test('keeps character tag filter chips React-owned with legacy command bridges', () => {
        const tagsSource = read('app/lib/tags/index.ts') + read('app/lib/tags/filters.ts');
        const librarySource = read('app/lib/characters/library-runtime.ts');
        const toolbarSource = read('app/components/character-library/CharacterLibraryToolbar.tsx');
        const rightNavSource = read('app/components/right-nav/RightNavPanel.tsx');

        // The static contract containers stay; React portals chips into them.
        expect(rightNavSource).toContain('data-react-tag-filters-owner="react"');
        const printTagFiltersSource = extractFunctionSource(tagsSource, 'printTagFilters');
        expect(printTagFiltersSource).toContain('removeMissingTagFilters()');
        expect(printTagFiltersSource).not.toContain('.empty()');

        // Snapshot + DOM-free commands exported for the bridge.
        expect(tagsSource).toContain('export function createCharacterTagFilterViewState(');
        expect(tagsSource).toContain('export function cycleCharacterTagFilterState(');
        expect(tagsSource).toContain('export function setCharacterTagFilterState(');
        expect(tagsSource).toContain('export function openCharacterTagManager(');
        expect(tagsSource).toContain('export function runCharacterTagFilterAction(');
        expect(tagsSource).toContain('determineTagFilterState(filterHelper, tag, true)');
        expect(tagsSource).toContain('getOpenBogusFolders()');
        expect(tagsSource).toContain('filterHelper.setFilterData(FILTER_TYPES.TAG, characterTagsService.filterState(');

        // Bridge routes React chip events back into the filter pipeline.
        const bridgeSource = read('app/lib/characters/library-toolbar-state.ts');
        expect(read('app/lib/characters/library-runtime-dom.ts')).toContain('tagFilters: ports.createCharacterTagFilterViewState(ports.entitiesFilter)');
        expect(bridgeSource).toContain('cycleTagFilterStateFn(String(tagId), entitiesFilterBridge)');
        expect(bridgeSource).toContain('setTagFilterStateFn(String(tagId)');
        expect(bridgeSource).toContain('clearAllFiltersFn(entitiesFilterBridge)');
        expect(bridgeSource).toContain('openCharacterTagManagerFn()');
        expect(bridgeSource).toContain('runTagFilterActionFn(String(tagId), entitiesFilterBridge)');
        expect(librarySource).toContain('cycleTagFilterStateFn: cycleCharacterTagFilterState');
        expect(librarySource).toContain('setTagFilterStateFn: setCharacterTagFilterState');
        expect(librarySource).toContain('clearAllFiltersFn: onClearAllFiltersClick');
        expect(librarySource).toContain('openCharacterTagManagerFn: openCharacterTagManager');
        expect(librarySource).toContain('runTagFilterActionFn: runCharacterTagFilterAction');

        // Toolbar renders chips into the contract containers and keeps
        // data-toggle-state/class semantics that legacy DOM readers rely on.
        expect(toolbarSource).toContain('querySelector(\'.rm_tag_filter\')');
        expect(toolbarSource).toContain('querySelector(\'.rm_tag_bogus_drilldown\')');
        expect(toolbarSource).toContain('data-toggle-state={chip.filterState ?? undefined}');
        expect(toolbarSource).toContain('tag_remove');
        expect(toolbarSource).toContain('character-tag-filter-picker');
        expect(toolbarSource).toContain('bridge.setTagFilter?.(tag.id');
        expect(toolbarSource).toContain('bridge.clearTagFilter?.(chip.id)');
        expect(toolbarSource).toContain('bridge.clearAllTagFilters?.()');
        expect(toolbarSource).toContain('bridge.openTagManager?.()');
        expect(toolbarSource).toContain('bridge.runTagFilterAction?.(chip.id)');
        expect(toolbarSource).toContain('hasActiveTagFilters');
    });

    test('keeps character-detail management actions bridged through the legacy dropdown host', () => {
        const authoringSource = read('app/lib/characters/authoring-runtime.ts') + read('app/lib/characters/authoring-react-commands.ts');
        const workspacePanelsSource = read('app/components/authoring/AuthoringWorkspacePanel.tsx') + read('app/components/authoring/AuthoringWorkspacePanelParts.tsx');
        const rightNavSource = read('app/components/right-nav/RightNavPanel.tsx');
        const commandsSource = read('app/lib/workspace/commands.ts');

        // Hidden select stays the compatibility host; React menu reads live options
        // (extension-injected entries included) and fires the same change event.
        expect(rightNavSource).toContain('id="char-management-dropdown"');
        expect(authoringSource).toContain('function getCharacterManagementDropdownActions()');
        expect(authoringSource).toContain('managementActions: getCharacterManagementDropdownActions()');
        expect(authoringSource).toContain('dropdown.dispatchEvent(new Event(\'change\', { bubbles: true }))');
        expect(commandsSource).toContain('runManagementAction?(payload: Record<string, unknown>): CommandResult;');
        expect(workspacePanelsSource).toContain('function AuthoringActionsMenu(');
        expect(workspacePanelsSource).toContain('commands?.runManagementAction?.(');
        expect(workspacePanelsSource).toContain('aria-haspopup="menu"');
        expect(workspacePanelsSource).toContain('role="menuitem"');
        expect(workspacePanelsSource).toMatch(/useHotkey\(\s*'Escape'/);
    });

    test('keeps generated character row selectors and active-state hooks stable', () => {
        const librarySource = read('app/lib/characters/library-runtime.ts');
        const rowSource = read('app/components/character-library/CharacterLibraryCharacterRow.tsx');
        const groupRowPath = path.join(repoRoot, 'app/components/character-library/CharacterLibraryGroupRow.tsx');
        expect(fs.existsSync(groupRowPath)).toBe(false);
        const folderRowSource = read('app/components/character-library/CharacterLibraryFolderRow.tsx');

        expect(rowSource).toContain('data-chid={String(model.id)}');
        expect(rowSource).toContain('{...{ chid: String(model.id) }}');
        expect(rowSource).toContain('id={buildCharacterRowDomId(model.id)}');
        expect(rowSource).toContain('ch_fav');
        expect(rowSource).toContain('tags tags_inline');
        expect(rowSource).toContain('event.stopPropagation();');
        // retired group row component
        // retired group row component
        expect(folderRowSource).toContain('className={className}');
        expect(folderRowSource).toContain('{...{ tagid: String(id) }}');
        const lifecycleSource = read('app/lib/characters/character-lifecycle-navigation.ts');
        const syncSource = extractFunctionSource(librarySource, 'syncReactCharacterLibraryToolbarState');
        const snapshotSource = extractFunctionSource(read('app/lib/characters/library-runtime-dom.ts'), 'createPanelStateSnapshot');
        expect(lifecycleSource).toContain('dataset.reactCharacterLibraryOwner === \'react\'');
        expect(lifecycleSource).toContain('void syncReactCharacterLibraryToolbarState();');
        expect(read('app/lib/characters/character-lifecycle-context.ts')).toContain('shell().syncReactCharacterLibraryToolbarState(...args)');
        expect(syncSource).toContain('createCharacterLibraryPanelStateSnapshot({');
        expect(syncSource).toContain('publishCharacterLibraryState(panelState)');
        expect(snapshotSource).toContain('activeCharacterId: ports.getActiveCharacterId()');
        expect(librarySource).toContain('getActiveCharacterId: () => this_chid');
        expect(lifecycleSource).toContain('querySelectorAll(\'.character_select\').forEach(row => row.classList.remove(\'is_active\'))');
        expect(lifecycleSource).toContain('document.getElementById(`CharID${chid}`)?.classList.add(\'is_active\')');

        const indexHtml = read('app/components/workspace/WorkspaceHost.tsx');
        expect(indexHtml).not.toContain('group_type_badge');
    });

    test('keeps character-library perf-only search measurement hook wired', () => {
        const librarySource = read('app/lib/characters/library-runtime.ts');
        const hookSource = extractFunctionSource(read('app/lib/characters/library-search-perf.ts'), 'measureCharacterSearchForPerf');
        const resetSource = extractFunctionSource(librarySource, 'resetCharacterLibraryPanelForPerf');

        expect(read('app/lib/workspace-perf-hooks.ts')).toMatch(/globalThis\.__emberDeskPerf = \{[\s\S]*measureCharacterSearchForPerf,[\s\S]*openCharacterLibraryForPerf: openWorkspaceShellCharacterLibrary,[\s\S]*resetCharacterLibraryPanelForPerf,[\s\S]*printCharacters,/);
        expect(hookSource).toContain('const timer = ports.timerFunctions.setTimeout(() => {');
        expect(hookSource).toContain('resolve(null);');
        expect(hookSource).toContain('pageLoaded: pageLoadedAt !== null');
        expect(hookSource).toContain('ports.entitiesFilter.setFilterData(ports.searchFilterType, normalizedQuery, true);');
        expect(hookSource).toContain('await ports.printCharacters(false);');
        expect(librarySource).toContain('searchFilterType: FILTER_TYPES.SEARCH');
        expect(hookSource).toContain('filterInputToBusyClearMs');
        expect(hookSource).toContain('filterInputToPageLoadedMs');
        expect(resetSource).toContain('clearCharacterLibraryPanelProps();');
    });

    test('removes retired autocomplete resize handling while retaining hotswap resizing', () => {
        const powerUserSource = read('app/lib/settings/power-user.ts');

        expect(powerUserSource).not.toContain('.autocomplete(');
        expect(powerUserSource).not.toContain('.ui-autocomplete-input');
        expect(powerUserSource).toContain('window.addEventListener(\'resize\', () => setHotswapsDebounced());');
    });

    test('keeps character-library runner samples aligned with measured repeats', () => {
        const runnerSource = read('scripts/interaction-performance-runner-capture.mjs') + read('scripts/interaction-performance-runner-library.js');
        const captureSource = extractFunctionSource(runnerSource, 'captureScenarioMeasurements');
        const branchMatch = /if \(isCharacterLibraryScenario\(scenarioName\)\) \{([\s\S]*?)\n {4}\} else \{/.exec(captureSource);

        expect(branchMatch).not.toBeNull();
        const characterLibraryBranch = branchMatch[1];
        expect(characterLibraryBranch).toContain('for (let index = 0; index < measuredRepeats; index++)');
        expect(characterLibraryBranch).toContain('normalizeSample(scenarioName, variant, sample, index + 1, measuredRepeats)');
        expect(characterLibraryBranch).not.toContain('normalizeSample(scenarioName, variant, sample, 1, 1)');
        expect(runnerSource).toContain('firstItem.classList.contains(\'is_active\')');
        expect(runnerSource).toContain('listElement.querySelectorAll(\'.character_select.is_active\')');
        expect(runnerSource).not.toContain('firstItem.addEventListener(\'click\'');
    });

    test('resets the first-interactive benchmark through the opened React-owned drawer', () => {
        const invokeSource = read('scripts/interaction-performance-runner-library.js');
        expect(invokeSource).toContain('return measureFirstRow(state)');

        expect(invokeSource).toContain('await perfHooks.openCharacterLibraryForPerf();');
        expect(invokeSource).toContain('document.querySelector(\'#top-settings-holder > #rightNavHolder > #right-nav-panel\')');
        expect(invokeSource).toContain('const characterLibraryDrawer = await showCharacterLibrary();');
        expect(invokeSource).toContain('listElement = characterLibraryDrawer.querySelector(\'#rm_print_characters_block\');');
        expect(invokeSource).toContain('rightPanel.classList.contains(\'openDrawer\')');
        expect(invokeSource).toContain('await perfHooks.resetCharacterLibraryPanelForPerf();');
        expect(invokeSource).toContain('const restorePromise = printCharactersBounded(true);');
        expect(invokeSource).toContain('const describeCharacterLibraryRenderState = () => describeLibrary(listElement)');
        expect(invokeSource).toContain('drawerHeight: Math.round(drawerRect.height)');
        expect(invokeSource).toContain('listHeight: Math.round(listRect.height)');
        expect(invokeSource).toContain('reactPanelMounted: Boolean(listElement.querySelector(\'.character-library-react-panel\'))');
        expect(invokeSource).toContain('listElement.querySelector(rowSelector), 10000');
        expect(invokeSource).toContain('Character Library first-interactive render state:');
        expect(invokeSource).not.toContain('const emptyFilterQuery');
        expect(invokeSource).not.toContain('listElement.replaceChildren();');
    });

    test('keeps empty, hidden, and tag-overflow list states wired to the character list', () => {
        const librarySource = read('app/lib/characters/library-runtime.ts');
        const publicationSource = read('app/lib/characters/character-list-publication.ts');
        const printCharactersSource = extractFunctionSource(publicationSource, 'printCharacters');
        const renderCharacterListPageSource = extractFunctionSource(publicationSource, 'renderCharacterListPageInternal');
        const rowHelperSource = read('app/lib/character-library-row-helpers.ts');
        const statusBlockSource = read('app/components/character-library/CharacterLibraryStatusBlocks.tsx');
        const renderStateSource = read('app/lib/characters/list-render-state.ts');

        expect(printCharactersSource).toContain('const entitySnapshot = createEntitySnapshot(getEntitiesList({ doFilter: true }));');
        expect(printCharactersSource).toContain('state.currentCharacterListEntitySnapshot = entitySnapshot;');
        expect(printCharactersSource).toContain('await renderCharacterListPageInternal(entitySnapshot, {');
        expect(renderCharacterListPageSource).toContain('getPageEntities(entitySnapshot, currentPage, pageSize)');
        expect(renderCharacterListPageSource).toContain('createPageRenderPlan({');
        expect(read('app/lib/characters/library-list-shell.ts')).toContain('currentCharacterListPageEntities: [],');
        expect(librarySource).toContain('renderPanel: publishCharacterLibraryState');
        expect(publicationSource).toContain('Character list container #rm_print_characters_block is missing.');
        expect(read('app/lib/characters/library-runtime-dom.ts')).toContain('ports.publishPanelProps(');
        expect(librarySource).toContain('publishPanelProps: publishCharacterLibraryPanelProps');
        expect(renderStateSource).toMatch(/const displayCount = pageEntities\.filter\(entity => entity\.type === 'character'\)\.length;/);
        expect(renderStateSource).toMatch(/const hiddenCount = totalCharacters - displayCount;/);
        expect(read('app/lib/characters/character-import-request.ts')).toContain('searchInput.dispatchEvent(ports.createInputEvent())');
        expect(read('app/lib/characters/import-export.ts')).toContain('new globalThis.Event(\'input\', { bubbles: true })');
        expect(read('app/lib/characters/library-toolbar-state.ts')).toContain('clearAllFiltersFn(entitiesFilterBridge)');
        expect(librarySource).toContain('clearAllFiltersFn: onClearAllFiltersClick');
        expect(statusBlockSource).toContain('empty_block_message');
        expect(statusBlockSource).toContain('menu_button clear_character_filters');
        expect(rowHelperSource).toContain('tagsDisplayLimit = 50');
        expect(rowHelperSource).toContain('let skipped = 0;');
        expect(rowHelperSource).toContain('return { visible, skipped };');
    });

    test('keeps character list controls readable on narrow screens', () => {
        const styleSource = [
            'app/styles/character-contract.character-shell-styles.styles.ts',
            'app/styles/character-contract.character-list-styles.styles.ts',
        ].map(stylePath => read(stylePath)).join('\n');

        expect(styleSource).toMatch(/buttonBar:\s*\{[\s\S]*display:\s*'grid'/);
        expect(styleSource).toMatch(/gridTemplateAreas:\s*\{[\s\S]*default:\s*'"?create sort"?/);
        expect(styleSource).toMatch(/createGroup:\s*\{[\s\S]*gridArea:\s*'create'/);
        expect(styleSource).toMatch(/sortGroup:\s*\{[\s\S]*gridArea:\s*'sort'/);
        expect(styleSource).toMatch(/viewGroup:\s*\{[\s\S]*gridArea:\s*'view'/);
        expect(styleSource).toMatch(/bulkGroup:\s*\{[\s\S]*gridArea:\s*'bulk'/);
        const actionLabelRule = styleSource.match(/actionLabel:\s*\{(?<body>[^}]+)\}/)?.groups?.body;
        expect(actionLabelRule).toContain('whiteSpace: \'nowrap\'');
        expect(actionLabelRule).not.toContain('textOverflow: \'ellipsis\'');
        expect(actionLabelRule).not.toContain('text-overflow: ellipsis');
        expect(styleSource).toMatch(/bulkSelectedCount:/);
        expect(styleSource).toMatch(/entityBadge:/);
        expect(styleSource).toMatch(/narrowScreen[\s\S]*gridTemplateColumns:\s*'minmax\(0,\s*1fr\)'/);
        expect(styleSource).toMatch(/gridTemplateAreas:[\s\S]*\[narrowScreen\][\s\S]*'create'[\s\S]*'sort'[\s\S]*'view'[\s\S]*'bulk'/);
    });

    test('keeps ordinary character type badges quiet', () => {
        const styleSource = read('app/styles/character-contract.character-list-styles.styles.ts');

        const characterBadgeRule = styleSource.match(/characterTypeBadge:\s*\{(?<body>[^}]+)\}/)?.groups?.body;

        expect(characterBadgeRule).toContain('display: \'none\'');
    });

    test('publishes the full filtered list without exposing the internal pagination state as controls', () => {
        const librarySource = read('app/lib/characters/library-runtime.ts');
        const publicationSource = read('app/lib/characters/character-list-publication.ts');
        const renderCharacterListPageSource = [
            extractFunctionSource(publicationSource, 'renderCharacterListPageInternal'),

        ].join('\n');
        expect(publicationSource).not.toContain('$(\'#rm_print_characters_pagination\').pagination(');
        expect(librarySource).not.toContain('$(\'#rm_print_characters_pagination\').pagination(');
        const snapshotSource = extractFunctionSource(read('app/lib/characters/library-runtime-dom.ts'), 'createPanelStateSnapshot');
        expect(renderCharacterListPageSource).toContain('const pageSize = getCharacterListCurrentPageSize();');
        expect(snapshotSource).toContain('enrichPageEntities(ports.currentSnapshot()?.entities ?? pageEntities)');
        expect(librarySource).toContain('currentSnapshot: () => shellState.currentCharacterListEntitySnapshot');
        expect(snapshotSource).not.toContain('pagination:');
        expect(renderCharacterListPageSource).toContain('state.saveCharactersPage = currentPage;');
        expect(read('app/lib/characters/library-toolbar-state.ts')).toContain('accountStorageBridge.setItem(\'Characters_PerPage\', String(nextSize));');
        expect(read('app/lib/characters/library-toolbar-state.ts')).toContain('void requestPage(1);');
        expect(librarySource).toContain('requestPage: requestCharacterListPage');
        expect(librarySource).not.toContain('updateCharacterListPaginationState');

    });

    test('keeps ordinary character delete on the incremental reconcile path with full-refresh fallback', () => {
        const librarySource = read('app/lib/characters/library-runtime.ts');
        const publicationSource = read('app/lib/characters/character-list-publication.ts');
        const printCharactersSource = extractFunctionSource(publicationSource, 'printCharacters');
        const removeCharacterFromUISource = extractFunctionSource(read('app/lib/characters/authoring-ops.ts'), 'removeCharacterFromUI');
        const reconcileSource = extractFunctionSource(publicationSource, 'reconcileCharacterListAfterDelete');

        expect(librarySource).toContain('createCharacterDeleteReconcilePlan');
        expect(librarySource).toContain('createCharacterBulkDeletePagePlan');
        expect(publicationSource).toContain('createDeleteReconcilePlan');
        expect(publicationSource).toContain('createBulkDeletePagePlan');
        expect(librarySource).not.toContain('syncCharacterListRowIdentity');
        expect(read('app/lib/characters/library-list-shell.ts')).toContain('isCharacterDeleteReconcileInProgress: false,');
        expect(read('app/lib/characters/library-list-shell.ts')).toContain('characterDeleteReconcileGeneration: 0,');
        expect(librarySource).not.toContain('suppressCharacterDeleteListReprintUntil');
        expect(librarySource).not.toContain('CHARACTER_DELETE_REPRINT_SUPPRESSION_MS');
        expect(printCharactersSource).toContain('const deleteReconcileGenerationAtStart = state.characterDeleteReconcileGeneration;');
        expect(librarySource).toContain('shouldSuppressCharacterDeleteListReprintState');
        expect(printCharactersSource).toContain('allowDuringCharacterDelete = false');
        expect(printCharactersSource).toMatch(/if \(shouldSuppressCharacterDeleteListReprint\(deleteReconcileGenerationAtStart, \{ allowDuringDelete: allowDuringCharacterDelete \}\)\) \{\s+return;\s+\}/);
        expect(printCharactersSource).toContain('deleteReconcileGeneration: deleteReconcileGenerationAtStart');
        expect(printCharactersSource).toContain('allowDuringDelete: allowDuringCharacterDelete');
        const lifecycleSource = read('app/lib/characters/character-lifecycle-deletion.ts');
        const deleteCharacterSource = extractFunctionSource(lifecycleSource, 'deleteCharacter');
        expect(deleteCharacterSource).toContain('deleteContext = null');
        expect(deleteCharacterSource.indexOf('state.isCharacterDeleteReconcileInProgress = true;')).toBeLessThan(deleteCharacterSource.indexOf('const closeChatResult = await closeCurrentChatForDelete();'));
        expect(deleteCharacterSource.indexOf('state.isCharacterDeleteReconcileInProgress = false;')).toBeGreaterThan(deleteCharacterSource.indexOf('await removeCharacterFromUI(deletedAvatars, { deleteContext });'));
        expect(removeCharacterFromUISource).toContain('const beforeSnapshot = ports.captureList();');
        expect(removeCharacterFromUISource).toContain('ports.cancelListRender();');
        expect(removeCharacterFromUISource).toContain('await ports.reconcile({ beforeSnapshot, deletedAvatars, deleteContext });');
        expect(reconcileSource).toContain('createDeleteReconcilePlan({');
        expect(reconcileSource).toContain('createBulkDeletePagePlan({');
        expect(reconcileSource).toContain('const isBulkDeleteContext = deleteContext?.source === \'bulk\';');
        expect(reconcileSource).toContain('const hasActiveFilter = Boolean(dependencies.entitiesFilter?.hasAnyFilter?.());');
        expect(reconcileSource).toContain('const isBulkEdit = listElement.classList.contains(\'bulk_select\');');
        expect(reconcileSource).toContain('isBulkEdit: isBulkEdit && !isBulkDeleteContext');
        expect(reconcileSource).toContain('state.currentCharacterListEntitySnapshot = afterSnapshot;');
        expect(reconcileSource).toContain('await renderCharacterListPageInternal(afterSnapshot, { requestedPage: plan.currentPage })');
        expect(reconcileSource).not.toContain('applyCharacterListPageRenderPlan');
        expect(reconcileSource).not.toContain('updateCharacterListPaginationState');
        const renderCharacterListPageSource = extractFunctionSource(publicationSource, 'renderCharacterListPageInternal');
        expect(renderCharacterListPageSource).toContain('await renderPanel(getPanelState({');
        expect(renderCharacterListPageSource).toContain('await emit();');
    });

    test('keeps temporary-chat warning integrated into character delete confirmation', () => {
        const sessionSource = read('app/lib/chat/session-runtime.ts');
        const authoringSource = read('app/lib/characters/authoring-react-commands.ts');
        const styleSource = read('app/styles/character-contract.character-shell-styles.styles.ts');
        const overlaySource = read('app/lib/characters/bulk-edit/BulkEditOverlay.ts');
        const cascadeDialogSource = read('app/lib/dialogs/world-cascade-dialog.ts');
        const zhCnLocale = read('public/locales/zh-cn.json');
        const lifecycleSource = read('app/lib/characters/character-lifecycle-deletion.ts');
        const rightNavSource = read('app/components/right-nav/RightNavPanel.tsx');
        const deleteCharacterSource = extractFunctionSource(lifecycleSource, 'deleteCharacter');
        const deleteDialogTitleSource = extractFunctionSource(lifecycleSource, 'getCharacterDeleteDialogTitle');
        const newAssistantChatSource = extractFunctionSource(sessionSource, 'newAssistantChat');

        expect(rightNavSource).toContain('id="temporary_chat_status"');
        expect(rightNavSource).toContain('translate(\'Temporary chat\')');
        expect(styleSource).toMatch(/temporaryChatStatus:/);
        expect(sessionSource).toContain('function setTemporaryChatStatus');
        expect(sessionSource).toContain('getElementById(\'temporary_chat_status\')');
        expect(newAssistantChatSource).toContain('setTemporaryChatStatus(true)');
        expect(newAssistantChatSource).not.toContain('openPermanentAssistantChat');
        expect(deleteCharacterSource).toContain('temporaryChatAcknowledged = false');
        expect(deleteCharacterSource).toContain('if (inTempChat && !temporaryChatAcknowledged)');
        expect(authoringSource).toContain('confirmCharacterDeletion,');
        expect(lifecycleSource).toContain('content += buildTemporaryChatDeleteWarningHtml();');
        expect(deleteDialogTitleSource).toContain('escapeHtml(characterName');
        expect(deleteDialogTitleSource).toContain('t`Delete character "${safeCharacterName}"?`');
        expect(lifecycleSource).toContain('const characterToDelete = state.characters[state.this_chid];');
        expect(lifecycleSource).toContain('const deleteDialogTitle = getCharacterDeleteDialogTitle(characterToDelete.name);');
        expect(lifecycleSource).toContain('showDeleteConfirmWithCascade(deleteDialogTitle, content)');
        expect(lifecycleSource).toMatch(/Popup\.show\.confirm\(deleteDialogTitle,\s*content,\s*\{[\s\S]*defaultResult: POPUP_RESULT\.NEGATIVE/);
        expect(lifecycleSource).toMatch(/deleteCharacter\(avatarToDelete,\s*\{[\s\S]*temporaryChatAcknowledged: inTempChat[\s\S]*deleteWorlds: dialogResult\.deleteWorlds/);
        expect(lifecycleSource).toMatch(/deleteCharacter\(avatarToDelete,\s*\{\s*deleteChats,\s*temporaryChatAcknowledged: inTempChat,\s*deleteWorlds: \[\],\s*\}\)/);
        expect(zhCnLocale).toContain('"Delete character \\"${0}\\"?": "删除角色「${0}」？"');

        expect(overlaySource).toContain('temporaryChatAcknowledged: inTempChat');
        expect(overlaySource).toContain('deleteContext: { source: \'bulk\', selectedCount: count }');
        expect(overlaySource).toContain('temporary chat — unsaved messages will be lost');

        const showWorldInfoCascadeDialogSource = extractFunctionSource(cascadeDialogSource, 'showWorldInfoCascadeDialog');
        expect(showWorldInfoCascadeDialogSource).toContain('defaultResult: POPUP_RESULT.NEGATIVE');
        expect(showWorldInfoCascadeDialogSource).toContain('cancelButton: t`Cancel`');
        expect(showWorldInfoCascadeDialogSource).toContain('classes: [\'popup-button-danger\']');
        expect(showWorldInfoCascadeDialogSource).toContain('btn.classList.add(\'popup-button-danger\');');
        expect(showWorldInfoCascadeDialogSource).toContain('popup.okButton.classList.add(\'popup-button-danger\');');

        const showDeleteConfirmWithCascadeSource = extractFunctionSource(cascadeDialogSource, 'showDeleteConfirmWithCascade');
        expect(showDeleteConfirmWithCascadeSource).toContain('defaultResult: POPUP_RESULT.NEGATIVE');
        expect(showDeleteConfirmWithCascadeSource).toContain('cancelButton: t`Cancel`');
        expect(showDeleteConfirmWithCascadeSource).toContain('classes: [\'popup-button-danger\']');
        expect(showDeleteConfirmWithCascadeSource).toContain('btn.classList.add(\'popup-button-danger\');');
        expect(showDeleteConfirmWithCascadeSource).toContain('popup.okButton.classList.add(\'popup-button-danger\');');
        expect(showDeleteConfirmWithCascadeSource).toContain('const chatCb = document.getElementById(\'del_char_checkbox\');');
        expect(showDeleteConfirmWithCascadeSource).toContain('if (chatCb instanceof HTMLInputElement) chatCb.checked = true;');
        expect(showDeleteConfirmWithCascadeSource).toContain('document.querySelectorAll<HTMLInputElement>(\'.world-cascade-checkbox\').forEach((cb) => { cb.checked = true; });');
    });

    test('keeps selected-character navigation safe when the current character was deleted', () => {
        const lifecycleSource = read('app/lib/characters/character-lifecycle-navigation.ts') + read('app/lib/characters/character-lifecycle-shell-state.ts');
        const selectSelectedCharacterSource = extractFunctionSource(lifecycleSource, 'select_selected_character');

        expect(selectSelectedCharacterSource).toMatch(/const character = (?:chid !== undefined \? )?state\.characters\[chid\](?: : undefined)?;/);
        expect(selectSelectedCharacterSource).toMatch(/if \(!character\) \{\s+if \(switchMenu\) \{\s+select_rm_characters\(\);\s+\}\s+return false;\s+\}/);
        expect(selectSelectedCharacterSource).toContain('syncCharacterForm(character)');
        const form = extractFunctionSource(lifecycleSource, 'syncCharacterForm');
        expect(form).toContain('document.getElementById(\'rm_button_selected_ch\')?.querySelectorAll(\':scope > h2\')');
        expect(form).toContain('heading.textContent = character.name ?? \'\';');
        expect(lifecycleSource).not.toContain('$(\'#rm_button_selected_ch\').children(\'h2\').text(characters[chid].name);');
        expect(read('app/lib/characters/character-lifecycle-workspace.ts')).toMatch(/if \(action === 'current' && state\.this_chid !== undefined && state\.characters\[state\.this_chid\]\) \{\s+state\.selected_button = 'character_edit';\s+select_selected_character\(state\.this_chid\);\s+\} else \{\s+state\.selected_button = 'characters';\s+select_rm_characters\(\);\s+\}/);
    });

    test('keeps the selected-character delete action directly discoverable and keyboard reachable', () => {
        const rightNavSource = read('app/components/right-nav/RightNavPanel.tsx');

        expect(rightNavSource).toMatch(/<button id="delete_button"[^>]*type="button"[^>]*className="[^"]*\bmenu_button\b[^"]*\bred_button\b[^"]*"[^>]*title="Delete Character"[^>]*aria-label="Delete Character"[^>]*data-i18n="\[title\]\[aria-label\]Delete Character"[^>]*><\/button>/);
        expect(rightNavSource).toContain('<option id="delete_from_dropdown" className={`red_button character-detail-edit-action');
        expect(rightNavSource).toContain('{translate(\'Delete Character\')}</option>');
    });

    test('keeps search feedback, grid labels, and bulk selection semantics wired', () => {
        const librarySource = read('app/lib/characters/library-runtime.ts');
        const overlaySource = read('app/lib/characters/bulk-edit/BulkEditOverlay.ts');
        const characterStyles = [
            'app/styles/character-contract.character-list-styles.styles.ts',
            'app/styles/character-contract.character-shell-styles.styles.ts',
        ].map(stylePath => read(stylePath)).join('\n');
        const stateSource = read('app/lib/characters/list-state.ts');
        const zhCnLocale = read('public/locales/zh-cn.json');
        const powerUserSource = read('app/lib/settings/power-user.ts');
        const rowSource = read('app/components/character-library/CharacterLibraryCharacterRow.tsx');

        const toolbarSource = read('app/components/character-library/CharacterLibraryToolbar.tsx');
        expect(toolbarSource).toContain('data-character-library-command="search-status"');
        expect(toolbarSource).toContain('translate(\'Filtering characters…\')');
        expect(toolbarSource).toContain('aria-live="polite"');
        expect(toolbarSource).toContain('id="character-library-bulk-selection-hint"');
        expect(toolbarSource).toContain('translate(\'Click character cards to select\')');
        expect(toolbarSource).toContain('title="Import content from external URL"');
        expect(toolbarSource).toContain('title="Bulk edit characters"');
        expect(toolbarSource).toContain('translate(\'Sort characters\')');
        expect(toolbarSource).toContain('data-character-library-command="bulk-selected-count"');
        expect(toolbarSource).toContain('command="bulk-toggle"');
        expect(read('app/lib/characters/library-toolbar-state.ts')).toContain('setAttribute(\'aria-busy\', \'true\')');
        expect(read('app/lib/characters/character-library-owner.ts')).toContain('setAttribute(\'aria-busy\', String(busy))');
        expect(read('app/lib/characters/character-library-owner.ts')).toContain('setBusy(false)');
        expect(librarySource).toContain('renderPanel: publishCharacterLibraryState');
        expect(librarySource).not.toContain('const desiredElementSet = new Set(desiredElements);');
        expect(powerUserSource).not.toContain('.autocomplete(');
        expect(rowSource).toContain('className="bulk_select_checkbox"');
        expect(rowSource).toContain('type="button"');
        expect(rowSource).toContain('aria-pressed={selected}');
        expect(rowSource).toContain('onBulkToggle?.(model.id, !selected)');
        expect(rowSource).toContain('checked={selected}');
        expect(rowSource).toContain('aria-checked={selected}');
        expect(read('app/lib/characters/library-toolbar-state.ts')).toMatch(/const pageCharacterIds(?::\s*number\[\])? = \(currentSnapshot\(\)\?\.entities \?\? currentEntities\(\)\)/);
        expect(read('app/lib/characters/library-toolbar-state.ts')).toMatch(/\.filter\(\(?entity(?::\s*[^)]+)?\)?\s*=>\s*entity\?\.type === 'character'\)/);
        expect(librarySource).toContain('currentEntities: () => shellState.currentCharacterListPageEntities');
        expect(librarySource).toContain('currentSnapshot: () => shellState.currentCharacterListEntitySnapshot');
        expect(librarySource).toContain('void syncReactCharacterLibraryToolbarState();');
        expect(librarySource).not.toContain('document.querySelectorAll(\'#rm_print_characters_block .character_select\')');
        expect(overlaySource).not.toContain('character.setAttribute(\'aria-selected\'');
        expect(overlaySource).not.toContain('character.setAttribute(\'aria-checked\'');
        expect(overlaySource).not.toContain('syncBulkSelectionDomState({');
        expect(overlaySource).toContain('this.state !== BulkEditOverlayState.select');
        expect(overlaySource).toContain('void requireCharacterLifecycleShellContext().syncReactCharacterLibraryToolbarState();');
        expect(overlaySource).toContain('t`Delete ${count} characters?`');
        expect(overlaySource).toContain('deleteContext: { source: \'bulk\', selectedCount: count }');
        expect(overlaySource).not.toContain('${t`Delete`} ${count} ${t`characters?`}');
        expect(characterStyles).toMatch(/overlaySelectedName:\s*\{[\s\S]*color:\s*'var\(--SmartThemeBodyColor\)'/);
        expect(stateSource).toContain('if (!selectedCount)');
        expect(stateSource).toContain('selectedCount.textContent = getBulkSelectionShortCountText(count);');
        expect(stateSource).toContain('selectedCount.setAttribute(\'aria-label\',');
        expect(stateSource).toContain('updateBulkDeleteButtonState(deleteButton, count > 0, fallbackFocusElement)');
        expect(stateSource).toContain('export function syncBulkSelectionDomState');
        expect(stateSource).toContain('character.setAttribute(\'aria-checked\', String(isSelected))');
        expect(stateSource).toContain('checkbox.setAttribute(\'aria-checked\', String(isSelected))');
        expect(characterStyles).toMatch(/searchStatus:/);
        expect(characterStyles).toMatch(/bulkSelectionHint:/);
        expect(characterStyles).toMatch(/rowSelected:/);
        expect(characterStyles).toMatch(/rowSelectedCheck:/);
        expect(zhCnLocale).toContain('"Character Toolbar URL": "URL"');
        expect(zhCnLocale).not.toContain('"Character Toolbar Group": "群"');
        expect(zhCnLocale).toContain('"Character Toolbar Bulk": "批"');
        expect(zhCnLocale).toContain('"Character Toolbar Sort": "排"');
        expect(zhCnLocale).toContain('"Delete ${0} characters?": "删除 ${0} 个角色？"');
        expect(zhCnLocale).toContain('"Filtering characters…": "正在筛选角色…"');
        expect(zhCnLocale).toContain('"Click character cards to select": "点击角色卡选择"');
    });

    test('keeps bulk selection mounted on generated character rows', () => {
        const bulkEditSource = read('app/lib/characters/bulk-edit/bulk-edit.ts');
        const enableBulkSelectSource = extractFunctionSource(bulkEditSource, 'enableBulkSelect');
        const disableBulkSelectSource = extractFunctionSource(bulkEditSource, 'disableBulkSelect');

        expect(enableBulkSelectSource).toContain('if (!isReactCharacterLibraryOwner())');
        expect(enableBulkSelectSource).toContain('document.createElement(\'input\')');
        expect(enableBulkSelectSource).toContain('checkbox.setAttribute(\'aria-label\', \'Select character for bulk edit\')');
        for (const attribute of ['role', 'aria-selected', 'aria-checked', 'aria-describedby']) {
            expect(enableBulkSelectSource).toContain(`el.setAttribute('${attribute}'`);
        }
        expect(enableBulkSelectSource).toContain('classList.add(\'bulk_select\')');
        expect(enableBulkSelectSource).toContain('document.removeEventListener(\'click\', guardBulkCheckboxClick)');
        expect(enableBulkSelectSource).toContain('document.addEventListener(\'click\', guardBulkCheckboxClick)');
        expect(bulkEditSource).toContain('if (is_bulk_edit) {');
        expect(bulkEditSource).toContain('overlay().onPageLoad();');

        expect(disableBulkSelectSource).toContain('document.querySelectorAll(\'.bulk_select_checkbox\')');
        expect(disableBulkSelectSource).toContain('[\'role\', \'aria-selected\', \'aria-checked\', \'aria-describedby\']');
        expect(disableBulkSelectSource).toContain('classList.remove(\'bulk_select\')');
        expect(disableBulkSelectSource).toContain('document.removeEventListener(\'click\', guardBulkCheckboxClick)');
    });

    test('keeps bulk destructive actions disabled until a selection exists', () => {
        const bulkEditSource = read('app/lib/characters/bulk-edit/bulk-edit.ts');
        const overlaySource = read('app/lib/characters/bulk-edit/BulkEditOverlay.ts');
        const toolbarSource = read('app/components/character-library/CharacterLibraryToolbar.tsx');
        const deleteButtonSource = extractFunctionSource(bulkEditSource, 'onDeleteButtonClick');
        const enableBulkEditSource = extractFunctionSource(bulkEditSource, 'enableBulkEdit');
        const disableBulkEditSource = extractFunctionSource(bulkEditSource, 'disableBulkEdit');

        expect(overlaySource).toContain('static bulkDeleteButtonSelector = \'[data-character-library-command="bulk-delete"]\'');
        expect(overlaySource).toContain('void requireCharacterLifecycleShellContext().syncReactCharacterLibraryToolbarState();');
        expect(toolbarSource).toContain('character-library-bulk-selected-count');
        expect(toolbarSource).toContain('disabled={state.bulkSelectedCount === 0}');
        expect(read('app/lib/characters/list-state.ts')).toContain('deleteButton.setAttribute(\'tabindex\', \'0\')');
        expect(enableBulkEditSource).toContain('overlay().updateSelectedCount(0)');
        expect(enableBulkEditSource).not.toContain('overlay().updateBulkActionStates(0)');
        expect(disableBulkEditSource).toContain('overlay().updateSelectedCount(0)');
        expect(disableBulkEditSource).not.toContain('overlay().updateBulkActionStates(0)');
        expect(deleteButtonSource).toContain('document.querySelector(\'[data-character-library-command="bulk-delete"]\')');
        expect(deleteButtonSource).toContain('return;');
        expect(deleteButtonSource).toContain('Reuse the overlay\'s delete flow; it also no-ops when selection is empty.');
    });
});
