// Embedded-script consent and preset-change notifications for the regex panel.
// Helpers live at module level and receive their dependencies explicitly.
import { accountStorage } from '../account-storage.ts';
import { t } from '../i18n/index.ts';

function renderEmbeddedScriptsConsentHtml(subject) {
    const heading = subject === 'preset'
        ? t`This preset has embedded regex script(s).`
        : t`This character has embedded regex script(s).`;
    const prompt = t`Would you like to allow using them?`;
    const hint = t`If you want to do it later, select "Regex" from the extensions menu.`;
    return `<div><h3>${heading}</h3><h3>${prompt}</h3><div class="m-b-1">${hint}</div></div>`;
}

const DEPS = [
    'characters', 'this_chid', 'getCurrentChatId', 'callGenericPopup',
    'POPUP_TYPE', 'escapeHtml', 'reloadCurrentChat', 'getScriptsByType', 'SCRIPT_TYPES',
    'isScopedScriptsAllowed', 'disallowScopedScripts', 'allowScopedScripts',
    'isPresetScriptsAllowed', 'disallowPresetScripts', 'allowPresetScripts',
    'getCurrentPresetAPI', 'getCurrentPresetName', 'RegexProvider', 'loadRegexScripts',
    'toastr', 'getPresetManager',
];

function purgeEmbeddedRegexScripts(d, { character }) {
    const { characters, this_chid, disallowScopedScripts } = d;
    const avatar = character?.avatar;
    if (!avatar) return;
    const checkKey = `AlertRegex_${avatar}`;
    if (accountStorage.getItem(checkKey)) accountStorage.removeItem(checkKey);
    disallowScopedScripts(characters?.[this_chid]);
}

function purgePresetEmbeddedRegexScripts(d, { apiId, name }) {
    const { disallowPresetScripts } = d;
    const checkKey = `AlertRegex_${apiId}_${name}`;
    if (accountStorage.getItem(checkKey)) accountStorage.removeItem(checkKey);
    disallowPresetScripts(apiId, name);
}

async function checkCharEmbeddedRegexScripts(d) {
    const {
        characters, this_chid, getScriptsByType, SCRIPT_TYPES, isScopedScriptsAllowed,
        callGenericPopup, POPUP_TYPE, allowScopedScripts,
        reloadCurrentChat, RegexProvider, loadRegexScripts,
    } = d;
    const chid = this_chid;
    if (chid !== undefined) {
        const character = characters[chid];
        const scripts = getScriptsByType(SCRIPT_TYPES.SCOPED);
        if (Array.isArray(scripts) && scripts.length > 0 && !isScopedScriptsAllowed(character)) {
            const checkKey = `AlertRegex_${character.avatar}`;
            if (!accountStorage.getItem(checkKey)) {
                accountStorage.setItem(checkKey, 'true');
                const template = renderEmbeddedScriptsConsentHtml('character');
                const result = await callGenericPopup(template, POPUP_TYPE.CONFIRM, '');
                if (result) {
                    allowScopedScripts(character);
                    await reloadCurrentChat();
                }
            }
        }
    }
    RegexProvider.instance.clear();
    await loadRegexScripts();
}

function notifyReloadCurrentChat(d, presetName) {
    const { toastr, escapeHtml, reloadCurrentChat } = d;
    toastr.info(
        t`Reload the chat for regex to take effect` + '<br><u>' + t`Click here to reload immediately` + '</u>',
        t`Preset '${escapeHtml(presetName)}' contains enabled regex scripts`,
        { timeOut: 5000, escapeHtml: false, onclick: () => reloadCurrentChat() });
}

async function checkPresetEmbeddedRegexScripts(d) {
    const {
        getCurrentPresetAPI, getCurrentPresetName, getScriptsByType, SCRIPT_TYPES,
        isPresetScriptsAllowed, callGenericPopup, POPUP_TYPE,
        allowPresetScripts, getCurrentChatId, reloadCurrentChat, loadRegexScripts,
    } = d;
    const apiId = getCurrentPresetAPI();
    const name = getCurrentPresetName();
    const scripts = getScriptsByType(SCRIPT_TYPES.PRESET);
    if (Array.isArray(scripts) && scripts.length > 0) {
        if (!isPresetScriptsAllowed(apiId, name)) {
            const checkKey = `AlertRegex_${apiId}_${name}`;
            if (!accountStorage.getItem(checkKey)) {
                accountStorage.setItem(checkKey, 'true');
                const template = renderEmbeddedScriptsConsentHtml('preset');
                const result = await callGenericPopup(template, POPUP_TYPE.CONFIRM, '');
                if (result) {
                    allowPresetScripts(apiId, name);
                    if (getCurrentChatId()) await reloadCurrentChat();
                }
            }
        } else if (getCurrentChatId() && scripts.filter(script => !script.disabled).length > 0) {
            notifyReloadCurrentChat(d, name);
        }
    }
    await loadRegexScripts();
}

async function onMainApiChanged(d, { apiId }) {
    const {
        getPresetManager, getCurrentChatId, isPresetScriptsAllowed, loadRegexScripts,
    } = d;
    const presetManager = getPresetManager(apiId);
    if (!presetManager) return;
    const presetName = presetManager.getSelectedPresetName();
    const presetScripts = presetManager.readPresetExtensionField({ path: 'regex_scripts' }) ?? [];
    if (getCurrentChatId() && isPresetScriptsAllowed(apiId, presetName) && Array.isArray(presetScripts) && presetScripts.filter(script => !script.disabled).length > 0) {
        notifyReloadCurrentChat(d, presetName);
    }
    await loadRegexScripts();
}

function onPresetRenamed(d, { apiId, oldName, newName }) {
    const { isPresetScriptsAllowed, disallowPresetScripts, allowPresetScripts } = d;
    const oldCheckKey = `AlertRegex_${apiId}_${oldName}`;
    const checkKey = `AlertRegex_${apiId}_${newName}`;
    const value = accountStorage.getItem(oldCheckKey);
    if (value) {
        accountStorage.setItem(checkKey, value);
        accountStorage.removeItem(oldCheckKey);
    }
    if (isPresetScriptsAllowed(apiId, oldName)) {
        disallowPresetScripts(apiId, oldName);
        allowPresetScripts(apiId, newName);
    }
}

export function createRegexEmbeddedScripts(d) {
    const bound = Object.fromEntries(DEPS.map(key => [key, d[key]]));
    return {
        purgeEmbeddedRegexScripts: (...args) => purgeEmbeddedRegexScripts(bound, ...args),
        purgePresetEmbeddedRegexScripts: (...args) => purgePresetEmbeddedRegexScripts(bound, ...args),
        checkCharEmbeddedRegexScripts: () => checkCharEmbeddedRegexScripts(bound),
        checkPresetEmbeddedRegexScripts: () => checkPresetEmbeddedRegexScripts(bound),
        onMainApiChanged: (...args) => onMainApiChanged(bound, ...args),
        onPresetRenamed: (...args) => onPresetRenamed(bound, ...args),
    };
}
