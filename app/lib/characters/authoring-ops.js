import { createCharacterAvatarListRenderer } from './authoring-ops-avatar-list.js';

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

export { createCharacterAuthoringMirror } from './authoring-ops-mirror.js';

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

export { createAlternateGreetingsEditor } from './authoring-ops-greetings.js';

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

    const avatarDeps = {
        consoleRef,
        fetch,
        doc,
        Popup,
        POPUP_TYPE,
        getBase64Async,
        getThumbnailUrl,
        createOrEditCharacter,
        getCreateSave,
        getAuthoringIdentity,
        getAuthoringMode,
        getAuthoringSource,
        getCharacterCardTarget: () => ports.getCharacterCardTarget(),
    };
    const settingsDeps = {
        t,
        consoleRef,
        doc,
        Popup,
        POPUP_TYPE,
        POPUP_RESULT,
        callGenericPopup,
        renderTemplateAsync,
        saveMetadata,
        getThisChid,
        getCharactersList,
        getChatMetadata,
    };
    const worldLinkDeps = {
        fetch,
        getRequestHeaders,
        getCharacterPatchVersion,
        acknowledgeLegacyCharacterWrite,
        setWorldInfoButtonClass,
        getCharactersList,
        getThisChid,
    };

    const buildAvatarList = createCharacterAvatarListRenderer({ document: doc, default_avatar, getThumbnailUrl, INTERACTABLE_CONTROL_CLASS });

    async function handleDeleteCharacter(this_chid, delete_chats) {
        const characters = getCharactersList();
        if (characters[this_chid]) {
            await deleteCharacter(characters[this_chid].avatar, { deleteChats: delete_chats });
        }
    }

    return {
        processCharacterAvatarFile: file => processAuthoringAvatarFile(avatarDeps, file),
        buildAvatarList,
        setCharacterSettingsOverrides: () => runCharacterSettingsOverrides(settingsDeps),
        persistEmbeddedWorldLink: (character, world) => persistAuthoringEmbeddedWorldLink(worldLinkDeps, character, world),
        handleDeleteCharacter,
    };
}

async function processAuthoringAvatarFile(deps, file) {
    const { consoleRef, fetch, doc, Popup, POPUP_TYPE, getBase64Async, getThumbnailUrl, createOrEditCharacter, getCreateSave, getAuthoringIdentity, getAuthoringMode, getAuthoringSource, getCharacterCardTarget } = deps;
    const identity = getAuthoringIdentity();
    const creating = getAuthoringMode() === 'create';
    const avatarKey = creating ? undefined : getAuthoringSource()?.avatar;
    if (!creating && !avatarKey) return;
    const target = creating ? undefined : getCharacterCardTarget();
    const isCurrent = () => {
        if (identity !== getAuthoringIdentity()) return false;
        if (!target) return true;
        const current = getCharacterCardTarget();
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

async function runCharacterSettingsOverrides(deps) {
    const { t, consoleRef, doc, Popup, POPUP_TYPE, POPUP_RESULT, callGenericPopup, renderTemplateAsync, saveMetadata, getThisChid, getCharactersList, getChatMetadata } = deps;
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

async function persistAuthoringEmbeddedWorldLink(deps, character, world) {
    const { fetch, getRequestHeaders, getCharacterPatchVersion, acknowledgeLegacyCharacterWrite, setWorldInfoButtonClass, getCharactersList, getThisChid } = deps;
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
