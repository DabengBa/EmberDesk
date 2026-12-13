function formatSortOptionValue(option, index) {
    const source = option?.dataset ?? option ?? {};
    return `${index}:${source.field ?? ''}:${source.order ?? ''}:${source.rule ?? ''}`;
}

function canonicalSortDefinitions() {
    return [
        { field: 'search', order: 'desc', rule: '', label: 'Search', temporary: true },
        { field: 'name', order: 'asc', rule: '', label: 'A-Z' },
        { field: 'name', order: 'desc', rule: '', label: 'Z-A' },
        { field: 'create_date', order: 'desc', rule: '', label: 'Newest' },
        { field: 'create_date', order: 'asc', rule: '', label: 'Oldest' },
        { field: 'fav', order: 'desc', rule: 'boolean', label: 'Favorites' },
        { field: 'date_last_chat', order: 'desc', rule: '', label: 'Recent' },
        { field: 'chat_size', order: 'desc', rule: '', label: 'Most chats' },
        { field: 'chat_size', order: 'asc', rule: '', label: 'Least chats' },
        { field: 'data_size', order: 'desc', rule: '', label: 'Most tokens' },
        { field: 'data_size', order: 'asc', rule: '', label: 'Least tokens' },
        { field: 'name', order: 'random', rule: '', label: 'Random' },
    ];
}

/**
 * Creates the toolbar preference state and canonical sort helpers.
 * @param {object} ports Injected shell settings and filter state.
 * @returns {object} Toolbar state owner and sort helpers.
 */
export function createCharacterLibraryToolbarState(ports) {
    const characterLibraryToolbarState = {
        searchQuery: '',
        sortValue: '0:::',
        hasSearchQuery: false,
        hasSortValue: false,
    };

    function updateOwner({ searchQuery, sortValue } = {}) {
        if (searchQuery !== undefined) {
            characterLibraryToolbarState.searchQuery = String(searchQuery ?? '');
            characterLibraryToolbarState.hasSearchQuery = true;
        }

        if (sortValue !== undefined) {
            characterLibraryToolbarState.sortValue = String(sortValue ?? '0:::');
            characterLibraryToolbarState.hasSortValue = true;
        }
    }

    function getSortOptions() {
        if (typeof ports.powerUser === 'undefined' || typeof ports.entitiesFilter === 'undefined') {
            return Array.from(ports.documentObject.querySelectorAll('#emberdesk-react-character-sort option')).map((option, index) => ({
                value: formatSortOptionValue(option, index),
                label: option.textContent ?? '',
                hidden: option.hidden,
            }));
        }

        const hasSearchTerm = Boolean(ports.entitiesFilter.getFilterData(ports.filterTypes.SEARCH));
        return canonicalSortDefinitions().map((definition, index) => ({
            value: formatSortOptionValue(definition, index),
            label: ports.translate(definition.label),
            hidden: Boolean(definition.temporary) && !hasSearchTerm,
        }));
    }

    function getSelectedSortValue() {
        if (typeof ports.powerUser === 'undefined' || typeof ports.entitiesFilter === 'undefined') {
            const selector = ports.documentObject.getElementById('emberdesk-react-character-sort');
            if (!selector) return '0:::';
            const selectedOption = selector.selectedOptions?.[0] ?? selector.options?.[selector.selectedIndex] ?? selector.options?.[0];
            const selectedIndex = Array.from(selector.options).indexOf(selectedOption);
            return formatSortOptionValue(selectedOption, Math.max(selectedIndex, 0));
        }

        const definitions = canonicalSortDefinitions();
        if (ports.entitiesFilter.getFilterData(ports.filterTypes.SEARCH)) {
            return formatSortOptionValue(definitions[0], 0);
        }

        const expectedField = String(ports.powerUser.sort_field ?? 'name');
        const expectedOrder = String(ports.powerUser.sort_order ?? 'asc');
        const expectedRule = String(ports.powerUser.sort_rule ?? '');
        const index = definitions.findIndex(definition => !definition.temporary
            && definition.field === expectedField
            && definition.order === expectedOrder
            && String(definition.rule ?? '') === expectedRule);
        const resolvedIndex = index >= 0 ? index : 1;
        return formatSortOptionValue(definitions[resolvedIndex], resolvedIndex);
    }

    return {
        state: characterLibraryToolbarState,
        updateOwner,
        getSearchQuery() {
            if (!characterLibraryToolbarState.hasSearchQuery) {
                updateOwner({ searchQuery: ports.entitiesFilter.getFilterData(ports.filterTypes.SEARCH) });
            }
            return characterLibraryToolbarState.searchQuery;
        },
        getSortValue() {
            if (!characterLibraryToolbarState.hasSortValue) {
                updateOwner({ sortValue: getSelectedSortValue() });
            }
            return characterLibraryToolbarState.sortValue;
        },
        getSortOptionValue: formatSortOptionValue,
        getSortDefinitions: canonicalSortDefinitions,
        getSortOptions,
        getSelectedSortValue,
    };
}
