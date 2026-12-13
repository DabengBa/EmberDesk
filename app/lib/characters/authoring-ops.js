// Authoring-adjacent character operations extracted from the classic
// composition root (`public/script.js`): avatar file processing (crop flow),
// avatar list rendering, chat settings overrides, alternate greetings popup,
// embedded world link persistence, and delete orchestration.

/**
 * Creates the authoring character operations over injected ports.
 * @param {object} ports Live-shell ports.
 * @returns {object} The authoring operations.
 */
export function createCharacterSaveScheduler(debounce, save, timeout) {
    return debounce(() => save(), timeout);
}

const authoringMirrorFields = {
    character_name_pole: 'name', description_textarea: 'description', creator_notes_textarea: 'creator_notes',
    character_version_textarea: 'character_version', system_prompt_textarea: 'system_prompt',
    post_history_instructions_textarea: 'post_history_instructions', creator_textarea: 'creator',
    tags_textarea: 'tags', scenario_pole: 'scenario', firstmessage_textarea: 'first_message',
    depth_prompt_prompt: 'depth_prompt_prompt', depth_prompt_depth: 'depth_prompt_depth', depth_prompt_role: 'depth_prompt_role',
};

export function createCharacterAuthoringMirror({ document, getMode, getDraft, getAvatar, save, renderCreatorNotesFragment }) {
    let writeDepth = 0;

    return {
        setInputValue(selector, value) {
            const element = document.querySelector(selector);
            if (!element) return;
            element.value = value ?? '';
            // Create-mode listeners still need input events during a draft mirror write.
            writeDepth += 1;
            try {
                element.dispatchEvent(new Event('input', { bubbles: true }));
            } finally {
                writeDepth -= 1;
            }
        },
        handleInput(id, value) {
            if (!Object.hasOwn(authoringMirrorFields, id)) return;
            const creating = getMode() === 'create';
            if (creating) {
                getDraft()[authoringMirrorFields[id]] = id === 'depth_prompt_depth' ? Number(value) : value;
            } else if (id !== 'character_name_pole' && !writeDepth) {
                save();
            }
            if (id === 'creator_notes_textarea') {
                const spoiler = document.getElementById('creator_notes_spoiler');
                if (spoiler) spoiler.replaceChildren(renderCreatorNotesFragment(value, creating ? '' : getAvatar()));
            }
        },
    };
}

export function createCharacterDeleteReconciliation(ports) {
    return async function removeCharacterFromUI(deletedAvatars = [], { deleteContext = null } = {}) {
        const startedAt = performance.now();
        const beforeSnapshot = ports.captureList();
        ports.markPendingDeletion(deletedAvatars);
        ports.cancelListRender();
        ports.preserveNeutralChat();
        await ports.clearChat();
        ports.closeEditorAndResetChat();
        ports.restoreNeutralChat();
        await ports.reconcile({ beforeSnapshot, deletedAvatars, deleteContext });
        await ports.printMessages();
        ports.saveSettings();
        await ports.notifyChatChanged();
        ports.recordDuration(performance.now() - startedAt);
    };
}

