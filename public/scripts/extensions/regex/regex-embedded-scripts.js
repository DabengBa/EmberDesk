// Embedded-script consent and preset-change notifications for the regex panel.
// Helpers live at module level and receive their dependencies explicitly.
import { accountStorage } from '../../util/AccountStorage.js';
import { t } from '../../i18n.js';

const DEPS = [
    'characters', 'this_chid', 'getCurrentChatId', 'renderFeatureTemplateAsync', 'callGenericPopup',
    'POPUP_TYPE', 'escapeHtml', 'reloadCurrentChat', 'getScriptsByType', 'SCRIPT_TYPES',
    'isScopedScriptsAllowed', 'disallowScopedScripts', 'allowScopedScripts',
    'isPresetScriptsAllowed', 'disallowPresetScripts', 'allowPresetScripts',
    'getCurrentPresetAPI', 'getCurrentPresetName', 'RegexProvider', 'loadRegexScripts',
    'toastr', 'getPresetManager',
];

export function purgeEmbeddedRegexScripts(d, { character }) {
    const { characters, this_chid, disallowScopedScripts } = d;
    const avatar = character?.avatar;
    if (!avatar) return;
    const checkKey = `AlertRegex_${avatar}`;
    if (accountStorage.getItem(checkKey)) accountStorage.removeItem(checkKey);
    disallowScopedScripts(characters?.[this_chid]);
}

export function purgePresetEmbeddedRegexScripts(d, { apiId, name }) {
    const { disallowPresetScripts } = d;
    const checkKey = `AlertRegex_${apiId}_${name}`;
    if (accountStorage.getItem(checkKey)) accountStorage.removeItem(checkKey);
    disallowPresetScripts(apiId, name);
}

export async function checkCharEmbeddedRegexScripts(d) {
    const {
        characters, this_chid, getScriptsByType, SCRIPT_TYPES, isScopedScriptsAllowed,
        renderFeatureTemplateAsync, callGenericPopup, POPUP_TYPE, allowScopedScripts,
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
                const template = await renderFeatureTemplateAsync('regex', 'embeddedScripts', {});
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

export function notifyReloadCurrentChat(d, presetName) {
    const { toastr, escapeHtml, reloadCurrentChat } = d;
    toastr.info(
        t`Reload the chat for regex to take effect` + '<br><u>' + t`Click here to reload immediately` + '</u>',
        t`Preset '${escapeHtml(presetName)}' contains enabled regex scripts`,
        { timeOut: 5000, escapeHtml: false, onclick: () => reloadCurrentChat() });
}

export async function checkPresetEmbeddedRegexScripts(d) {
    const {
        getCurrentPresetAPI, getCurrentPresetName, getScriptsByType, SCRIPT_TYPES,
        isPresetScriptsAllowed, renderFeatureTemplateAsync, callGenericPopup, POPUP_TYPE,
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
                const template = await renderFeatureTemplateAsync('regex', 'presetEmbeddedScripts', {});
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

export async function onMainApiChanged(d, { apiId }) {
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

export function onPresetRenamed(d, { apiId, oldName, newName }) {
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
