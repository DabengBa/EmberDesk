import toastr from '/scripts/notifications.js';
import { publishCharacterAuthoringPanelProps } from '/react/login/workspace/character-authoring-panel.js';
import { scheduleMainChatMessageListPanelRefresh } from '/react/login/workspace/main-chat.js';
import { is_send_press } from '/react/login/workspace/generation-compat.js';
import {
    getAuthoringOwner,
    characters,
    this_chid,
    create_save,
    getThumbnailUrl,
    getCharacterExportPopup,
    getCurrentChatId,
    createAuthoringCharacterOperations,
    createCharacterSaveScheduler,
    createCharacterReplaceCoordination,
} from '/react/login/workspace/characters.js';
import { chatPublicationAccessors, cancelDebouncedChatSave } from '../chat/session-runtime.js';
import { DOMPurify } from '/lib.js';
import {
    checkEmbeddedWorld,
    charSetAuxWorlds,
    world_info,
    world_names,
    setWorldInfoButtonClass,
    promptToCreateWorldInfo,
    openWorldInfoEditor,
    publishReactWorldInfoPanelSnapshot,
    loadWorldInfo,
    worldInfoCache,
} from '/scripts/world-info.js';
import { openBoundWorldInfoBook } from '/scripts/world-info-bound-book.js';
import { createWorldInfoMountScheduler } from '/scripts/world-info-workbench-service.js';
import { power_user } from '/scripts/power-user.js';
import { debounce, delay, getCharaFilename, waitUntilCondition, getBase64Async, flashHighlight } from '/scripts/utils.js';
import { cancelDebouncedMetadataSave } from '/scripts/feature-settings.js';
import { t } from '/scripts/i18n.js';
import { formatCreatorNotes } from '/scripts/chats.js';
import { POPUP_RESULT, POPUP_TYPE, Popup, callGenericPopup } from '/scripts/popup.js';
import { renderTemplateAsync } from '/scripts/templates.js';
import { INTERACTABLE_CONTROL_CLASS } from '/scripts/keyboard.js';
import { invalidateMainChatRenderProjection } from '/react/login/workspace/chat-render-model.js';
import { chat_metadata, getChatMetadataSession } from '/react/login/workspace/chat-state.js';
import { accountStorage } from '/scripts/util/AccountStorage.js';
import { event_types, eventSource } from '/scripts/events.js';
import {
    createCharacterAuthoringDraft,
    createCharacterAuthoringDraftFromCreateState,
    getCharacterAuthoringDirtyFields,
} from '/scripts/character-authoring.js';
import { createWorkspacePanelCommandPort } from '/scripts/workspace-panel-host-controller.js';
import {
    acknowledgeLegacyCharacterWrite,
    createOrEditCharacter,
    deleteCharacter,
    getOneCharacter,
    openAlternateGreetings,
    openCharacterWorldPopup,
    getCharacterAuthoringMirror,
    getCharacterFileOperations,
    confirmCharacterDeletion,
    saveCharacterAuthoringFromPayload,
    select_selected_character,
    selectRightMenuWithAnimation,
    setLegacyCharacterShellVisibility,
    setCharacterSelectionVisibility,
} from '/scripts/character-lifecycle-service.js';
import { isCharacterExternalMediaAllowed } from '/scripts/external-media-policy.js';
import { setCharacterExternalMediaAuthorization } from '/scripts/character-external-media-authorization.js';
import { saveChatConditional, saveMetadata } from '/scripts/chat-ops-service.js';
import { createCharacterListEntitySnapshot } from '/scripts/character-list-render-state.js';
import { getRequestHeaders } from '/scripts/request-context.js';
import { getCharacterPatchVersion } from '/scripts/character-version.js';
import { runtimeSettingsConflict, reactRuntimePort } from '../settings/runtime.js';
import { DEFAULT_SAVE_EDIT_TIMEOUT, default_avatar } from '/scripts/constants.js';
import { getWorkspaceReactFeatures } from '../../components/main-chat/main-chat-runtime.js';
import {
    getEntitiesList,
    per_page_default,
    requestCharacterListPage,
    importFlashTimeout,
    writeImportFlashTimeout,
    writeCurrentCharacterListEntitySnapshot,
    duplicateCharacter,
} from './library-runtime.js';
import { writeFavChChecked, getCharacterSource, setMenuType, setCharacterId } from './lifecycle-ports.js';

const authoringOwner = getAuthoringOwner();

function getCurrentCharacterAuthoringMode() {
    return document.getElementById('form_create')?.getAttribute('actiontype') === 'editcharacter' ? 'edit' : 'create';
}

const getCharacterWorldDraftIdentity = () => authoringOwner.getAuthoringIdentity();

function getCurrentCharacterAuthoringSource() {
    return getCurrentCharacterAuthoringMode() === 'edit' && this_chid !== undefined && characters[this_chid]
        ? characters[this_chid]
        : null;
}

