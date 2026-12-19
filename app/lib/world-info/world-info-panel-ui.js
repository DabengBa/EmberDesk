import { world_names } from './world-info-state.js';

let menuBindings;

/** Hide the World Info more-menu dropdown and optionally return focus to its trigger. */
function closeMoreMenu({ restoreFocus = false } = {}) {
    const dropdown = document.querySelector('#world_more_menu_dropdown');
    if (dropdown) dropdown.style.display = 'none';
    const moreMenu = document.querySelector('#world_more_menu');
    moreMenu?.setAttribute('aria-expanded', 'false');
    document.querySelector('#WorldInfo')?.classList.remove('wi-more-menu-open');
    if (restoreFocus) {
        moreMenu?.focus();
    }
}

/** Bind the character world button and chat lorebook delegation once per panel instance. */
function bindWorldInfoCoreControls(deps, state) {
    const { characters, checkEmbeddedWorld, openWorldInfoEditor, importEmbeddedWorldInfo, saveCharacterDebounced, addLongPressEvent, assignLorebookToChat } = deps;
    if (!state.worldInfoCoreInitialized) {
        document.getElementById('world_button')?.addEventListener('click', async function (event) {
            const openSetWorldMenu = () => {
                const dropdown = document.getElementById('char-management-dropdown');
                const option = document.getElementById('set_character_world');
                if (!dropdown || !option) return;
                dropdown.value = option.value;
                dropdown.dispatchEvent(new Event('change', { bubbles: true }));
            };
            const storedChid = document.getElementById('set_character_world')?.dataset.chid;
            const chid = storedChid === '-1' ? -1 : storedChid;

            if (chid === -1) {
                openSetWorldMenu();
                return;
            }

            const worldName = characters[chid]?.data?.extensions?.world;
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
        addLongPressEvent('#world_button', function () {
            this.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
        });

        document.addEventListener('click', event => {
            const target = event.target instanceof Element ? event.target : event.target?.parentElement;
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
function bindWorldInfoImportControls(deps, state) {
    const { isWorldInfoImportBusy, importWorldInfoFiles, DragAndDropHandler } = deps;
    let { worldInfoPanelInitialized, worldInfoImportDragDropHandler } = state;
    if (!worldInfoPanelInitialized && document.querySelector('#world_import_file')) {
        // More menu: import
        document.querySelector('#world_import_menu_item')?.addEventListener('click', function () {
            if (isWorldInfoImportBusy()) {
                return;
            }

            document.querySelector('#world_import_file')?.click();
            closeMoreMenu();
        });

        document.querySelector('#world_import_file').addEventListener('change', async function (e) {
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
            worldInfoImportDragDropHandler = new DragAndDropHandler('#wi-holder', async (files) => {
                await importWorldInfoFiles(files);
            });
        }
        state.worldInfoImportDragDropHandler = worldInfoImportDragDropHandler;
        state.worldInfoPanelInitialized = true;
    }
}

/** Bind more-menu expansion, keyboard navigation, outside-click close and world creation. */
function bindWorldInfoMoreMenu(deps) {
    const { t, getFreeWorldName, Popup, createNewWorldInfo } = deps;
    // More menu toggle
    menuBindings?.abort();
    menuBindings = new AbortController();
    const bindingOptions = { signal: menuBindings.signal };
    const moreMenu = document.querySelector('#world_more_menu');
    const dropdown = document.querySelector('#world_more_menu_dropdown');
    moreMenu?.addEventListener('click', function (e) {
        e.stopPropagation();
        if (!dropdown) return;
        const isVisible = dropdown.style.display === 'none';
        dropdown.style.display = isVisible ? '' : 'none';
        document.querySelector('#WorldInfo')?.classList.toggle('wi-more-menu-open', isVisible);
        this.setAttribute('aria-expanded', String(isVisible));
        if (isVisible) {
            [...dropdown.querySelectorAll('[role="menuitem"]')].find(item => item.getClientRects().length)?.focus();
        }
    }, bindingOptions);
    moreMenu?.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
            e.preventDefault();
            closeMoreMenu({ restoreFocus: true });
            return;
        }

        if (e.key !== 'Enter' && e.key !== ' ') {
            return;
        }

        e.preventDefault();
        this.click();
    }, bindingOptions);

    document.querySelectorAll('#world_more_menu_dropdown .options-menu').forEach(item => item.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
            e.preventDefault();
            closeMoreMenu({ restoreFocus: true });
            return;
        }

        if (e.key !== 'Enter' && e.key !== ' ') {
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
export function createWorldInfoPanelUi(deps) {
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
