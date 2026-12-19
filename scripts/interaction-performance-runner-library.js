globalThis.measureLibrary = async function measureLibrary(targetScenario) {
    if (targetScenario === 'character_library_filter_response') {
        return await measureFilter('Perf Character 1');
    }
    const { getContext } = await globalThis.__emberDeskTest.load('st-context');
    const context = getContext();
    const perfHooks = globalThis.__emberDeskPerf;
    if (!context) {
        throw new Error('Workspace context is unavailable on the app page.');
    }
    if (!perfHooks) {
        throw new Error('EmberDesk perf hooks are unavailable on the app page.');
    }
    if (typeof perfHooks.printCharacters !== 'function') {
        throw new Error('printCharacters is unavailable on EmberDesk perf hooks.');
    }

    let listElement = document.querySelector('#rm_print_characters_block');
    if (!listElement) {
        throw new Error('Character list element is unavailable.');
    }
    const countRows = () => countLibraryRows(listElement);
    const describeCharacterLibraryRenderState = () => describeLibrary(listElement);
    const waitForCharacterPageLoaded = () => waitForPage(context);
    const printCharactersBounded = (fullRefresh) => withTimeout(
        perfHooks.printCharacters(fullRefresh),
        10000,
        null,
    );
    const showCharacterLibrary = async () => {
        const rightPanel = document.querySelector('#top-settings-holder > #rightNavHolder > #right-nav-panel');
        if (!rightPanel || typeof perfHooks.openCharacterLibraryForPerf !== 'function') {
            throw new Error('Character Library perf open action is unavailable.');
        }

        if (!(rightPanel instanceof HTMLElement)) {
            throw new Error('Character Library canonical drawer is unavailable.');
        }
        await perfHooks.openCharacterLibraryForPerf();
        const opened = await waitForCondition(() => rightPanel.classList.contains('openDrawer'), 10000);
        if (!opened) {
            throw new Error(`Character Library drawer did not open. ${JSON.stringify(describeCharacterLibraryRenderState())}`);
        }
        await nextFrame();
        return rightPanel;
    };

    const characterLibraryDrawer = await showCharacterLibrary();
    listElement = characterLibraryDrawer.querySelector('#rm_print_characters_block');
    if (!(listElement instanceof HTMLElement)) {
        throw new Error('Character Library canonical list element is unavailable.');
    }
    const state = { context, perfHooks, listElement, countRows, describeCharacterLibraryRenderState, waitForCharacterPageLoaded, printCharactersBounded };
    if (targetScenario === 'character_library_first_interactive') return measureFirstRow(state);
    if (targetScenario === 'character_library_pagination_scroll') return measureScroll(state);
    throw new Error(`Unsupported character-library scenario: ${targetScenario}`);
};

const rowSelector = '.character_select';
const nextFrame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const withTimeout = (promise, timeoutMs, fallbackValue = null) => Promise.race([
    Promise.resolve(promise),
    sleep(timeoutMs).then(() => fallbackValue),
]);
const countLibraryRows = listElement => ({
    renderedCharacterCount: listElement.querySelectorAll('.character_select').length,
});
const describeLibrary = listElement => {
    const rightPanel = document.body.querySelector(':scope > #top-settings-holder > #rightNavHolder > #right-nav-panel');
    const drawerRect = rightPanel?.getBoundingClientRect() ?? new DOMRect();
    const listRect = listElement.getBoundingClientRect();
    return {
        drawerClassName: rightPanel?.className ?? null,
        drawerDisplay: rightPanel ? getComputedStyle(rightPanel).display : null,
        drawerHeight: Math.round(drawerRect.height),
        drawerWidth: Math.round(drawerRect.width),
        listChildCount: listElement.childElementCount,
        listHeight: Math.round(listRect.height),
        listWidth: Math.round(listRect.width),
        reactPanelMounted: Boolean(listElement.querySelector('.character-library-react-panel')),
        ...countLibraryRows(listElement),
    };
};
const waitForCondition = async (predicate, timeoutMs = 120000) => {
    const startedAt = performance.now();
    while (performance.now() - startedAt < timeoutMs) {
        const value = predicate();
        if (value) {
            return value;
        }
        await sleep(25);
    }
    return null;
};
const waitForPage = (context, timeoutMs = 5000) => {
    return new Promise(resolve => {
        let settled = false;
        const listener = () => {
            if (settled) {
                return;
            }
            settled = true;
            clearTimeout(timer);
            context.eventSource.removeListener(context.eventTypes.CHARACTER_PAGE_LOADED, listener);
            resolve(performance.now());
        };
        const timer = setTimeout(() => {
            if (settled) {
                return;
            }
            settled = true;
            context.eventSource.removeListener(context.eventTypes.CHARACTER_PAGE_LOADED, listener);
            resolve(null);
        }, timeoutMs);
        context.eventSource.on(context.eventTypes.CHARACTER_PAGE_LOADED, listener);
    });
};