function hideLegacyCharacterAuthoringEditor(hidden) {
    const form = document.getElementById('form_create');
    if (!(form instanceof HTMLElement)) {
        return;
    }

    form.hidden = hidden;
    form.setAttribute('aria-hidden', hidden ? 'true' : 'false');
    form.dataset.legacyCharacterAuthoringHiddenByReact = hidden ? 'true' : 'false';
}

function getCharacterAuthoringReactBridgeState(stateOverrides = {}) {
    const mode = getCurrentCharacterAuthoringMode();
    const sourceCharacter = getCurrentCharacterAuthoringSource();
    const sourceDraft = mode === 'edit'
        ? createCharacterAuthoringDraft(sourceCharacter ?? {}, { mode })
        : createCharacterAuthoringDraftFromCreateState(create_save, { mode });
    const draft = stateOverrides?.draft && typeof stateOverrides.draft === 'object'
        ? createCharacterAuthoringDraft(stateOverrides.draft, { mode })
        : sourceDraft;
    const title = draft.name.trim() || String(document.getElementById('character_popup-button-h3')?.textContent || '').trim();

    return {
        mode,
        title: title || (mode === 'edit' ? 'Character Authoring' : 'New Character'),
        subtitle: 'Character draft',
        dirty: getCharacterAuthoringDirtyFields(sourceDraft, draft).length > 0,
        draft,
        externalMediaAllowed: mode === 'edit' && isCharacterExternalMediaAllowed(power_user, sourceCharacter?.avatar, sourceCharacter?.canonical_id),
        avatarUrl: mode === 'create' ? create_save.avatar?.preview ?? '' : draft.avatar ? getThumbnailUrl('avatar', draft.avatar) : '',
        tokenSummary: {
            total: String(document.getElementById('result_info_total_tokens')?.textContent || '').trim(),
            permanent: String(document.getElementById('result_info_permanent_tokens')?.textContent || '').trim(),
        },
        unsupportedFields: Array.isArray(draft.unsupportedFields) ? [...draft.unsupportedFields] : [],
        managementActions: getCharacterManagementDropdownActions(),
        worldNames: Array.isArray(world_names) ? [...world_names] : [],
        auxWorldNames: getAuthoringAuxWorldNames(mode),
    };
}

/**
 * Auxiliary world books for the character being authored. Edit mode reads
 * world_info.charLore (keyed by the avatar-derived file name); create mode
 * reads the pending create_save.extra_books.
 */
function getAuthoringAuxWorldNames(mode) {
    if (mode === 'edit') {
        const fileName = this_chid !== undefined ? getCharaFilename(this_chid) : '';
        const entry = world_info?.charLore?.find(e => e.name === fileName);
        return Array.isArray(entry?.extraBooks) ? [...entry.extraBooks] : [];
    }
    return Array.isArray(create_save?.extra_books) ? [...create_save.extra_books] : [];
}

/**
 * Projects the live #char-management-dropdown options (including extension-injected
 * entries) into the React "More" action menu. The hidden select stays the
 * compatibility host; this only reads its options.
 */
function getCharacterManagementDropdownActions() {
    const dropdown = document.getElementById('char-management-dropdown');
    if (!(dropdown instanceof HTMLSelectElement)) {
        return [];
    }
    return Array.from(dropdown.options)
        // React owns the advanced fields; projecting the legacy advanced
        // editor would expose a second visible editing surface for them.
        .filter(option => option instanceof HTMLOptionElement && option.id)
        .map(option => ({
            id: option.id,
            label: option.textContent?.trim() || option.id,
            danger: option.classList.contains('red_button'),
            editAction: option.classList.contains('character-detail-edit-action'),
        }));
}

function applyCharacterAuthoringSaveModel(saveModel = {}, { submit: _submit = true } = {}) {
    const { setInputValue: setAuthoringInputValue } = getCharacterAuthoringMirror();
    const fields = saveModel.fields || {};
    const extensions = saveModel.extensions || {};
    setAuthoringInputValue('#character_name_pole', fields.name);
    setAuthoringInputValue('#avatar_url_pole', fields.avatar);
    setAuthoringInputValue('#description_textarea', fields.description);
    setAuthoringInputValue('#scenario_pole', fields.scenario);
    setAuthoringInputValue('#firstmessage_textarea', fields.first_mes);
    setAuthoringInputValue('#creator_notes_textarea', fields.creator_notes);
    setAuthoringInputValue('#system_prompt_textarea', fields.system_prompt);
    setAuthoringInputValue('#post_history_instructions_textarea', fields.post_history_instructions);
    setAuthoringInputValue('#creator_textarea', fields.creator);
    setAuthoringInputValue('#character_version_textarea', fields.character_version);
    setAuthoringInputValue('#tags_textarea', Array.isArray(fields.tags) ? fields.tags.join(', ') : '');
    setAuthoringInputValue('#character_world', extensions.world);
    setAuthoringInputValue('#depth_prompt_prompt', extensions.depth_prompt?.prompt);
    setAuthoringInputValue('#depth_prompt_depth', extensions.depth_prompt?.depth);
    setAuthoringInputValue('#depth_prompt_role', extensions.depth_prompt?.role);
    updateFavButtonState(Boolean(fields.fav));
    create_save.world = String(extensions.world || '');
    create_save.alternate_greetings = Array.isArray(fields.alternate_greetings) ? [...fields.alternate_greetings] : [];
    create_save.extensions = {
        ...(create_save.extensions && typeof create_save.extensions === 'object' ? create_save.extensions : {}),
        world: String(extensions.world || ''),
        depth_prompt: extensions.depth_prompt || {},
    };

    // Direct API save owns writes; submit flag is ignored.
}

