import { world_names } from './world-info-state.ts';

let menuBindings: any;

/** Hide the World Info more-menu dropdown and optionally return focus to its trigger. */
function closeMoreMenu({ restoreFocus = false } = {}) {
    const dropdown = document.querySelector('#world_more_menu_dropdown');
    if (dropdown) (dropdown as HTMLElement).style.display = 'none';
    const moreMenu = document.querySelector('#world_more_menu');
    moreMenu?.setAttribute('aria-expanded', 'false');
    document.querySelector('#WorldInfo')?.classList.remove('wi-more-menu-open');
    if (restoreFocus) {
        (moreMenu as HTMLElement | null)?.focus();
    }
}

/** Bind the character world button and chat lorebook delegation once per panel instance. */
function bindWorldInfoCoreControls(deps: any, state: any) {
    const { characters, checkEmbeddedWorld, openWorldInfoEditor, importEmbeddedWorldInfo, saveCharacterDebounced, addLongPressEvent, assignLorebookToChat } = deps;
    if (!state.worldInfoCoreInitialized) {
        document.getElementById('world_button')?.addEventListener('click', async function (event) {
            const openSetWorldMenu = () => {
                const dropdown = document.getElementById('char-management-dropdown');
                const option = document.getElementById('set_character_world');
                if (!dropdown || !option) return;
                (dropdown as HTMLSelectElement).value = (option as HTMLOptionElement).value;
                dropdown.dispatchEvent(new Event('change', { bubbles: true }));
            };
            const storedChid = document.getElementById('set_character_world')?.dataset.chid;
            const chid = storedChid === '-1' ? -1 : storedChid;

            if (chid === -1) {
                openSetWorldMenu();
                return;
            }

            const worldName = chid !== undefined ? characters[chid]?.data?.extensions?.world : undefined;
            const hasEmbed = checkEmbeddedWorld(chid);
            if (worldName && world_names.includes(worldName) && !event.shiftKey && !event.altKey) {
                openWorldInfoEditor(worldName);
            } else if (hasEmbed && !event.shiftKey && !event.altKey) {
                await importEmbeddedWorldInfo();
                saveCharacterDebounced();
            } else {
                openSetWorldMenu();
            }
        });
        addLongPressEvent('#world_button', function (this: HTMLElement) {
            (this as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
        });

        document.addEventListener('click', event => {
            const target = event.target instanceof Element ? event.target : (event.target as Node | null)?.parentElement;
            if (target?.closest('.chat_lorebook_button')) {
                void assignLorebookToChat(event);
            }
        });
        addLongPressEvent('.chat_lorebook_button', function () {
            assignLorebookToChat({ shiftKey: true, altKey: false });
        });

        state.worldInfoCoreInitialized = true;
    }
}

/** Bind the native import menu, file picker and drag-drop target once per panel instance. */
function bindWorldInfoImportControls(deps: any, state: any) {
    const { isWorldInfoImportBusy, importWorldInfoFiles, DragAndDropHandler } = deps;
    let { worldInfoPanelInitialized, worldInfoImportDragDropHandler } = state;
    if (!worldInfoPanelInitialized && document.querySelector('#world_import_file')) {
        // More menu: import
        document.querySelector('#world_import_menu_item')?.addEventListener('click', function () {
            if (isWorldInfoImportBusy()) {
                return;
            }

            (document.querySelector('#world_import_file') as HTMLElement | null)?.click();
            closeMoreMenu();
        });

        document.querySelector('#world_import_file')?.addEventListener('change', async function (e: Event) {
            if (!(e.target instanceof HTMLInputElement)) {
                return;
            }

            const files = Array.from(e.target.files ?? []);
            if (files.length === 0) {
                e.target.value = '';
                return;
            }

            try {
                await importWorldInfoFiles(files);
            } finally {
                e.target.value = '';
            }
        });

        if (!worldInfoImportDragDropHandler) {
            worldInfoImportDragDropHandler = new DragAndDropHandler('#wi-holder', async (files: any) => {
                await importWorldInfoFiles(files);
            });
        }
        state.worldInfoImportDragDropHandler = worldInfoImportDragDropHandler;
        state.worldInfoPanelInitialized = true;
    }
}

/** Bind more-menu expansion, keyboard navigation, outside-click close and world creation. */
function bindWorldInfoMoreMenu(deps: any) {
    const { t, getFreeWorldName, Popup, createNewWorldInfo } = deps;
    // More menu toggle
    menuBindings?.abort();
    menuBindings = new AbortController();
    const bindingOptions = { signal: menuBindings.signal };
    const moreMenu = document.querySelector('#world_more_menu');
    const dropdown = document.querySelector('#world_more_menu_dropdown');
    moreMenu?.addEventListener('click', function (this: HTMLElement, e: Event) {
        e.stopPropagation();
        if (!dropdown) return;
        const isVisible = (dropdown as HTMLElement).style.display === 'none';
        (dropdown as HTMLElement).style.display = isVisible ? '' : 'none';
        document.querySelector('#WorldInfo')?.classList.toggle('wi-more-menu-open', isVisible);
        (this as HTMLElement).setAttribute('aria-expanded', String(isVisible));
        if (isVisible) {
            ([...dropdown.querySelectorAll('[role="menuitem"]')] as HTMLElement[]).find(item => item.getClientRects().length)?.focus();
        }
    }, bindingOptions);
    moreMenu?.addEventListener('keydown', function (this: HTMLElement, e: Event) {
        if ((e as KeyboardEvent).key === 'Escape') {
            e.preventDefault();
            closeMoreMenu({ restoreFocus: true });
            return;
        }

        if ((e as KeyboardEvent).key !== 'Enter' && (e as KeyboardEvent).key !== ' ') {
            return;
        }

        e.preventDefault();
        this.click();
    }, bindingOptions);

    document.querySelectorAll('#world_more_menu_dropdown .options-menu').forEach(item => item.addEventListener('keydown', function (this: HTMLElement, e: Event) {
        if ((e as KeyboardEvent).key === 'Escape') {
            e.preventDefault();
            closeMoreMenu({ restoreFocus: true });
            return;
        }

        if ((e as KeyboardEvent).key !== 'Enter' && (e as KeyboardEvent).key !== ' ') {
            return;
        }

        e.preventDefault();
        this.click();
    }, bindingOptions));

    document.addEventListener('click', function (e) {
        if (!(e.target instanceof Element) || !e.target.closest('#world_more_menu_wrapper')) {
            closeMoreMenu();
        }
    }, bindingOptions);

    // More menu: create new world (uses separate ID to avoid conflict with new-entry button)
    document.querySelector('#world_create_world')?.addEventListener('click', async () => {
        const tempName = getFreeWorldName();
        const finalName = await Popup.show.input(t`Create a new World Info`, t`Enter a name for the new file:`, tempName);

        if (finalName) {
            await createNewWorldInfo(finalName, { interactive: true });
        }
        closeMoreMenu();
    });
}

/** Bind the preserved shell controls without owning editor state. */
export function createWorldInfoPanelUi(deps: any) {
    const state = { worldInfoCoreInitialized: false, worldInfoPanelInitialized: false, worldInfoMoreMenuInitialized: false, worldInfoImportDragDropHandler: null };

    function initWorldInfo() {
        bindWorldInfoCoreControls(deps, state);
        bindWorldInfoImportControls(deps, state);
        if (state.worldInfoPanelInitialized && !state.worldInfoMoreMenuInitialized) {
            state.worldInfoMoreMenuInitialized = true;
            bindWorldInfoMoreMenu(deps);
        }
    }

    return initWorldInfo;
}
