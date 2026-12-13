/**
 * Creates the timed character search measurement used by performance probes.
 * @param {object} ports Injected DOM, event, filter, and print dependencies.
 * @returns {(query: string) => Promise<object>} Search measurement function.
 */
export function createCharacterLibrarySearchPerf(ports) {
    return async function measureCharacterSearchForPerf(query) {
        const listElement = ports.documentObject.querySelector('#rm_print_characters_block');
        if (!listElement) {
            throw new Error('Character list element is unavailable.');
        }

        const searchInput = ports.documentObject.getElementById('emberdesk-react-character-search');
        const searchStatus = ports.documentObject.querySelector('[data-character-library-command="search-status"]');
        const normalizedQuery = String(query ?? '');
        const startedAt = ports.performanceObject.now();
        const pageLoadedPromise = new Promise(resolve => {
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