/**
 * Makes the pending React draft visible to a legacy action. In edit mode the
 * draft is persisted outright (returns the save result) so that actions which read or
 * mutate the server-side card — rename, export, duplicate, lore import — work
 * on current data, and a fresh remount won't regress them. On failure the
 * draft is only mirrored into the hidden form as before.
 */
async function persistAuthoringDraftBeforeLegacyAction(payload) {
    if (!(payload?.fields || payload?.extensions)) {
        return false;
    }

    if (getCurrentCharacterAuthoringMode() !== 'edit') {
        applyCharacterAuthoringSaveModel(payload, { submit: false });
        return false;
    }
    try {
        const result = await saveCharacterAuthoringFromPayload(payload);
        return result?.ok ? result : false;
    } catch {
        applyCharacterAuthoringSaveModel(payload, { submit: false });
        return false;
    }
}

function syncAuthoringDraftFromPopups(draft) {
    if (!draft || typeof draft !== 'object') {
        return draft;
    }
    const editMode = getCurrentCharacterAuthoringMode() === 'edit';
    const sourceCharacter = editMode ? getCurrentCharacterAuthoringSource() : null;
    // The greetings popup mutates characters[chid].data.alternate_greetings in edit
    // mode and create_save.alternate_greetings in create mode.
    const greetingSource = editMode
        ? sourceCharacter?.data?.alternate_greetings ?? create_save.alternate_greetings
        : create_save.alternate_greetings;
    draft.alternateGreetings = Array.isArray(greetingSource) ? [...greetingSource] : [];
    // charUpdatePrimaryWorld mirrors the latest selection into #character_world.
    const worldValue = String(document.getElementById('character_world')?.value ?? '')
        || String(editMode ? sourceCharacter?.data?.extensions?.world ?? '' : create_save.world ?? '');
    draft.characterWorld = worldValue;
    return draft;
}

async function reopenCharacterAuthoringAfterLegacyPopup(draft) {
    await publishReactCharacterAuthoringSnapshot({ draft });
}

function queueReactCharacterAuthoringRemount() {
    window.setTimeout(() => {
        void publishReactCharacterAuthoringSnapshot();
    }, 0);
}

function queueReactWorldInfoRemount() {
    if (document.getElementById('WorldInfo')?.classList.contains('openDrawer')) {
        window.setTimeout(() => void publishReactWorldInfoPanelSnapshot(), 0);
    }
}

export function installCharacterAuthoringEvents() {
    eventSource.on(event_types.WORLDINFO_SETTINGS_UPDATED, () => {
        queueReactWorldInfoRemount();
    });
    [
        event_types.SETTINGS_UPDATED,
        event_types.CHARACTER_EDITED,
    ].forEach(eventName => eventSource.on(eventName, invalidateMainChatRenderProjection));
}

