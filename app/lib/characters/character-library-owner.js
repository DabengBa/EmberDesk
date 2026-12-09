export function installCharacterLibrarySearch({ document, debounce, applyFilter, scope = globalThis }) {
    const pendingSearch = debounce(query => {
        applyFilter(query);
        setBusy(false);
    });

    function setBusy(busy) {
        const input = document.getElementById('emberdesk-react-character-search');
        const status = document.querySelector?.('[data-character-library-command="search-status"]');
        input?.setAttribute('aria-busy', String(busy));
        if (status) status.hidden = !busy;
    }

    scope.__emberDeskCharacterLibrarySearchCommand = query => {
        const normalized = String(query ?? '');
        const state = scope.__emberDeskCharacterLibrarySearchState ??= {};
        if (state.query === normalized && !state.force) return;
        state.query = normalized;
        state.force = false;
        setBusy(true);
        pendingSearch(normalized);
    };
}

export function createCharacterLibraryOwner({ document, definitions, publishProps = () => {}, createPanelState, createPageRenderPlan }) {
    const toolbarState = { searchQuery: '', hasSearchQuery: false, sortValue: '', hasSortValue: false };
    let currentPageEntities = [];

    function getSortOptions() {
        const options = document.querySelectorAll('#emberdesk-react-character-sort option');
        return Array.from(options).map((option, index) => ({
            value: `${index}:${option.dataset.field}:${option.dataset.order}:${option.dataset.rule ?? ''}`,
            label: option.textContent?.trim() || option.dataset.field,
            hidden: Boolean(option.hidden),
        }));
    }

    function getSelectedSortValue() {
        const index = Math.max(document.getElementById('emberdesk-react-character-sort')?.selectedIndex ?? 0, 0);
        const option = document.querySelectorAll('#emberdesk-react-character-sort option')[index];
        return option
            ? `${index}:${option.dataset.field}:${option.dataset.order}:${option.dataset.rule ?? ''}`
            : `${index}:${definitions[index]?.field ?? ''}:${definitions[index]?.order ?? ''}:${definitions[index]?.rule ?? ''}`;
    }

    function applySearchQuery(query) {
        const normalized = String(query ?? '');
        toolbarState.searchQuery = normalized;
        toolbarState.hasSearchQuery = normalized.length > 0;
        const input = document.getElementById('emberdesk-react-character-search');
        if (input) input.value = normalized;
        globalThis.__emberDeskCharacterLibrarySearchCommand?.(normalized);
        owner.publishProps();
    }

    function applySortOption(value) {
        toolbarState.sortValue = String(value ?? '');
        toolbarState.hasSortValue = toolbarState.sortValue.length > 0;
        owner.publishProps();
    }

    const owner = {
        toolbarState,
        getSortOptions,
        getSelectedSortValue,
        getToolbarState: () => ({ ...toolbarState }),
        applySearchQuery,
        applySortOption,
        publishProps() {
            const panelState = createPanelState({ pageEntities: currentPageEntities });
            const renderPlan = createPageRenderPlan(panelState);
            publishProps({ panelState, renderPlan, toolbarState: { ...toolbarState } });
        },
        setPageEntities: entities => { currentPageEntities = entities; },
    };
    return owner;
}
