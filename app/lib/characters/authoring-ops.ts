import { createCharacterAvatarListRenderer } from './authoring-ops-avatar-list.ts';
import { toSafeString } from '../utils/string.ts';

type AnyRecord = Record<string, any>;
type AnyFn = (...args: any[]) => any;

// Authoring-adjacent character operations extracted from the classic
// composition root (`public/script.js`): avatar file processing (crop flow),
// avatar list rendering, chat settings overrides, alternate greetings popup,
// embedded world link persistence, and delete orchestration.

/**
 * Creates the authoring character operations over injected ports.
 */
export function createCharacterSaveScheduler(debounce: AnyFn, save: AnyFn, timeout: number) {
    return debounce(() => save(), timeout);
}

const authoringMirrorFields: Record<string, string> = {
    character_name_pole: 'name', description_textarea: 'description', creator_notes_textarea: 'creator_notes',
    character_version_textarea: 'character_version', system_prompt_textarea: 'system_prompt',
    post_history_instructions_textarea: 'post_history_instructions', creator_textarea: 'creator',
    tags_textarea: 'tags', scenario_pole: 'scenario', firstmessage_textarea: 'first_message',
    depth_prompt_prompt: 'depth_prompt_prompt', depth_prompt_depth: 'depth_prompt_depth', depth_prompt_role: 'depth_prompt_role',
};

interface AuthoringMirrorDeps {
    document: Document;
    getMode: () => string;
    getDraft: () => AnyRecord;
    getAvatar: () => string;
    save: () => void;
    renderCreatorNotesFragment: (notes: string, avatar: string) => Node;
}

export function createCharacterAuthoringMirror({ document: doc, getMode, getDraft, getAvatar, save, renderCreatorNotesFragment }: AuthoringMirrorDeps) {
    let writeDepth = 0;

    return {
        setInputValue: (selector: string, value: unknown) => {
            const element = doc.querySelector(selector) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
            if (!element) return;
            element.value = toSafeString(value ?? '');
            // Create-mode listeners still need input events during a draft mirror write.
            writeDepth += 1;
            try {
                element.dispatchEvent(new Event('input', { bubbles: true }));
            } finally {
                writeDepth -= 1;
            }
        },
        handleInput: (id: string, value: string) => {
            if (!Object.hasOwn(authoringMirrorFields, id)) return;
            const creating = getMode() === 'create';
            if (creating) {
                getDraft()[authoringMirrorFields[id]] = id === 'depth_prompt_depth' ? Number(value) : value;
            } else if (id !== 'character_name_pole' && !writeDepth) {
                save();
            }
            if (id === 'creator_notes_textarea') {
                const spoiler = doc.getElementById('creator_notes_spoiler');
                if (spoiler) spoiler.replaceChildren(renderCreatorNotesFragment(value, creating ? '' : getAvatar()));
            }
        },
    };
}

// Character shell controls use the existing character operations as their writers.
export function createCharacterCompatibilityBindings(ports: AnyRecord) {
    const { document: doc, DragAndDropHandler } = ports;

    function bindCharacterCardDrop() {
        return new DragAndDropHandler('body', async (files: File[], event: AnyRecord) => {
            if (!files.length) await ports.importFromURL(event.originalEvent.dataTransfer.items, files);
            await ports.processDroppedFiles(files);
        }, { noAnimation: true });
    }

    function bindCharacterControls() {
        doc.getElementById('delete_button')?.addEventListener('click', () => void ports.confirmCharacterDeletion());
        doc.getElementById('dupe_button')?.addEventListener('click', () => void ports.duplicateCharacter());
        doc.getElementById('char-management-dropdown')?.addEventListener('change', async (e: Event) => {
            const targetElement = e.target as HTMLSelectElement;
            const target = targetElement.selectedOptions[0]?.id;
            switch (target) {
                case 'set_character_world': await ports.openCharacterWorldPopup(); break;
                case 'character_action_chat_lorebook': (doc.querySelector('.chat_lorebook_button') as HTMLElement | null)?.click(); break;
                case 'set_chat_character_settings': await ports.setCharacterSettingsOverrides(); break;
                case 'renameCharButton': await ports.renameCharacter(); break;
                case 'import_character_info': await ports.importEmbeddedWorldInfo(); ports.saveCharacterDebounced(); break;
                case 'replace_update': await ports.chooseCharacterReplacement(ports.getCharacterCardTarget(), ports.getCharacterSource()); break;
                case 'import_tags': await ports.importTags(ports.getSelectedCharacter(), { importSetting: ports.tagImportAsk }); break;
                case 'character_action_export': ports.toggleCharacterExportPopup(ports.getVisibleCharacterExportTrigger()); break;
                case 'character_action_duplicate': await ports.duplicateCharacter(); break;
                case 'delete_from_dropdown': await ports.confirmCharacterDeletion(); break;
                default: await ports.emitManagementDropdown(target);
            }
            targetElement.selectedIndex = 0;
        });
    }

    return { bindCharacterCardDrop, bindCharacterControls };
}