function getCharacterAuthoringReactCommands() {
    return createWorkspacePanelCommandPort({
        commands: {
            saveCharacterAuthoring: payload => saveCharacterAuthoringFromPayload(payload),
            processAvatarFile: processCharacterAvatarFile,
            setExternalMediaAllowed: ({ characterId, allowed }) => setCharacterExternalMediaAuthorization({
                settings: power_user,
                characterId,
                canonicalId: characters[this_chid]?.canonical_id,
                allowed,
                getCurrentCharacterId: () => characters[this_chid]?.avatar,
                getCurrentCharacterCanonicalId: avatar => characters.find(character => character?.avatar === avatar)?.canonical_id,
                save: async ({ characterId, canonicalId, allowed }) => {
                    if (!canonicalId) throw new Error('Missing canonical character identity');
                    const warn = event => { event.preventDefault(); event.returnValue = ''; };
                    window.addEventListener('beforeunload', warn);
                    try {
                        const response = await fetch('/api/settings/character-css-authorization', {
                            method: 'POST', headers: getRequestHeaders(),
                            body: JSON.stringify({ characterId, canonicalId, allowed }), keepalive: true,
                        });
                        if (!response.ok) {
                            const error = new Error(`CSS authorization save failed: ${response.status}`);
                            // 404 means the avatar/canonical identity is gone
                            // (renamed or deleted in another tab); this save can
                            // never succeed, so a rollback must not restore it.
                            if (response.status === 404) error.retireAuthorization = true;
                            throw error;
                        }
                        const data = await response.json();
                        runtimeSettingsConflict.observeRevision(data.settings_revision);
                    } catch (error) {
                        toastr.error(t`Settings could not be saved.`);
                        throw error;
                    } finally {
                        window.removeEventListener('beforeunload', warn);
                    }
                },
                refresh: () => {
                    invalidateMainChatRenderProjection();
                    scheduleMainChatMessageListPanelRefresh();
                },
            }),
            cancelAuthoring: () => {
                if (getCurrentCharacterAuthoringMode() === 'edit' && this_chid !== undefined) {
                    select_selected_character(this_chid, { switchMenu: false });
                } else {
                    select_rm_create({ switchMenu: false });
                }
                return false;
            },
            deleteAuthoring: () => {
                void confirmCharacterDeletion();
                return false;
            },
            duplicateAuthoring: async payload => {
                // Duplicate reads the saved card — persist pending edits first.
                await persistAuthoringDraftBeforeLegacyAction(payload);
                await duplicateCharacter();
                return false;
            },
            exportAuthoring: async payload => {
                // Export reads the saved card — persist pending edits first.
                const avatar = characters[this_chid]?.avatar;
                const result = await persistAuthoringDraftBeforeLegacyAction(payload);
                if (avatar && characters[this_chid]?.avatar === avatar && result && !result.projectionFailed) {
                    toggleCharacterExportPopup(getVisibleCharacterExportTrigger(), { avatar, presaved: true });
                }
                return result;
            },
            openWorldInfo: async payload => {
                const identity = getCharacterWorldDraftIdentity();
                applyCharacterAuthoringSaveModel(payload, { submit: false });
                // Popups operate on cloned templates + create_save/characters[chid].data
                // and read the form via FormData — all fine while #form_create stays
                // hidden. Unhiding would flash the legacy editor under the React panel.
                await openCharacterWorldPopup();
                if (identity !== getCharacterWorldDraftIdentity()) return false;
                // The popup writes back to legacy stores; pull them into the React
                // draft so the remount doesn't lose popup edits.
                syncAuthoringDraftFromPopups(payload?.draft);
                await reopenCharacterAuthoringAfterLegacyPopup(payload?.draft);
                return false;
            },
            openBoundWorldInfo: async payload => {
                // Opens the book this card is bound to, not the general panel and
                // not the binding popup. An absent or dangling binding resolves to
                // '' and does nothing — the React button is disabled for it, so a
                // mismatch here means no book to open rather than a fallback.
                const openedBookName = await openBoundWorldInfoBook({
                    boundName: payload?.draft?.characterWorld,
                    worldNames: world_names,
                    openEditor: openWorldInfoEditor,
                });
                if (openedBookName) {
                    // The editor selection lives in workbench session state, which
                    // the mounted React host only reads on mount. Without this the
                    // drawer opens on the empty option while the legacy mirror (and
                    // the session) already point at the bound book.
                    await publishReactWorldInfoPanelSnapshot();
                }
                return false;
            },
            createBoundWorldInfo: async payload => {
                // Creates a world book via the legacy name prompt, then remounts
                // with the draft merged (not rebuilt from the saved card) so the
                // new binding lands while in-flight edits survive. Returning a
                // bare name would let the command port remount draftless and
                // wipe them — the reopen helper mirrors the popup flow.
                const before = new Set(world_names);
                const created = await promptToCreateWorldInfo();
                if (!created) {
                    return false;
                }
                const newName = world_names.find(name => !before.has(name)) ?? null;
                if (newName) {
                    await reopenCharacterAuthoringAfterLegacyPopup({ ...(payload?.draft ?? {}), characterWorld: newName });
                }
                return false;
            },
            setAuxWorldBooks: async payload => {
                // Auxiliary books persist to settings (world_info.charLore) for edit
                // mode and to create_save.extra_books for create mode — both handled
                // inside charSetAuxWorlds via updateAuxBooks.
                const books = Array.isArray(payload?.books)
                    ? payload.books.filter(name => typeof name === 'string' && name.trim().length > 0)
                    : [];
                const fileName = getCurrentCharacterAuthoringMode() === 'edit' && this_chid !== undefined
                    ? getCharaFilename(this_chid)
                    : '';
                charSetAuxWorlds(fileName, books);
                return false;
            },
            openAlternateGreetings: async payload => {
                applyCharacterAuthoringSaveModel(payload, { submit: false });
                await openAlternateGreetings();
                syncAuthoringDraftFromPopups(payload?.draft);
                await reopenCharacterAuthoringAfterLegacyPopup(payload?.draft);
                return false;
            },
            runManagementAction: async payload => {
                const actionId = String(payload?.actionId ?? '');
                if (!actionId) {
                    return false;
                }
                if (actionId === 'replace_update') {
                    const target = getCharacterCardTarget();
                    const source = getCharacterSource(this_chid);
                    if (target.avatar) await chooseCharacterReplacement(target, source);
                    return false;
                }
                // Push the draft into the hidden form so legacy actions read current
                // values. In edit mode, persist it outright first: actions like rename
                // or lore import mutate characters[chid] server-side, and remounting
                // the stale draft afterwards would let the next autosave overwrite
                // the action's result.
                const draftPersisted = await persistAuthoringDraftBeforeLegacyAction(payload);
                const dropdown = document.getElementById('char-management-dropdown');
                const option = dropdown?.querySelector?.(`option[id="${CSS.escape(actionId)}"]`);
                if (option instanceof HTMLOptionElement) {
                    option.selected = true;
                    dropdown.dispatchEvent(new Event('change', { bubbles: true }));
                    // Let the synchronous prefix of the legacy change handler settle.
                    await delay(0);
                }
                // Fresh remount when the draft was persisted: picks up both the saved
                // edits and whatever the management action mutated. On pre-save
                // failure keep the live draft so unsaved edits survive the action.
                await reopenCharacterAuthoringAfterLegacyPopup(draftPersisted ? undefined : payload?.draft);
                return false;
            },
            previewTextReplace: async payload => {
                // Preview reads the saved card — persist pending edits first so the
                // match list reflects what the user sees in the draft.
                const saved = payload?.skipAuthoringSave ? null : await persistAuthoringDraftBeforeLegacyAction(payload);
                if (!payload?.skipAuthoringSave && !saved) {
                    return { ok: false, reason: 'character_save_failed' };
                }
                if (payload?.areas?.chats === 'current' && !is_send_press && !await saveChatConditional()) {
                    return { ok: false, reason: 'chat_save_failed', ...(saved ? { authoringSave: saved } : {}) };
                }
                const result = await replaceCoordination.requestCharacterTextReplace('/api/characters/text-replace/preview', payload);
                return saved ? { ...result, authoringSave: saved } : result;
            },
            applyTextReplace: async payload => {
                // A generation in flight would race the chat rewrite — the in-memory
                // chat array is stale the moment apply commits, and the next autosave
                // would clobber the replacement.
                if (is_send_press) {
                    toastr.warning('Generation is in progress — wait for it to finish (or stop it) before applying replacements.');
                    return { ok: false, reason: 'generation_in_flight' };
                }
                const saved = payload?.skipAuthoringSave ? null : await persistAuthoringDraftBeforeLegacyAction(payload);
                if (!payload?.skipAuthoringSave && !saved) {
                    return { ok: false, reason: 'character_save_failed' };
                }
                // Flush any pending chat and metadata debounce saves so that
                // in-memory changes land in canonical before the replacement
                // reads and rewrites the same areas. cancelDebouncedChatSave
                // only cancels the timer; flush by awaiting saveChatConditional.
                // Only flush when the chat area is actually being replaced —
                // flushing unconditionally would hang under frozen-clock tests
                // that don't touch the chat.
                if (payload?.areas?.chats === 'current') {
                    cancelDebouncedChatSave();
                    cancelDebouncedMetadataSave();
                    if (!await saveChatConditional()) return { ok: false, reason: 'chat_save_failed', ...(saved ? { authoringSave: saved } : {}) };
                }
                // Create a coordination intent so that a lost response can be
                // recovered by checking the original intent without resending apply.
                const avatarUrl = String(payload?.fields?.avatar ?? payload?.draft?.avatar ?? '');
                const chatFile = String(getCurrentChatId() ?? '');
                const card = !!(payload?.areas?.card);
                const chatSelected = payload?.areas?.chats === 'current';
                const worldSelected = !!(payload?.areas?.worldBook);
                const worldName = String(payload?.worldName ?? '');
                const coordination = await replaceCoordination.createReplaceIntent({ avatarUrl, chatFile, worldName, card, chatSelected, worldSelected });
                if (!coordination) return { ok: false, reason: 'replace_intent_unavailable', ...(saved ? { authoringSave: saved } : {}) };
                const result = await replaceCoordination.requestCharacterTextReplace('/api/characters/text-replace/apply', { ...payload, coordination });
                return { ...result, _coordination: coordination, ...(saved ? { authoringSave: saved } : {}) };
            },
            closeTextReplace: async payload => {
                // Only remount when apply actually wrote — a remount rebuilds the
                // draft from the canonical card and would discard unsaved edits.
                // The chat reload is deferred to close so the modal survives it:
                // reloading mid-apply remounts this panel and kills the dialog.
                const applied = payload?.applied && typeof payload.applied === 'object' ? payload.applied : null;
                if (!applied) {
                    return false;
                }
                if (applied.card) {
                    const avatarUrl = characters[this_chid]?.avatar;
                    try {
                        if (!avatarUrl || !await getOneCharacter(avatarUrl)) return { ok: false, reason: 'character_refresh_failed' };
                    } catch {
                        return { ok: false, reason: 'character_refresh_failed' };
                    }
                }
                if (applied.chat) {
                    // The in-memory chat is stale now; reload before the next
                    // autosave writes it back over the replaced content.
                    if (!await chatPublicationAccessors.refreshAfterCharacterTextReplace()) {
                        return { ok: false, reason: 'chat_refresh_failed' };
                    }
                }
                if (applied.worldBook) {
                    const name = payload?.worldName;
                    if (name) {
                        worldInfoCache.delete(name);
                        try {
                            if (!await loadWorldInfo(name)) return { ok: false, reason: 'world_book_refresh_failed' };
                        } catch {
                            return { ok: false, reason: 'world_book_refresh_failed' };
                        }
                    }
                    queueReactWorldInfoRemount();
                }
                const character = applied.card ? characters[this_chid] : null;
                return {
                    ok: true,
                    applied: true,
                    ...(character ? { draft: createCharacterAuthoringDraft(character, { mode: 'edit' }) } : {}),
                };
            },
            queryReplaceIntentOutcome: async ({ sessionId, intentId }) => {
                return await replaceCoordination.queryReplaceIntentOutcome({ sessionId, intentId });
            },
        },
        shouldRemount(commandResult, commandName) {
            // queryReplaceIntentOutcome does not affect the panel; never remount.
            if (commandName === 'queryReplaceIntentOutcome' || commandName === 'setExternalMediaAllowed' || commandName === 'processAvatarFile') {
                return false;
            }
            // Edit-mode saves rebase the React session client-side; remounting on
            // every autosave would reset the draft baseline, collapse the advanced
            // section, and close the field editor mid-typing. Create-mode saves must
            // still remount so the panel flips into edit mode on the new card.
            if (commandName === 'saveCharacterAuthoring') {
                return commandResult?.mode !== 'edit';
            }
            // Preview/apply keep the find & replace dialog open; the dialog itself
            // refreshes from canonical on close and installs that draft itself.
            if (commandName === 'previewTextReplace' || commandName === 'applyTextReplace') {
                return false;
            }
            // A failed close must keep the dialog and the draft it protects;
            // remounting here would rebuild the panel from the pre-apply card.
            if (commandName === 'closeTextReplace') {
                return false;
            }
            return commandResult !== false;
        },
        shouldRemountOnError() {
            // Keep the React draft available for an actionable retry.
            return false;
        },
        remount: () => {
            hideLegacyCharacterAuthoringEditor(true);
            void publishReactCharacterAuthoringSnapshot();
        },
    });
}

