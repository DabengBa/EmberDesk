import toastr from '../notifications.ts';
import { scheduleMainChatMessageListPanelRefresh } from '../chat/main-chat-store.ts';
import { is_send_press } from '../generation/facade.js';
import { characters, this_chid, getCurrentChatId } from './workspace-characters.ts';
import { chatPublicationAccessors, cancelDebouncedChatSave } from '../chat/session-runtime.ts';
import {
    charSetAuxWorlds,
    world_names,
    promptToCreateWorldInfo,
    openWorldInfoEditor,
    publishReactWorldInfoPanelSnapshot,
    loadWorldInfo,
    worldInfoCache,
} from '../world-info/world-info.ts';
import { openBoundWorldInfoBook } from '../world-info/world-info-bound-book.ts';
import { registerWorldInfoUiPorts } from '../world-info/ui-ports.ts';
import { power_user } from '../settings/power-user.ts';
import { delay, getCharaFilename } from '../utils/index.ts';
import { cancelDebouncedMetadataSave } from '../settings/feature-settings.ts';
import { t } from '../i18n/runtime.ts';
import { invalidateMainChatRenderProjection } from '../chat/chat-render-model.ts';
import { createCharacterAuthoringDraft } from './authoring-model.ts';
import { createWorkspacePanelCommandPort } from '../workspace/panel-host.ts';
registerWorldInfoUiPorts({ createWorkspacePanelCommandPort });
import {
    saveCharacterAuthoringFromPayload,
    getOneCharacter,
    openAlternateGreetings,
    openCharacterWorldPopup,
    confirmCharacterDeletion,
    select_selected_character,
} from './character-lifecycle-service.ts';
import { setCharacterExternalMediaAuthorization } from './external-media-authorization.ts';
import { saveChatConditional } from '../chat/chat-ops-service.ts';
import { getRequestHeaders } from '../request-context.ts';
import { runtimeSettingsConflict } from '../settings/runtime.ts';
import { duplicateCharacter } from './library-runtime.ts';
import { getCharacterSource } from './lifecycle-ports.ts';
import {
    getCurrentCharacterAuthoringMode,
    getCharacterCardTarget,
    chooseCharacterReplacement,
} from './authoring-runtime.ts';
import { select_rm_create } from './authoring-selection.ts';

type AnyRecord = Record<string, any>;
type RetireError = Error & { retireAuthorization?: boolean };