export function createAlternateGreetingsEditor({
    toastr, t, document: doc = document, Popup, POPUP_TYPE, POPUP_RESULT, callGenericPopup,
    unshallowCharacter, createOrEditCharacter, getCharactersList, getCreateSave, getMenuType,
}) {
    function updateAlternateGreetingsHintVisibility(root) {
        const numberOfGreetings = root.querySelectorAll('.alternate_greetings_list .alternate_greeting').length;
        const hint = root.querySelector('.alternate_grettings_hint');
        if (hint) hint.style.display = numberOfGreetings === 0 ? '' : 'none';
    }

    async function openAlternateGreetings() {
        const storedChid = doc.querySelector('.open_alternate_greetings')?.dataset.chid;
        const chid = storedChid === '-1' ? -1 : storedChid;
        const characters = getCharactersList();
        const create_save = getCreateSave();
        const menu_type = getMenuType();

        if (menu_type != 'create' && chid === undefined) {
            toastr.error('Does not have an Id for this character in editor menu.');
            return;
        } else if (menu_type !== 'create') {
            await unshallowCharacter(String(chid));
        } else {
            // If the character does not have alternate greetings, create an empty array
            if (characters[chid] && !Array.isArray(characters[chid].data.alternate_greetings)) {
                characters[chid].data.alternate_greetings = [];
            }
        }

        const template = doc.querySelector('#alternate_greetings_template .alternate_grettings')?.cloneNode(true);
        if (!template) return;
        const sourceArray = menu_type == 'create' ? create_save.alternate_greetings : characters[chid].data.alternate_greetings;
        const draftArray = Array.isArray(sourceArray) ? [...sourceArray] : [];
        const getArray = () => draftArray;
        const popup = new Popup(template, POPUP_TYPE.TEXT, '', {
            wide: true,
            large: true,
            allowVerticalScrolling: true,
            okButton: t`Save`,
            cancelButton: t`Cancel`,
            onClose: async (popup) => {
                // Only an affirmative result writes the draft back — Cancel and
                // Escape leave the stored greetings untouched.
                if (popup.result !== POPUP_RESULT.AFFIRMATIVE) {
                    return;
                }

                if (Array.isArray(sourceArray)) {
                    sourceArray.splice(0, sourceArray.length, ...draftArray);
                } else if (menu_type === 'create') {
                    create_save.alternate_greetings = [...draftArray];
                } else {
                    characters[chid].data.alternate_greetings = [...draftArray];
                }

                if (menu_type !== 'create') {
                    await createOrEditCharacter();
                }
            },
        });

        for (let index = 0; index < getArray().length; index++) {
            addAlternateGreeting(template, getArray()[index], index, getArray, popup);
        }

        template.querySelector('.add_alternate_greeting')?.addEventListener('click', function () {
            const array = getArray();
            const index = array.length;
            array.push('');
            addAlternateGreeting(template, '', index, getArray, popup);
            updateAlternateGreetingsHintVisibility(template);
            const list = template.querySelector('.alternate_greetings_list');
            if (list) list.scrollTop = list.scrollHeight;
        });

        popup.show();
        updateAlternateGreetingsHintVisibility(template);
    }

    /**
     * Adds an alternate greeting to the template.
     * @param {HTMLElement} template
     * @param {string} greeting
     * @param {number} index
     * @param {() => any[]} getArray
     * @param {Popup} popup
     */
    function addAlternateGreeting(template, greeting, index, getArray, popup) {
        const greetingBlock = doc.querySelector('#alternate_greeting_form_template .alternate_greeting')?.cloneNode(true);
        if (!greetingBlock) return;
        greetingBlock.setAttribute('data-index', String(index));
        const greetingText = greetingBlock.querySelector('.alternate_greeting_text');
        if (greetingText) {
            greetingText.setAttribute('id', `alternate_greeting_${index}`);
            greetingText.addEventListener('input', function () { getArray()[index] = greetingText.value; });
            greetingText.value = greeting ?? '';
        }
        greetingBlock.querySelector('.editor_maximize')?.setAttribute('data-for', `alternate_greeting_${index}`);
        const greetingIndex = greetingBlock.querySelector('.greeting_index');
        if (greetingIndex) greetingIndex.textContent = String(index + 1);
        const title = greetingBlock.querySelector('#alternate_greeting_title');
        if (title) {
            title.id = `alternate_greeting_title_${index}`;
            greetingBlock.querySelector('summary')?.setAttribute('aria-labelledby', title.id);
        }
        greetingBlock.querySelector('.delete_alternate_greeting')?.addEventListener('click', async function (event) {
            event.preventDefault();
            event.stopPropagation();

            const confirm = await callGenericPopup(t`Are you sure you want to delete this alternate greeting?`, POPUP_TYPE.CONFIRM);
            if (!confirm) {
                return;
            }

            const array = getArray();
            array.splice(index, 1);

            // We need to reopen the popup to update the index numbers
            await popup.complete(POPUP_RESULT.AFFIRMATIVE);
            openAlternateGreetings();
        });
        greetingBlock.querySelector('.move_up_alternate_greeting')?.addEventListener('click', function (event) {
            handleMoveAlternateGreeting(event, -1);
        });
        greetingBlock.querySelector('.move_down_alternate_greeting')?.addEventListener('click', function (event) {
            handleMoveAlternateGreeting(event, 1);
        });

        /**
         * Handles moving an alternate greeting up or down in the list.
         * @param {MouseEvent} event - The click event
         * @param {number} direction - Direction to move: -1 for up, 1 for down
         */
        function handleMoveAlternateGreeting(event, direction) {
            event.preventDefault();
            event.stopPropagation();

            const array = getArray();
            const index = Number(greetingBlock.dataset.index);
            const newIndex = index + direction;

            // Check bounds
            if (direction === -1 && index <= 0) {
                return;
            }
            if (direction === 1 && index >= array.length - 1) {
                return;
            }

            // Swap the greetings
            [array[index], array[newIndex]] = [array[newIndex], array[index]];

            // Update current greeting
            const currentText = greetingBlock.querySelector('.alternate_greeting_text');
            if (currentText) currentText.value = array[index] ?? '';

            // Update adjacent greeting
            const adjacentText = template.querySelector(`.alternate_greeting[data-index="${newIndex}"]`)?.querySelector('.alternate_greeting_text');
            if (adjacentText) adjacentText.value = array[newIndex] ?? '';
        }

        template.querySelector('.alternate_greetings_list')?.append(greetingBlock);
    }

    return openAlternateGreetings;
}

