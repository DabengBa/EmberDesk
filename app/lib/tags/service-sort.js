export function createTagSortOperations({ getMap }) {
    function compare(a, b, mode, counts = new Map()) {
        const alphabetical = a.name.toLowerCase().localeCompare(b.name.toLowerCase());
        if (mode === 'alphabetical') return alphabetical;
        if (mode === 'by_entries') return ((counts.get(b.id) || 0) - (counts.get(a.id) || 0)) || alphabetical;
        if (a.sort_order !== undefined && b.sort_order !== undefined) return a.sort_order - b.sort_order;
        if (a.sort_order !== undefined) return -1;
        if (b.sort_order !== undefined) return 1;
        return alphabetical;
    }

    function sorted(items, mode, counts) {
        if (!counts && mode === 'by_entries') {
            counts = new Map();
            for (const ids of Object.values(getMap())) for (const id of ids || []) counts.set(id, (counts.get(id) || 0) + 1);
        }
        return items.slice().sort((a, b) => compare(a, b, mode, counts));
    }

    return { compare, sorted };
}