function createExternalMediaCommand() {
    return {
        setExternalMediaAllowed: ({ characterId, allowed }: { characterId: string; allowed: boolean }) => setCharacterExternalMediaAuthorization({
            settings: power_user,
            characterId,
            canonicalId: this_chid !== undefined ? characters[Number(this_chid)]?.canonical_id : undefined,
            allowed,
            getCurrentCharacterId: () => (this_chid !== undefined ? characters[Number(this_chid)]?.avatar : undefined),
            getCurrentCharacterCanonicalId: (avatar: string) => characters.find((character: AnyRecord) => character?.avatar === avatar)?.canonical_id,
            save: async ({ characterId, canonicalId, allowed }: { characterId: string; canonicalId: string | null; allowed: boolean }) => {
                if (!canonicalId) throw new Error('Missing canonical character identity');
                const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
                window.addEventListener('beforeunload', warn);
                try {
                    const response = await fetch('/api/settings/character-css-authorization', {
                        method: 'POST', headers: getRequestHeaders(),
                        body: JSON.stringify({ characterId, canonicalId, allowed }), keepalive: true,
                    });
                    if (!response.ok) {
                        const error: RetireError = new Error(`CSS authorization save failed: ${response.status}`);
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
    };
}

function createLifecycleCommands({ persistAuthoringDraftBeforeLegacyAction, processCharacterAvatarFile, toggleCharacterExportPopup, getVisibleCharacterExportTrigger }: AnyRecord) {
    return {
        saveCharacterAuthoring: (payload: AnyRecord) => saveCharacterAuthoringFromPayload(payload),
        processAvatarFile: processCharacterAvatarFile,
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
        duplicateAuthoring: async (payload: AnyRecord) => {
            // Duplicate reads the saved card — persist pending edits first.
            await persistAuthoringDraftBeforeLegacyAction(payload);
            await duplicateCharacter();
            return false;
        },
        exportAuthoring: async (payload: AnyRecord) => {
            // Export reads the saved card — persist pending edits first.
            const avatar = this_chid !== undefined ? characters[Number(this_chid)]?.avatar : undefined;
            const result = await persistAuthoringDraftBeforeLegacyAction(payload);
            if (avatar && this_chid !== undefined && characters[Number(this_chid)]?.avatar === avatar && result && !result.projectionFailed) {
                toggleCharacterExportPopup(getVisibleCharacterExportTrigger(), { avatar, presaved: true });
            }
            return result;
        },
    };
}

function createWorldPopupCommands({ getCharacterWorldDraftIdentity, applyCharacterAuthoringSaveModel, syncAuthoringDraftFromPopups, reopenCharacterAuthoringAfterLegacyPopup }: AnyRecord) {
    return {
        openWorldInfo: async (payload: AnyRecord) => {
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
        openBoundWorldInfo: async (payload: AnyRecord) => {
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
        createBoundWorldInfo: async (payload: AnyRecord) => {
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
            const newName = world_names.find((name: string) => !before.has(name)) ?? null;
            if (newName) {
                await reopenCharacterAuthoringAfterLegacyPopup({ ...payload?.draft, characterWorld: newName });
            }
            return false;
        },
    };
}

function createAuxWorldCommands({ applyCharacterAuthoringSaveModel, syncAuthoringDraftFromPopups, reopenCharacterAuthoringAfterLegacyPopup }: AnyRecord) {
    return {
        setAuxWorldBooks: async (payload: AnyRecord) => {
            // Auxiliary books persist to settings (world_info.charLore) for edit
            // mode and to create_save.extra_books for create mode — both handled
            // inside charSetAuxWorlds via updateAuxBooks.
            const books = Array.isArray(payload?.books)
                ? payload.books.filter((name: unknown): name is string => typeof name === 'string' && name.trim().length > 0)
                : [];
            const fileName = getCurrentCharacterAuthoringMode() === 'edit' && this_chid !== undefined
                ? getCharaFilename(this_chid)
                : '';
            charSetAuxWorlds(fileName, books);
            return false;
        },
        openAlternateGreetings: async (payload: AnyRecord) => {
            applyCharacterAuthoringSaveModel(payload, { submit: false });
            await openAlternateGreetings();
            syncAuthoringDraftFromPopups(payload?.draft);
            await reopenCharacterAuthoringAfterLegacyPopup(payload?.draft);
            return false;
        },
    };
}

function createManagementCommand({ persistAuthoringDraftBeforeLegacyAction, reopenCharacterAuthoringAfterLegacyPopup }: AnyRecord) {
    return {
        runManagementAction: async (payload: AnyRecord) => {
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
            if (option instanceof HTMLOptionElement && dropdown) {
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
    };
}

function createTextReplaceCommands({ persistAuthoringDraftBeforeLegacyAction, replaceCoordination }: AnyRecord) {
    return {
        previewTextReplace: async (payload: AnyRecord) => {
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
        applyTextReplace: async (payload: AnyRecord) => {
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
            // reads and rewrites the same areas.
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
        queryReplaceIntentOutcome: async ({ sessionId, intentId }: { sessionId: string; intentId: string }) => {
            return await replaceCoordination.queryReplaceIntentOutcome({ sessionId, intentId });
        },
    };
}

function createCloseTextReplaceCommand({ queueReactWorldInfoRemount }: AnyRecord) {
    return {
        closeTextReplace: async (payload: AnyRecord) => {
            // Only remount when apply actually wrote — a remount rebuilds the
            // draft from the canonical card and would discard unsaved edits.
            // The chat reload is deferred to close so the modal survives it:
            // reloading mid-apply remounts this panel and kills the dialog.
            const applied = payload?.applied && typeof payload.applied === 'object' ? payload.applied : null;
            if (!applied) {
                return false;
            }
            if (applied.card) {
                const avatarUrl = this_chid !== undefined ? characters[Number(this_chid)]?.avatar : undefined;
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
            const character = applied.card && this_chid !== undefined ? characters[Number(this_chid)] : null;
            return {
                ok: true,
                applied: true,
                ...(character ? { draft: createCharacterAuthoringDraft(character, { mode: 'edit' }) } : {}),
            };
        },
    };
}

export function createCharacterAuthoringReactCommands(deps: AnyRecord) {
    return createWorkspacePanelCommandPort({
        commands: {
            ...createExternalMediaCommand(),
            ...createLifecycleCommands(deps),
            ...createWorldPopupCommands(deps),
            ...createAuxWorldCommands(deps),
            ...createManagementCommand(deps),
            ...createTextReplaceCommands(deps),
            ...createCloseTextReplaceCommand(deps),
        },
        shouldRemount(commandResult: unknown, commandName?: string) {
            // queryReplaceIntentOutcome does not affect the panel; never remount.
            if (commandName === 'queryReplaceIntentOutcome' || commandName === 'setExternalMediaAllowed' || commandName === 'processAvatarFile') {
                return false;
            }
            // Edit-mode saves rebase the React session client-side; remounting on
            // every autosave would reset the draft baseline, collapse the advanced
            // section, and close the field editor mid-typing. Create-mode saves must
            // still remount so the panel flips into edit mode on the new card.
            if (commandName === 'saveCharacterAuthoring') {
                return (commandResult as AnyRecord)?.mode !== 'edit';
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
        remount: deps.remountAuthoringPanel,
    });
}