export function createAuthoringCharacterOperations(ports) {
    const {
        t,
        console: consoleRef = console,
        fetch,
        getRequestHeaders,
        document: doc = document,
        Popup,
        POPUP_TYPE,
        POPUP_RESULT,
        callGenericPopup,
        renderTemplateAsync,
        saveMetadata,
        getBase64Async,
        getThumbnailUrl,
        default_avatar,
        INTERACTABLE_CONTROL_CLASS,
        createOrEditCharacter,

        getCharacterPatchVersion,
        acknowledgeLegacyCharacterWrite,
        setWorldInfoButtonClass,
        deleteCharacter,
        getThisChid,
        getCharactersList,

        getCreateSave,
        getChatMetadata,
        getAuthoringIdentity,
        getAuthoringMode,
        getAuthoringSource,
    } = ports;

    /**
     * Crops a file for the current authoring session without modifying the saved card identity.
     * @param {File} file
     * @returns {Promise<string|undefined>}
     */
    async function processCharacterAvatarFile(file) {
        const identity = getAuthoringIdentity();
        const creating = getAuthoringMode() === 'create';
        const avatarKey = creating ? undefined : getAuthoringSource()?.avatar;
        if (!creating && !avatarKey) return;
        const target = creating ? undefined : ports.getCharacterCardTarget();
        const isCurrent = () => {
            if (identity !== getAuthoringIdentity()) return false;
            if (!target) return true;
            const current = ports.getCharacterCardTarget();
            return current.avatar === target.avatar && current.chat === target.chat && current.session === target.session;
        };
        const fileData = await getBase64Async(file);
        if (!isCurrent()) return;

        const dlg = new Popup('Set the crop position of the avatar image', POPUP_TYPE.CROP, '', { cropImage: fileData });
        const croppedImage = await dlg.show();
        if (!croppedImage || !isCurrent()) return;
        const upload = { file, crop: dlg.cropData, preview: String(croppedImage) };
        if (creating) {
            getCreateSave().avatar = upload;
            doc.getElementById('avatar_load_preview')?.setAttribute('src', upload.preview);
            return upload.preview;
        }

        if (await createOrEditCharacter(undefined, upload) && avatarKey) {
            // Bust cache for the avatar thumbnail and character image
            const thumbnailUrl = getThumbnailUrl('avatar', avatarKey);
            await fetch(thumbnailUrl, { method: 'GET', cache: 'reload' });
            await fetch(`/characters/${avatarKey}`, { method: 'GET', cache: 'reload' });

            // Refresh all visible avatar images that use this thumbnail URL
            // This handles messages, character list, and any other place using the thumbnail
            const avatarImages = doc.querySelectorAll(`img[src^="${thumbnailUrl}"]`);
            for (const img of avatarImages) {
                if (img instanceof HTMLImageElement) {
                    const originalSrc = img.src;
                    img.src = '';
                    img.src = originalSrc;
                }
            }
            consoleRef.debug(`Refreshed ${avatarImages.length} avatar images for ${avatarKey}`);

            consoleRef.log('Avatar refreshed');
            if (isCurrent()) return upload.preview;
        }
    }

    /**
     * Renders the avatar list for the given entities into the given block(s).
     * @param {Element|Iterable<Element>} block Target element(s)
     * @param {Array<{item: object, id: number|string|null, type: string|null}>} entities
     * @param {object} [options]
     * @returns {void}
     */
    function buildAvatarList(block, entities, { templateId = 'inline_avatar_template', empty = true, interactable = false, highlightFavs = true } = {}) {
        // The public shell bridge historically accepted a jQuery collection. Keep
        // that input contract without making the renderer depend on jQuery.
        const targets = block?.nodeType ? [block] : Array.from(block ?? []);
        if (empty) targets.forEach(target => target.replaceChildren());
        const templates = doc.querySelectorAll(`#${templateId} .avatar`);

        for (const entity of entities) {
            let this_avatar = default_avatar;
            if (entity.item.avatar !== undefined && entity.item.avatar != 'none') {
                this_avatar = getThumbnailUrl('avatar', entity.item.avatar);
            }

            for (const target of targets) {
                for (const template of templates) {
                    const avatar = template.cloneNode(true);
                    if (entity.type != null) avatar.setAttribute('data-type', entity.type);
                    else if (entity.type === null) avatar.removeAttribute('data-type');
                    if (entity.id != null) avatar.setAttribute('data-chid', entity.id);
                    else if (entity.id === null) avatar.removeAttribute('data-chid');
                    avatar.querySelectorAll('img').forEach(img => {
                        img.setAttribute('src', this_avatar);
                        if (entity.item.name != null) img.setAttribute('alt', entity.item.name);
                        else if (entity.item.name === null) img.removeAttribute('alt');
                    });
                    avatar.setAttribute('title', `[Character] ${entity.item.name}\nFile: ${entity.item.avatar}`);
                    if (highlightFavs) {
                        const state = entity.item.fav || entity.item.fav == 'true';
                        if (typeof state === 'boolean') avatar.classList.toggle('is_fav', state);
                        else avatar.classList.toggle('is_fav');
                        avatar.querySelectorAll('.ch_fav').forEach(input => { input.value = entity.item.fav == null ? '' : String(entity.item.fav); });
                    }
                    if (interactable) {
                        avatar.classList.add(INTERACTABLE_CONTROL_CLASS);
                        avatar.classList.toggle('character_select', entity.type === 'character');
                    }
                    target.append(avatar);
                }
            }
        }
    }

    async function setCharacterSettingsOverrides() {
        const this_chid = getThisChid();
        const characters = getCharactersList();
        if (this_chid === undefined || !characters[this_chid]) {
            consoleRef.warn('setCharacterSettingsOverrides() -- no selected character');
            return;
        }

        const chat_metadata = getChatMetadata();
        const scenarioOverrideValue = chat_metadata.scenario || '';
        const exampleMessagesValue = chat_metadata.mes_example || '';
        const systemPromptValue = chat_metadata.system_prompt || '';
        const template = doc.createElement('template');
        template.innerHTML = await renderTemplateAsync('scenarioOverride');
        const content = template.content;
        const pendingChanges = {
            scenario: scenarioOverrideValue,
            examples: exampleMessagesValue,
            system_prompt: systemPromptValue,
        };

        // Keep edits local until the popup is closed/confirmed
        const scenario = content.querySelector('.chat_scenario');
        scenario.value = scenarioOverrideValue;
        scenario.addEventListener('input', function () {
            pendingChanges.scenario = String(scenario.value);
        });
        const systemPrompt = content.querySelector('.chat_system_prompt');
        systemPrompt.value = systemPromptValue;
        systemPrompt.addEventListener('input', function () {
            pendingChanges.system_prompt = String(systemPrompt.value);
        });

        content.querySelector('.remove_scenario_override').addEventListener('click', async function () {
            const confirm = await Popup.show.confirm(t`Are you sure you want to remove all overrides?`, t`This action cannot be undone.`);
            if (!confirm) {
                return;
            }

            scenario.value = '';
            pendingChanges.scenario = '';
            pendingChanges.examples = '';
            systemPrompt.value = '';
            pendingChanges.system_prompt = '';
        });

        // Wait for popup close/confirm. Only an affirmative result commits —
        // Cancel and Escape discard the pending edits.
        const result = await callGenericPopup(content, POPUP_TYPE.TEXT, '', {
            wide: true,
            large: true,
            allowVerticalScrolling: true,
            okButton: t`Save`,
            cancelButton: t`Cancel`,
        });

        if (result !== POPUP_RESULT.AFFIRMATIVE) {
            return;
        }

        chat_metadata.scenario = pendingChanges.scenario;
        chat_metadata.mes_example = pendingChanges.examples;
        chat_metadata.system_prompt = pendingChanges.system_prompt;
        await saveMetadata();
    }

    async function persistEmbeddedWorldLink(character, world) {
        const avatar = character.avatar;
        const expected = await getCharacterPatchVersion(character);
        if (!expected) throw new Error('Missing character version');
        const response = await fetch('/api/characters/merge-attributes', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({ avatar, expected_card_json: expected, data: { extensions: { world } } }),
        });
        if (!response.ok) throw new Error(`Character link failed (${response.status})`);
        const { canonical_card_version: version } = await response.json();
        if (!version) throw new Error('Missing acknowledged character version');
        const current = getCharactersList().find(card => card.avatar === avatar);
        if (current && (current.canonical_card_version === expected || (current === character && !current.canonical_card_version))) {
            current.canonical_card_version = version;
            current.data.extensions ??= {};
            current.data.extensions.world = world;
        }
        if (acknowledgeLegacyCharacterWrite(avatar, expected, version, { world }) && getCharactersList()[getThisChid()]?.avatar === avatar) {
            setWorldInfoButtonClass(getThisChid(), true);
        }
    }

    async function handleDeleteCharacter(this_chid, delete_chats) {
        const characters = getCharactersList();
        if (characters[this_chid]) {
            await deleteCharacter(characters[this_chid].avatar, { deleteChats: delete_chats });
        }
    }

    return {
        processCharacterAvatarFile,
        buildAvatarList,
        setCharacterSettingsOverrides,

        persistEmbeddedWorldLink,
        handleDeleteCharacter,
    };
}
