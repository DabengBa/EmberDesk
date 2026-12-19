import notificationOwner from '../../compat/workspace-notifications.js';
import { reloadCurrentChat } from '../chat/chat-ops-service.js';
import { openWorkspacePopupPanel } from '../../compat/workspace-popup-panels.ts';
import { getCharactersOwner } from '../../stores/characters-store.ts';
import { getCurrentChatId as selectChatId } from '../chat/chat-operations.js';
import { eventSource, event_types } from '../events.ts';
import {
    feature_settings,
    getToolBindingsBridge,
    callGenericPopup,
    Popup,
    POPUP_TYPE,
    POPUP_RESULT,
    getPresetManager,
    saveSettingsStrict,
} from './shell-context.js';
import { escapeHtml, uuidv4 } from '../utils/string.ts';
import { download, getFileText } from '../utils/files.ts';
import { allowPresetScripts, allowScopedScripts, authorizeRegexTarget, captureRegexTarget, disallowPresetScripts, disallowScopedScripts, getCurrentPresetAPI, getCurrentPresetName, getRegexScripts, getScriptsByType, getScriptsForTarget, isPresetScriptsAllowed, isScopedScriptsAllowed, RegexProvider, runRegexScript, saveScriptsByType, SCRIPT_TYPES } from './engine.js';
import { createRegexListBridge } from './list-controller.js';
import { createRegexEmbeddedScripts } from './regex-embedded-scripts.js';
import { runForDebug as runDebugGroups } from './regex-debug-runner.js';
import { editorInfoFor } from './regex-editor-info.js';
function runForDebug(groups, input, options) { return runDebugGroups(groups, input, options, { getScriptsByType }); }
import { migrateRegexSettings as migrateSettings } from './regex-settings-migration.js';
import { createRegexImportController } from './regex-import-controller.js';
import { createRegexPresetController } from './regex-preset-controller.js';
import { publishRegexPanelProps } from './panel-store.ts';
import { t, translate } from '../i18n/index.ts';

const charactersOwner = getCharactersOwner();
let characters = charactersOwner.getCharacters();
let this_chid = charactersOwner.getCharacterId();
charactersOwner.subscribe(state => {
    characters = state.characters;
    this_chid = state.characterId;
});
function getCurrentChatId() {
    return selectChatId(characters, this_chid);
}

const toastr = notificationOwner.native ?? notificationOwner;

// Re-exports for legacy extensions
export { getRegexScripts };