const publishReactCharacterAuthoringSnapshot = createWorldInfoMountScheduler(async (stateOverrides = undefined) => {
    const features = getWorkspaceReactFeatures();
    if (!features?.reactPanels?.characterAuthoring) {
        // Sole-owner surface: never re-enable legacy form as product fallback.
        hideLegacyCharacterAuthoringEditor(true);
        return {
            kind: 'characterAuthoring',
            mounted: false,
            reason: 'feature-disabled',
            status: 'fallback',
        };
    }

    const state = getCharacterAuthoringReactBridgeState(stateOverrides ?? {});
    publishCharacterAuthoringPanelProps({
        state,
        commands: getCharacterAuthoringReactCommands(),
        runtime: reactRuntimePort,
    });

    // Always hide legacy form; React is the only editable owner.
    hideLegacyCharacterAuthoringEditor(true);
    // The gates in selectRightMenuWithAnimation/showWorkspaceChildSlotContent run
    // before the async snapshot settles, so hide the legacy tab title here too.
    setLegacyCharacterShellVisibility('#rm_button_selected_ch h2', false);
    // Keep the legacy build-failure marker contract: the declarative React host
    // owns the panel, so a build failure is published through the typed snapshot
    // rather than an imperative mount fallback.
    const buildErrorMarker = 'data-react-authoring-build-error';
    setLegacyCharacterShellVisibility(`[${buildErrorMarker}]`, false);
    return {
        kind: 'characterAuthoring',
        mounted: true,
        status: 'mounted',
    };
});

