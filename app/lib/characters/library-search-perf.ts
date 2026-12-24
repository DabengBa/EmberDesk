import { toSafeString } from '../utils/string.ts';
export interface CharacterLibrarySearchPerfPorts {
    documentObject: Document;
    performanceObject: { now: () => number };
    timerFunctions: { setTimeout: typeof setTimeout; clearTimeout: typeof clearTimeout };
    eventSource: { on: (event: string, listener: () => void) => void; removeListener: (event: string, listener: () => void) => void };
    pageLoadedEvent: string;
    entitiesFilter: { setFilterData: (type: unknown, value: string, immediate: boolean) => void };
    searchFilterType: unknown;
    printCharacters: (scroll?: boolean) => Promise<unknown>;
}

/**
 * Creates the timed character search measurement used by performance probes.
 */
export function createCharacterLibrarySearchPerf(ports: CharacterLibrarySearchPerfPorts) {
    return async function measureCharacterSearchForPerf(query: unknown) {
        const listElement = ports.documentObject.querySelector('#rm_print_characters_block');
        if (!listElement) {
            throw new Error('Character list element is unavailable.');
        }

        const searchInput = ports.documentObject.getElementById('emberdesk-react-character-search') as HTMLInputElement | null;
        const searchStatus = ports.documentObject.querySelector('[data-character-library-command="search-status"]') as HTMLElement | null;
        const normalizedQuery = toSafeString(query ?? '');
        const startedAt = ports.performanceObject.now();
        const pageLoadedPromise = new Promise<number | null>(resolve => {
            let settled = false;
            const listener = () => {
                if (settled) return;
                settled = true;
                ports.timerFunctions.clearTimeout(timer);
                ports.eventSource.removeListener(ports.pageLoadedEvent, listener);
                resolve(ports.performanceObject.now());
            };
            const timer = ports.timerFunctions.setTimeout(() => {
                if (settled) return;
                settled = true;
                ports.eventSource.removeListener(ports.pageLoadedEvent, listener);
                resolve(null);
            }, 5000);
            ports.eventSource.on(ports.pageLoadedEvent, listener);
        });

        if (searchInput) {
            searchInput.value = normalizedQuery;
            searchInput.setAttribute('aria-busy', 'true');
        }
        if (searchStatus) searchStatus.hidden = false;

        ports.entitiesFilter.setFilterData(ports.searchFilterType, normalizedQuery, true);
        await ports.printCharacters(false);
        const pageLoadedAt = await pageLoadedPromise;

        searchInput?.setAttribute('aria-busy', 'false');
        if (searchStatus) searchStatus.hidden = true;
        const busyClearedAt = ports.performanceObject.now();

        return {
            browserMs: ports.performanceObject.now() - startedAt,
            path: null,
            serverTiming: null,
            payload: {
                query: normalizedQuery,
                renderedCharacterCount: listElement.querySelectorAll('.character_select').length,
                busyCleared: true,
                pageLoaded: pageLoadedAt !== null,
                metrics: {
                    filterInputToBusyClearMs: busyClearedAt - startedAt,
                    filterInputToPageLoadedMs: pageLoadedAt === null ? null : pageLoadedAt - startedAt,
                },
            },
        };
    };
}