export function createCharacterDeleteReconciliation(ports: AnyRecord) {
    return async function removeCharacterFromUI(deletedAvatars: string[] = [], { deleteContext = null }: { deleteContext?: unknown } = {}) {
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

export { createAlternateGreetingsEditor } from './authoring-ops-greetings.ts';

export function createAuthoringCharacterOperations(ports: AnyRecord) {
    const {
        t,
        console: consoleRef = console,
        fetch,
        getRequestHeaders,
        document: doc = document,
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

    const avatarDeps: AnyRecord = {
        consoleRef,
        fetch,
        doc,
        get Popup() { return ports.Popup; },
        get POPUP_TYPE() { return ports.POPUP_TYPE; },
        getBase64Async,
        getThumbnailUrl,
        createOrEditCharacter,
        getCreateSave,
        getAuthoringIdentity,
        getAuthoringMode,
        getAuthoringSource,
        getCharacterCardTarget: () => ports.getCharacterCardTarget(),
    };
    const settingsDeps: AnyRecord = {
        t,
        consoleRef,
        doc,
        get Popup() { return ports.Popup; },
        get POPUP_TYPE() { return ports.POPUP_TYPE; },
        get POPUP_RESULT() { return ports.POPUP_RESULT; },
        get callGenericPopup() { return ports.callGenericPopup; },
        renderTemplateAsync,
        saveMetadata,
        getThisChid,
        getCharactersList,
        getChatMetadata,
    };
    const worldLinkDeps: AnyRecord = {
        fetch,
        getRequestHeaders,
        getCharacterPatchVersion,
        acknowledgeLegacyCharacterWrite,
        setWorldInfoButtonClass,
        getCharactersList,
        getThisChid,
    };

    const buildAvatarList = createCharacterAvatarListRenderer({ document: doc, default_avatar, getThumbnailUrl, INTERACTABLE_CONTROL_CLASS });

    async function handleDeleteCharacter(this_chid: number | string, delete_chats: boolean) {
        const characters = getCharactersList();
        if (characters[this_chid]) {
            await deleteCharacter(characters[this_chid].avatar, { deleteChats: delete_chats });
        }
    }

    return {
        processCharacterAvatarFile: (file: File) => processAuthoringAvatarFile(avatarDeps, file),
        buildAvatarList,
        setCharacterSettingsOverrides: () => runCharacterSettingsOverrides(settingsDeps),
        persistEmbeddedWorldLink: (character: AnyRecord, world: string) => persistAuthoringEmbeddedWorldLink(worldLinkDeps, character, world),
        handleDeleteCharacter,
    };
}

async function processAuthoringAvatarFile(deps: AnyRecord, file: File) {
    const { consoleRef, fetch, doc, Popup, POPUP_TYPE, getBase64Async, getThumbnailUrl, createOrEditCharacter, getCreateSave, getAuthoringIdentity, getAuthoringMode, getAuthoringSource, getCharacterCardTarget } = deps;
    const identity = getAuthoringIdentity();
    const creating = getAuthoringMode() === 'create';
    const avatarKey: string | undefined = creating ? undefined : getAuthoringSource()?.avatar;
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

async function runCharacterSettingsOverrides(deps: AnyRecord) {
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
    const template: HTMLTemplateElement = doc.createElement('template');
    template.innerHTML = await renderTemplateAsync('scenarioOverride');
    const content = template.content;
    const pendingChanges = {
        scenario: scenarioOverrideValue,
        examples: exampleMessagesValue,
        system_prompt: systemPromptValue,
    };

    // Keep edits local until the popup is closed/confirmed
    const scenario = content.querySelector('.chat_scenario') as HTMLTextAreaElement | HTMLInputElement;
    scenario.value = scenarioOverrideValue;
    scenario.addEventListener('input', function () {
        pendingChanges.scenario = String(scenario.value);
    });
    const systemPrompt = content.querySelector('.chat_system_prompt') as HTMLTextAreaElement | HTMLInputElement;
    systemPrompt.value = systemPromptValue;
    systemPrompt.addEventListener('input', function () {
        pendingChanges.system_prompt = String(systemPrompt.value);
    });

    content.querySelector('.remove_scenario_override')?.addEventListener('click', async function () {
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

async function persistAuthoringEmbeddedWorldLink(deps: AnyRecord, character: AnyRecord, world: string) {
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
    const current = getCharactersList().find((card: AnyRecord) => card.avatar === avatar);
    if (current && (current.canonical_card_version === expected || (current === character && !current.canonical_card_version))) {
        current.canonical_card_version = version;
        current.data.extensions ??= {};
        current.data.extensions.world = world;
    }
    if (acknowledgeLegacyCharacterWrite(avatar, expected, version, { world }) && getCharactersList()[getThisChid()]?.avatar === avatar) {
        setWorldInfoButtonClass(getThisChid(), true);
    }
}