const {
    toggleCharacterExportPopup,
    getVisibleCharacterExportTrigger,
} = getCharacterExportPopup();

export const saveCharacterDebounced = createCharacterSaveScheduler(debounce, createOrEditCharacter, DEFAULT_SAVE_EDIT_TIMEOUT);

/**
 * Crops a file for the current authoring session without modifying the saved card identity.
 * @param {File} file
 * @returns {Promise<string|undefined>}
 */
async function processCharacterAvatarFile(file) {
    return await authoringCharacterOperations.processCharacterAvatarFile(file);
}

export function select_rm_info(type, charId, previousCharId = null) {
    if (!type) {
        toastr.error(t`Invalid process (no 'type')`);
        return;
    }
    const displayName = String(charId).replace('.png', '');

    if (type === 'char_delete') {
        toastr.warning(t`Character Deleted: ${displayName}`);
    }
    if (type === 'char_create') {
        toastr.success(t`Character Created: ${displayName}`);
    }
    if (type === 'char_import') {
        toastr.success(t`Character Imported: ${displayName}`);
    }

    selectRightMenuWithAnimation('rm_characters_block');

    // Set a timeout so multiple flashes don't overlap
    clearTimeout(importFlashTimeout);
    writeImportFlashTimeout(setTimeout(function () {
        if (type === 'char_import' || type === 'char_create' || type === 'char_import_no_toast') {
            // Find the page at which the character is located
            const avatarFileName = charId;
            const charData = getEntitiesList({ doFilter: true });
            const charIndex = charData.findIndex((x) => x?.item?.avatar?.startsWith(avatarFileName));

            if (charIndex === -1) {
                console.log(`Could not find character ${charId} in the list`);
                return;
            }

            try {
                const perPage = Number(accountStorage.getItem('Characters_PerPage')) || per_page_default;
                const page = Math.floor(charIndex / perPage) + 1;
                const selector = `#rm_print_characters_block [title*="${avatarFileName}"]`;
                // Rebuild the page entities via the React pager path and refresh the cached snapshot,
                // so the waitUntilCondition poll sees the row once rendering completes.
                writeCurrentCharacterListEntitySnapshot(createCharacterListEntitySnapshot(charData));
                void requestCharacterListPage(page);

                waitUntilCondition(() => document.querySelector(selector) !== null).then(() => {
                    const elements = [...new Set(Array.from(document.querySelectorAll(selector), match => match.parentElement).filter(Boolean))];

                    if (elements.length === 0) {
                        console.log(`Could not find element for character ${charId}`);
                        return;
                    }

                    const firstParent = elements[0].parentElement;
                    if (!firstParent) return;
                    const scrollOffset = elements[0].getBoundingClientRect().top - firstParent.getBoundingClientRect().top;
                    const parents = new Set(elements.map(element => element.parentElement).filter(Boolean));
                    for (const parent of parents) parent.scrollTop = scrollOffset;
                    for (const element of elements) flashHighlight(element, 5000);
                });
            } catch (e) {
                console.error(e);
            }
        }
    }, 250));

    if (previousCharId) {
        const newId = characters.findIndex((x) => x.avatar == previousCharId);
        if (newId >= 0) {
            setCharacterId(newId);
        }
    }
}

