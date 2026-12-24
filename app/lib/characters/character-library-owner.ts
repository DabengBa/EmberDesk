import { toSafeString } from '../utils/string.ts';
interface CharacterLibrarySearchScope {
    __emberDeskCharacterLibrarySearchCommand?: (query: unknown) => void;
    __emberDeskCharacterLibrarySearchState?: { query?: string; force?: boolean };
}

export interface InstallCharacterLibrarySearchOptions {
    document: Document;
    debounce: <T extends (...args: any[]) => unknown>(fn: T) => T;
    applyFilter: (query: string) => void;
    scope?: CharacterLibrarySearchScope;
}

export function installCharacterLibrarySearch({ document, debounce, applyFilter, scope = globalThis as CharacterLibrarySearchScope }: InstallCharacterLibrarySearchOptions) {
    const pendingSearch = debounce((query: string) => {
        applyFilter(query);
        setBusy(false);
    });

    function setBusy(busy: boolean) {
        const input = document.getElementById('emberdesk-react-character-search');
        const status = document.querySelector?.('[data-character-library-command="search-status"]') as HTMLElement | null;
        input?.setAttribute('aria-busy', String(busy));
        if (status) status.hidden = !busy;
    }

    scope.__emberDeskCharacterLibrarySearchCommand = (query: unknown) => {
        const normalized = toSafeString(query ?? '');
        const state = scope.__emberDeskCharacterLibrarySearchState ??= {};
        if (state.query === normalized && !state.force) return;
        state.query = normalized;
        state.force = false;
        setBusy(true);
        pendingSearch(normalized);
    };
}

export interface CharacterLibraryOwnerOptions {
    document: Document;
    definitions: Array<{ field?: string; order?: string; rule?: string }>;
    publishProps?: (payload: Record<string, unknown>) => void;
    createPanelState: (args: { pageEntities: unknown[] }) => unknown;
    createPageRenderPlan: (panelState: unknown) => unknown;
}

export function createCharacterLibraryOwner({ document, definitions, publishProps = () => {}, createPanelState, createPageRenderPlan }: CharacterLibraryOwnerOptions) {
    const toolbarState = { searchQuery: '', hasSearchQuery: false, sortValue: '', hasSortValue: false };
    let currentPageEntities: unknown[] = [];

    function getSortOptions() {
        const options = document.querySelectorAll('#emberdesk-react-character-sort option') as NodeListOf<HTMLOptionElement>;
        return Array.from(options).map((option, index) => ({
            value: `${index}:${option.dataset.field}:${option.dataset.order}:${option.dataset.rule ?? ''}`,
            label: option.textContent?.trim() || option.dataset.field,
            hidden: Boolean(option.hidden),
        }));
    }

    function getSelectedSortValue() {
        const select = document.getElementById('emberdesk-react-character-sort') as HTMLSelectElement | null;
        const index = Math.max(select?.selectedIndex ?? 0, 0);
        const option = document.querySelectorAll('#emberdesk-react-character-sort option')[index] as HTMLOptionElement | undefined;
        return option
            ? `${index}:${option.dataset.field}:${option.dataset.order}:${option.dataset.rule ?? ''}`
            : `${index}:${definitions[index]?.field ?? ''}:${definitions[index]?.order ?? ''}:${definitions[index]?.rule ?? ''}`;
    }

    function applySearchQuery(query: unknown) {
        const normalized = toSafeString(query ?? '');
        toolbarState.searchQuery = normalized;
        toolbarState.hasSearchQuery = normalized.length > 0;
        const input = document.getElementById('emberdesk-react-character-search') as HTMLInputElement | null;
        if (input) input.value = normalized;
        (globalThis as CharacterLibrarySearchScope).__emberDeskCharacterLibrarySearchCommand?.(normalized);
        owner.publishProps();
    }

    function applySortOption(value: unknown) {
        toolbarState.sortValue = toSafeString(value ?? '');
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
        setPageEntities: (entities: unknown[]) => { currentPageEntities = entities; },
    };
    return owner;
}