async function measureFirstRow({ context, perfHooks, listElement, countRows, describeCharacterLibraryRenderState, waitForCharacterPageLoaded, printCharactersBounded }) {
    context.accountStorage?.setItem?.('Characters_PerPage', '1000');
    if (typeof perfHooks.resetCharacterLibraryPanelForPerf !== 'function') {
        throw new Error('resetCharacterLibraryPanelForPerf is unavailable on EmberDesk perf hooks.');
    }

    await perfHooks.resetCharacterLibraryPanelForPerf();
    const pageLoadedPromise = waitForCharacterPageLoaded();
    const startedAt = performance.now();
    const restorePromise = printCharactersBounded(true);
    const firstItem = await waitForCondition(() => listElement.querySelector(rowSelector), 10000);
    if (!firstItem) {
        throw new Error(`Timed out waiting for the first character-library row. Character Library first-interactive render state: ${JSON.stringify(describeCharacterLibraryRenderState())}`);
    }

    const firstListItemVisibleMs = performance.now() - startedAt;
    const firstItemId = firstItem.getAttribute('data-chid');
    firstItem.click();
    const selectedFirstItem = await waitForCondition(() => {
        if (firstItem.classList.contains('is_active')) {
            return firstItem;
        }
        if (firstItemId === null) {
            return null;
        }
        return Array.from(listElement.querySelectorAll('.character_select.is_active'))
            .find(row => row.getAttribute('data-chid') === firstItemId) ?? null;
    }, 5000);
    const firstListItemClickable = selectedFirstItem !== null;
    const firstListItemClickableMs = performance.now() - startedAt;

    await restorePromise;
    const pageLoadedAt = await pageLoadedPromise;
    await nextFrame();
    const browserMs = performance.now() - startedAt;
    const rowCounts = countRows();

    return {
        browserMs,
        path: null,
        serverTiming: null,
        payload: {
            ...rowCounts,
            firstListItemClickable,
            pageLoaded: pageLoadedAt !== null,
            metrics: {
                firstListItemVisibleMs,
                firstListItemClickableMs,
                characterPageLoadedLagMs: pageLoadedAt === null ? null : pageLoadedAt - startedAt,
            },
        },
    };
}

async function measureScroll({ context, listElement, countRows, waitForCharacterPageLoaded, printCharactersBounded }) {
    context.accountStorage?.setItem?.('Characters_PerPage', '10');
    listElement.style.maxHeight = '240px';
    listElement.style.overflowY = 'auto';
    await printCharactersBounded(true);
    await nextFrame();

    const requestedScrollTop = Math.min(120, Math.max(1, listElement.scrollHeight - listElement.clientHeight));
    listElement.scrollTop = requestedScrollTop;
    const beforeScrollTop = listElement.scrollTop;
    const pageLoadedPromise = waitForCharacterPageLoaded();
    const startedAt = performance.now();
    await printCharactersBounded(false);
    const pageLoadedAt = await pageLoadedPromise;
    await nextFrame();
    const afterScrollTop = listElement.scrollTop;
    const rowCounts = countRows();

    return {
        browserMs: performance.now() - startedAt,
        path: null,
        serverTiming: null,
        payload: {
            ...rowCounts,
            pageLoaded: pageLoadedAt !== null,
            paginationScrollRestored: afterScrollTop === beforeScrollTop,
            metrics: {
                characterPageLoadedLagMs: pageLoadedAt === null ? null : pageLoadedAt - startedAt,
                paginationScrollRestored: afterScrollTop === beforeScrollTop,
            },
        },
    };
}

async function measureFilter(targetQuery) {
    const { getContext } = await globalThis.__emberDeskTest.load('st-context');
    const context = getContext();
    const perfHooks = globalThis.__emberDeskPerf;
    if (!context) {
        throw new Error('Workspace context is unavailable on the app page.');
    }
    if (!perfHooks || typeof perfHooks.measureCharacterSearchForPerf !== 'function') {
        throw new Error('EmberDesk character-search perf hook is unavailable on the app page.');
    }

    document.querySelector('#rm_button_characters')?.click();
    context.accountStorage?.setItem?.('Characters_PerPage', '1000');
    await withTimeout(perfHooks.printCharacters(true), 10000, null);
    await nextFrame();

    return await perfHooks.measureCharacterSearchForPerf(targetQuery);
}