/**
 * Selects the right menu for creating a new character.
 * @param {object} [options] Options for the switch
 * @param {boolean} [options.switchMenu=true] Whether to switch the menu
 */
function select_rm_create({ switchMenu = true } = {}) {
    if (switchMenu) {
        setMenuType('create');
    }


    if (switchMenu) {
        selectRightMenuWithAnimation('rm_ch_create_block');
    }

    setCharacterSelectionVisibility('#set_chat_character_settings', false);
    for (const id of ['delete_button_div', 'delete_button', 'export_button', 'world_button']) {
        const element = document.getElementById(id);
        if (element) element.style.display = 'none';
    }
    const createLabel = document.getElementById('create_button_label');
    if (createLabel) createLabel.style.display = '';
    document.getElementById('create_button')?.setAttribute('value', 'Create');
    setCharacterSelectionVisibility('#dupe_button', false);
    setCharacterSelectionVisibility('.character-detail-edit-action', false);

    //create text poles
    for (const id of ['rm_button_back', 'character_import_button']) {
        const element = document.getElementById(id);
        if (element) element.style.display = '';
    }
    const title = document.getElementById('character_popup-button-h3');
    if (title) title.textContent = 'Create character';
    const setCreateMirrorValues = values => {
        for (const [id, value] of Object.entries(values)) {
            const element = document.getElementById(id);
            if (element) element.value = String(value ?? '');
        }
    };
    setCreateMirrorValues({
        character_name_pole: create_save.name, description_textarea: create_save.description,
        character_world: create_save.world, creator_notes_textarea: create_save.creator_notes,
    });
    const notes = document.getElementById('creator_notes_spoiler');
    // CSS was already scoped by formatCreatorNotes; preserve its style elements
    // while sanitizing the resulting HTML at the final insertion boundary.
    if (notes) notes.innerHTML = DOMPurify.sanitize(formatCreatorNotes(create_save.creator_notes, ''), { ADD_TAGS: ['style'], FORCE_BODY: true });
    setCreateMirrorValues({
        post_history_instructions_textarea: create_save.post_history_instructions, system_prompt_textarea: create_save.system_prompt,
        tags_textarea: create_save.tags, creator_textarea: create_save.creator, character_version_textarea: create_save.character_version,
        firstmessage_textarea: create_save.first_message, scenario_pole: create_save.scenario,
        depth_prompt_prompt: create_save.depth_prompt_prompt, depth_prompt_depth: create_save.depth_prompt_depth,
        depth_prompt_role: create_save.depth_prompt_role, character_json_data: '',
    });
    const avatar = document.getElementById('avatar_div');
    if (avatar) avatar.style.display = 'flex';
    document.getElementById('avatar_load_preview')?.setAttribute('src', create_save.avatar?.preview ?? default_avatar);
    const rename = document.getElementById('renameCharButton');
    if (rename) rename.style.display = 'none';
    document.getElementById('name_div')?.classList.remove('displayNone');
    document.getElementById('name_div')?.classList.add('displayBlock');
    document.querySelectorAll('.open_alternate_greetings').forEach(control => { control.dataset.chid = '-1'; });
    const worldControl = document.getElementById('set_character_world');
    if (worldControl) worldControl.dataset.chid = '-1';
    setWorldInfoButtonClass(undefined, !!create_save.world);
    updateFavButtonState(false);
    checkEmbeddedWorld();

    document.getElementById('form_create')?.setAttribute('actiontype', 'createcharacter');
    setCharacterSelectionVisibility('.form_create_bottom_buttons_block .chat_lorebook_button', false);
}