const sanitizeFileName = name => name.replace(/[\s.<>:"/\\|?*\x00-\x1F\x7F]/g, '_').toLowerCase();

/**
 * @typedef {import('../characters/char-data.ts').RegexScriptData} RegexScript
 */

/**
 * @typedef {object} RegexPresetItem
 * @property {string} id - UUID of the regex script
 */

/**
 * @typedef {object} RegexPreset
 * @property {string} id - UUID of the preset
 * @property {string} name - Name of the preset
 * @property {boolean} isSelected - Whether the preset is currently selected
 * @property {RegexPresetItem[]} global - The list of global preset items
 * @property {RegexPresetItem[]} scoped - The list of scoped preset items
 * @property {RegexPresetItem[]} preset - The list of preset preset items
 */

/**
 * @typedef {object} RegexPresetState
 * @property {string[]} global - List of enabled global regex script IDs
 * @property {string[]} scoped - List of enabled scoped regex script IDs
 * @property {string[]} preset - List of enabled preset regex script IDs
 */


/** React imperative handle for the mounted debugger popup, if any. */
const debuggerRef = { current: null };

const regexListBridge = createRegexListBridge({
    capture: captureRegexTarget,
    read: getScriptsForTarget,
    save: saveScriptsByType,
    authorize: authorizeRegexTarget,
    edit: onRegexEditorOpenClick,
    confirm: (kind, toType) => callGenericPopup(kind === 'delete'
        ? t`Are you sure you want to delete the selected regex scripts?`
        : toType === SCRIPT_TYPES.GLOBAL ? t`Are you sure you want to move the selected regex scripts to global?`
            : toType === SCRIPT_TYPES.PRESET ? t`Are you sure you want to move the selected regex scripts to preset?`
                : t`Are you sure you want to move the selected regex scripts to scoped?`, POPUP_TYPE.CONFIRM),
    exportScripts: scripts => {
        const fileName = scripts.length === 1 ? `regex-${sanitizeFileName(scripts[0].scriptName)}.json` : `regex-${new Date().toISOString()}.json`;
        download(JSON.stringify(scripts.length === 1 ? scripts[0] : scripts, null, 4), fileName, 'application/json');
    },
    afterChange: refreshRegexEffects,
});

const embeddedScripts = createRegexEmbeddedScripts({
    get characters() { return characters; },
    get this_chid() { return this_chid; },
    getCurrentChatId,
    callGenericPopup: (...args) => callGenericPopup(...args),
    get POPUP_TYPE() { return POPUP_TYPE; },
    escapeHtml, reloadCurrentChat, getScriptsByType, SCRIPT_TYPES,
    isScopedScriptsAllowed, disallowScopedScripts, allowScopedScripts,
    isPresetScriptsAllowed, disallowPresetScripts, allowPresetScripts,
    getCurrentPresetAPI, getCurrentPresetName, RegexProvider, loadRegexScripts,
    toastr, getPresetManager: (...args) => getPresetManager(...args),
});
const {
    purgeEmbeddedRegexScripts, purgePresetEmbeddedRegexScripts,
    checkCharEmbeddedRegexScripts, checkPresetEmbeddedRegexScripts,
    onMainApiChanged, onPresetRenamed,
} = embeddedScripts;

async function refreshRegexEffects() {
    await loadRegexScripts();
    if (getCurrentChatId()) await reloadCurrentChat();
    debuggerRef.current?.refresh();
}

async function loadRegexScripts() {
    regexListBridge.refresh();
}

const DEBUG_GROUP_ORDER = [
    { key: 'global', label: 'Global Scripts', type: SCRIPT_TYPES.GLOBAL },
    { key: 'preset', label: 'Preset Scripts', type: SCRIPT_TYPES.PRESET },
    { key: 'scoped', label: 'Character Scripts', type: SCRIPT_TYPES.SCOPED },
];

/**
 * Snapshot of the current rule lists for the debugger, in execution order.
 * @returns {{key:string,label:string,type:number,rules:{id:string,name:string,enabled:boolean,pattern:string}[]}[]}
 */
function getDebugGroups() {
    return DEBUG_GROUP_ORDER.map(({ key, label, type }) => {
        let target = null;
        try { target = captureRegexTarget(type); } catch { /* An unavailable empty scope has no target. */ }
        return {
            key, label: translate(label), type, snapshot: { target },
            rules: (target ? getScriptsForTarget(target) : getScriptsByType(type)).map(script => ({
                id: script.id,
                name: script.scriptName,
                enabled: !script.disabled,
                pattern: script.findRegex,
            })),
        };
    });
}

/**
 * Persists a rule order dragged in the debugger for a single scope.
 * @param {string} groupKey Debug group key
 * @param {string[]} ids Rule ids in the desired order
 * @param {{target:object|null}} [snapshot] Target captured when the group was read
 * @returns {Promise<'saved'>}
 */
async function saveDebugOrder(groupKey, ids, snapshot) {
    const group = DEBUG_GROUP_ORDER.find(entry => entry.key === groupKey);
    if (!group) throw new Error(`Unknown regex scope: ${groupKey}`);


    // Bind the scope identity before writes so a mid-save context switch
    // cannot persist the order to a different character/preset.
    let target = snapshot?.target ?? null;
    if (!snapshot) {
        try {
            target = captureRegexTarget(group.type);
        } catch (error) {
            if (ids.length === 0 && getScriptsByType(group.type).length === 0 &&
                (error.message === 'Character not available' || error.message === 'Preset not available')) return 'saved';
            throw error;
        }
    }
    if (!target) {
        if (ids.length === 0 && getScriptsByType(group.type).length === 0) return 'saved';
        throw new Error('Regex scope was unavailable when the debugger opened');
    }
    const live = getScriptsForTarget(target);
    if (ids.length !== live.length || !ids.every(id => live.some(script => script.id === id))) {
        throw new Error('Regex rules changed while saving order');
    }

    const next = ids.map(id => live.find(script => script.id === id));
    await saveScriptsByType(next, group.type, target);
    regexListBridge.refresh();
    return 'saved';
}

/**
 * Opens the regex debugger popup.
 * @returns {Promise<void>}
 */
async function onRegexDebuggerOpenClick() {
    const debuggerHost = document.createElement('div');
    const popup = new Popup(debuggerHost, POPUP_TYPE.TEXT, '', { wide: true, allowVerticalScrolling: true });
    const releasePanel = openWorkspacePopupPanel('regexDebugger', {
        getGroups: getDebugGroups,
        reorder: saveDebugOrder,
        runForDebug,
        openEditor: (type, id) => {
            void onRegexEditorOpenClick(id ?? false, type).catch(error => toastr.error(error.message, t`Not saved`));
        },
        commands: {
            openStepsPopup: html => callGenericPopup(html, POPUP_TYPE.TEXT, t`Step-by-step Transformation`, { wide: true }),
            openFinalPopup: ({ text, html }) => {
                const content = html !== undefined ? html : document.createElement('pre');
                if (html === undefined) content.textContent = text;
                return callGenericPopup(content, POPUP_TYPE.TEXT, t`Final Output`, { wide: true, large: true });
            },
        },
        ref: debuggerRef,
    }, debuggerHost, () => { void popup.completeCancelled(); });

    try {
        await popup.show();
    } finally {
        releasePanel();
    }
}

const regexImportController = createRegexImportController({
    getFileText,
    uuid: uuidv4,
    captureTarget: captureRegexTarget,
    getScriptsForTarget,
    saveScriptsByType,
    authorizeRegexTarget,
});

const IMPORT_TARGET_TYPES = { global: SCRIPT_TYPES.GLOBAL, preset: SCRIPT_TYPES.PRESET, scoped: SCRIPT_TYPES.SCOPED };

/**
 * Runs the import-target picker and imports the selected files.
 * @param {File[]} files Files chosen in the React file input
 * @returns {Promise<void>}
 */
async function importRegexFiles(files) {
    if (!Array.isArray(files) || files.length === 0) return;

    const template = document.createElement('div');
    const targetRef = { current: null };
    const popup = new Popup(template, POPUP_TYPE.CONFIRM, '', {
        okButton: t`Import`,
        cancelButton: t`Cancel`,
        defaultResult: POPUP_RESULT.NEGATIVE,
        onOpen: (popup) => { popup.closeButton.style.display = 'block'; },
    });
    const releasePanel = openWorkspacePopupPanel('regexImportTarget', {
        characterName: characters[this_chid]?.name,
        presetName: getCurrentPresetName() || undefined,
        ref: targetRef,
    }, template, () => { void popup.completeCancelled(); });

    let result;
    let targetValue;
    try {
        result = await popup.show();
        if (result === POPUP_RESULT.AFFIRMATIVE) targetValue = targetRef.current?.getTarget?.();
    } finally {
        releasePanel();
    }
    if (result !== POPUP_RESULT.AFFIRMATIVE) return;

    const scriptType = IMPORT_TARGET_TYPES[targetValue ?? 'global'] ?? SCRIPT_TYPES.GLOBAL;
    // Bind the picker-confirmed destination before any asynchronous file reads.
    const target = captureRegexTarget(scriptType);
    for (const file of files) {
        try {
            const { imported } = await regexImportController.importRegexFile(file, scriptType, { target });
            if (imported > 0) toastr.success(t`Imported ${imported} regex script(s).`);
        } catch (error) {
            if (error?.stage === 'parse') {
                toastr.error(t`Invalid JSON file.`);
            } else if (error?.stage === 'validate') {
                toastr.error(t`Invalid regex object.`);
            } else {
                toastr.error(error?.message || String(error), t`Not saved`);
            }
            break;
        }
    }

    await refreshRegexEffects();
}

const regexToolbar = {
    openEditor: (type) => {
        if (type === SCRIPT_TYPES.SCOPED && this_chid === undefined) {
            toastr.error(t`No character selected.`);
            return;
        }

        return onRegexEditorOpenClick(false, type);
    },
    openDebugger: () => onRegexDebuggerOpenClick(),
    importFiles: (files) => importRegexFiles(files),
    setScopedAllowed: async (value) => {
        if (this_chid === undefined) throw new Error(t`No character selected.`);
        await authorizeRegexTarget(captureRegexTarget(SCRIPT_TYPES.SCOPED), value);
        await reloadCurrentChat();
    },
    setPresetAllowed: async (value) => {
        await authorizeRegexTarget(captureRegexTarget(SCRIPT_TYPES.PRESET), value);
        await reloadCurrentChat();
    },
    setGlobalAllowed: async (value) => {
        await authorizeRegexTarget(captureRegexTarget(SCRIPT_TYPES.GLOBAL), value);
        await reloadCurrentChat();
    },
    get globalAllowed() {
        return feature_settings?.regex_global_disabled !== true;
    },
    get scopedAllowed() {
        return isScopedScriptsAllowed(characters?.[this_chid]);
    },
    get presetAllowed() {
        return isPresetScriptsAllowed(getCurrentPresetAPI(), getCurrentPresetName());
    },
    get presetName() {
        return getCurrentPresetName();
    },
    get characterName() {
        return characters[this_chid]?.name;
    },
    onError: (message) => toastr.error(message, t`Not saved`),
};

/**
 * Opens the regex editor.
 * @param {string|boolean} existingId Existing ID
 * @param {SCRIPT_TYPES} scriptType Type of the script
 * @returns {Promise<'saved'|'cancelled'>}
 */
async function onRegexEditorOpenClick(existingId, scriptType, target = captureRegexTarget(scriptType)) {
    const host = document.createElement('div');
    const editorHost = document.createElement('div');
    host.append(editorHost);
    const array = getScriptsForTarget(target);

    let initial = null;
    if (existingId) {
        initial = array.find((script) => script.id === existingId);
        if (!initial) throw new Error('Regex rule no longer exists');
        if (!initial.scriptName) {
            toastr.error('This script doesn\'t have a name! Please delete it.');
            return 'cancelled';
        }
    }

    const editorRef = { current: null };
    const popup = new Popup(host, POPUP_TYPE.CONFIRM, '', {
        okButton: t`Save`,
        cancelButton: t`Cancel`,
        allowVerticalScrolling: true,
        onClosing: (popup) => popup.result !== POPUP_RESULT.AFFIRMATIVE || (editorRef.current?.validate() ?? false),
    });
    const releasePanel = openWorkspacePopupPanel('regexEditor', {
        initial,
        ref: editorRef,
        onRun: (script, input) => runRegexScript({ ...script, disabled: false }, input),
        infoFor: editorInfoFor,
    }, editorHost, () => { void popup.completeCancelled(); });

    let popupResult;
    let draft;
    try {
        popupResult = await popup.show();
        if (popupResult) draft = editorRef.current?.getDraft();
    } finally {
        releasePanel();
    }
    if (!popupResult) return 'cancelled';

    if (!draft) return 'cancelled';
    const newRegexScript = { ...draft, id: existingId ? String(existingId) : uuidv4() };

    // The popup can outlive a character/preset switch or another edit.
    const live = getScriptsForTarget(target);
    if (existingId && !live.some(script => script.id === existingId)) throw new Error('Regex rule no longer exists');
    const next = existingId ? live.map(script => script.id === existingId ? newRegexScript : script) : [...live, newRegexScript];
    try {
        await saveScriptsByType(next, scriptType, target);
        await authorizeRegexTarget(target);
        await refreshRegexEffects();
        return 'saved';
    } finally {
        await loadRegexScripts();
    }
}

/**
 * Pure info-block text for the regex editor's find-regex hint.
 * Lives in regex-editor-info.js to keep the panel controller focused.
 */

// Workaround for loading in sequence with other extensions
// NOTE: Always puts extension at the top of the list, but this is fine since it's static
export async function init() {
    if (!Array.isArray(feature_settings.regex)) {
        feature_settings.regex = [];
    }

    if (!Array.isArray(feature_settings.regex_presets)) {
        feature_settings.regex_presets = [];
    }

    migrateSettings(feature_settings);

    const regexPanel = document.getElementById('RegexPanel');
    if (!regexPanel) {
        console.warn('Regex workspace panel host not found');
        return;
    }

    regexListBridge.refresh();
    // Published library snapshots replace character objects. Refresh only the
    // list's future targets; operations already awaiting confirmation retain
    // their original references and still fail safely if those were replaced.
    document.addEventListener('emberdesk:character-library-snapshot', regexListBridge.refresh);
    const presetController = createRegexPresetController({
        getScriptsByType,
        getScriptsForTarget,
        captureTarget: captureRegexTarget,
        saveScriptsByType,
        featureSettings: feature_settings,
        saveSettings: saveSettingsStrict,
        afterChange: refreshRegexEffects,
        confirmUnsaved: (name) => Popup.show.confirm(`You have unsaved changes to the "${name}" preset.`, 'Do you want to save them before switching?', { okButton: t`Save Changes`, cancelButton: t`Discard Changes` }),
        confirmDelete: (name) => Popup.show.confirm(t`Are you sure you want to delete this regex preset?`, name),
        promptName: () => Popup.show.input(t`Enter a name for the new regex preset:`, ''),
        notify: toastr,
        uuid: uuidv4,
        SCRIPT_TYPES,
    });
    // Publish to the declaratively mounted React owner instead of creating a
    // second native host; the panel's DOM hooks remain mounted at all times.
    const props = { list: regexListBridge, toolbar: regexToolbar, presets: presetController, toolBindings: getToolBindingsBridge() };
    publishRegexPanelProps(props);

    await loadRegexScripts();

    eventSource.on(event_types.MAIN_API_CHANGED, onMainApiChanged);
    eventSource.on(event_types.CHAT_CHANGED, checkCharEmbeddedRegexScripts);
    eventSource.on(event_types.CHARACTER_DELETED, purgeEmbeddedRegexScripts);
    eventSource.on(event_types.PRESET_RENAMED_BEFORE, onPresetRenamed);
    eventSource.on(event_types.PRESET_CHANGED, checkPresetEmbeddedRegexScripts);
    eventSource.on(event_types.PRESET_DELETED, purgePresetEmbeddedRegexScripts);
}