/**
 * Updates the state of the favorite button based on the provided state.
 * @param {boolean} state Whether the favorite button should be on or off.
 */
function updateFavButtonState(state) {
    // Update global state of the flag
    // TODO: This is bad and needs to be refactored.
    writeFavChChecked(state);
    const checkbox = /** @type {HTMLInputElement|null} */ (document.getElementById('fav_checkbox'));
    if (checkbox) checkbox.checked = Boolean(state);
    const button = document.getElementById('favorite_button');
    if (button) {
        // jQuery toggleClass(name, nonBoolean) toggles rather than forcing.
        if (typeof state === 'boolean') button.classList.toggle('fav_on', state);
        else button.classList.toggle('fav_on');
        button.classList.toggle('fav_off', !state);
    }
}

export async function setCharacterSettingsOverrides() {
    return await authoringCharacterOperations.setCharacterSettingsOverrides();
}

/**
 * Imports supported files dropped into the app window.
 * @param {File[]} files Array of files to process
 * @param {Map<File, string>} [data] Extra data to pass to the import function
 * @returns {Promise<string[]>} Saved avatar filenames
 */
export async function processDroppedFiles(files, data = new Map()) {
    return await getCharacterFileOperations().processDroppedFiles(files, data);
}

const authoringCharacterOperations = createAuthoringCharacterOperations({
    toastr,
    t,
    fetch,
    getRequestHeaders,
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
    getThisChid: () => this_chid,
    getCharactersList: () => characters,
    getCreateSave: () => create_save,
    getChatMetadata: () => chat_metadata,
    getAuthoringIdentity: () => getCharacterWorldDraftIdentity(),
    getAuthoringMode: getCurrentCharacterAuthoringMode,
    getAuthoringSource: getCurrentCharacterAuthoringSource,
    getCharacterCardTarget,
});

const replaceCoordination = createCharacterReplaceCoordination({
    fetch: (...args) => fetch(...args),
    getRequestHeaders: (...args) => getRequestHeaders(...args),
    randomUUID: () => crypto.randomUUID(),
    getCurrentChatId: () => getCurrentChatId(),
});

function openCharacterFilePicker() {
    getCharacterFileOperations().openCharacterFilePicker();
}

function getCharacterCardTarget() {
    return { avatar: characters[this_chid]?.avatar, chat: getCurrentChatId(), session: getChatMetadataSession(chat_metadata) };
}

async function chooseCharacterReplacement(target, source) {
    return await getCharacterFileOperations().chooseCharacterReplacement(target, source);
}

export {
    authoringOwner,
    getCurrentCharacterAuthoringMode,
    getCharacterWorldDraftIdentity,
    getCurrentCharacterAuthoringSource,
    applyCharacterAuthoringSaveModel,
    queueReactCharacterAuthoringRemount,
    publishReactCharacterAuthoringSnapshot,
    select_rm_create,
    updateFavButtonState,
    authoringCharacterOperations,
    openCharacterFilePicker,
    getCharacterCardTarget,
};
