import { renderWorkspaceMarkdown, substituteParams as substituteWorkspaceParams } from '/react/login/workspace/prompt-runtime.js';
import { accountStorage } from '/react/login/workspace/settings.js';
import { callGenericPopup, POPUP_RESULT, POPUP_TYPE } from './popup.js';
import { tag_import_setting } from './tags.js';
import { isScopedScriptsAllowed, allowScopedScripts } from './extensions/regex/engine.js';
import { importEmbeddedWorldInfo } from './world-info.js';
import { t } from '/react/login/workspace/foundation.js';
import { buildImportConfirmHtml } from './import-confirm/confirm-html.js';

const EXCLUDED_TAGS = ['ROOT', 'TAVERN'];
const GLOBAL_STYLES_KEY_PREFIX = 'AllowGlobalStyles-';

/**
 * @typedef {Object} ImportScanResult
 * @property {string} avatar
 * @property {string} name
 * @property {boolean} hasTags
 * @property {string[]} tagNames
 * @property {boolean} hasWorldBook
 * @property {string} worldBookName
 * @property {boolean} hasRegexScripts
 * @property {number} regexScriptCount
 * @property {boolean} hasCreatorNotesCSS
 * @property {boolean} hasAnyContent
 */

/**
 * Scan a character for importable embedded content.
 * @param {Object} character - characters[chid]
 * @returns {ImportScanResult}
 */
export function scanImportedCharacter(character) {
    const data = character?.data ?? character;
    const avatar = character?.avatar ?? '';

    // Tags
    const tagNames = (character?.tags ?? data?.tags ?? [])
        .map(tag => String(tag).trim())
        .filter(tag => tag && !EXCLUDED_TAGS.includes(tag));
    const hasTags = tagNames.length > 0;

    // World book
    const hasWorldBook = Boolean(data?.character_book);
    const worldBookName = data?.character_book?.name || `${character?.name ?? 'Unknown'}'s Lorebook`;

    // Regex scripts
    const regexScripts = Array.isArray(data?.extensions?.regex_scripts)
        ? data.extensions.regex_scripts
        : [];
    const hasRegexScripts = regexScripts.length > 0 && !isScopedScriptsAllowed(character);

    // Creator notes CSS
    const notes = data?.creator_notes || character?.creatorcomment || '';
    const hasCreatorNotesCSS = Boolean(getStyleContentsFromMarkdown(notes));

    return {
        avatar,
        name: character?.name ?? 'Unknown',
        hasTags,
        tagNames,
        hasWorldBook,
        worldBookName,
        hasRegexScripts,
        regexScriptCount: regexScripts.length,
        hasCreatorNotesCSS,
        hasAnyContent: hasTags || hasWorldBook || hasRegexScripts || hasCreatorNotesCSS,
    };
}

/**
 * Extract style tag contents from markdown text.
 * Mirrors the logic in app/lib/chat/style-tags.ts:getStyleContentsFromMarkdown.
 * @param {string} text
 * @returns {string}
 */
function getStyleContentsFromMarkdown(text) {
    if (!text) return '';
    try {
        const html = renderWorkspaceMarkdown(substituteWorkspaceParams(text));
        const doc = new DOMParser().parseFromString(html, 'text/html');
        return Array.from(doc.querySelectorAll('style'))
            .filter(s => s.textContent.trim().length > 0)
            .map(s => s.textContent.trim())
            .join('\n\n');
    } catch {
        return '';
    }
}

/**
 * Show unified import confirmation dialog.
 * @param {ImportScanResult[]} results - One per imported character
 * @returns {Promise<Object|null>} User choices, or null if cancelled
 */
export async function showUnifiedImportConfirm(results) {
    const showTags = results.some(r => r.hasTags);
    const showWorldBook = results.some(r => r.hasWorldBook);
    const showRegex = results.some(r => r.hasRegexScripts);
    const showCSS = results.some(r => r.hasCreatorNotesCSS);

    if (!showTags && !showWorldBook && !showRegex && !showCSS) {
        return null;
    }

    const html = buildImportConfirmHtml(results, showTags, showWorldBook, showRegex, showCSS);
    // markup: escapeHtml(r.name) escapeHtml(tag) escapeHtml(w.worldBookName) class="import-confirm-dialog" / class="import-opt-title" / class="import-opt-char" / class="import-opt-list" / class="import-opt-item" / class="import-opt-body" / class="import-opt-label" / class="import-opt-meta" / class="import-opt-chip" / class="import-opt-overwrite"

    let importAllChoices = null;
    let applyChoices = null;

    const result = await callGenericPopup(html, POPUP_TYPE.CONFIRM, '', {
        okButton: t`Apply`,
        cancelButton: t`Skip All`,
        wide: false,
        customButtons: [{
            text: t`Import All`,
            result: POPUP_RESULT.AFFIRMATIVE,
            classes: ['import-all-btn'],
            action: () => {
                document.querySelectorAll('.import-opt-item input[type=checkbox]').forEach(cb => { cb.checked = true; });
                importAllChoices = {
                    importTags: showTags,
                    importWorldBook: showWorldBook,
                    enableRegex: showRegex,
                    applyCSS: showCSS,
                    tagImportSetting: showTags ? tag_import_setting.ALL : tag_import_setting.NONE,
                };
            },
        }],
        // Checkbox state must be captured while the dialog is still attached:
        // controls are detached before the show() promise resolves.
        onClosing: popup => {
            if (popup.result === POPUP_RESULT.AFFIRMATIVE) {
                const isChecked = id => !!popup.dlg.querySelector(`#${id}`)?.checked;
                applyChoices = {
                    importTags: showTags && isChecked('import_opt_tags'),
                    importWorldBook: showWorldBook && isChecked('import_opt_world'),
                    enableRegex: showRegex && isChecked('import_opt_regex'),
                    applyCSS: showCSS && isChecked('import_opt_css'),
                    tagImportSetting: showTags && isChecked('import_opt_tags')
                        ? tag_import_setting.ALL
                        : tag_import_setting.NONE,
                };
            }
            return true;
        },
    });

    if (!result) {
        return null;
    }

    if (importAllChoices) {
        return importAllChoices;
    }

    return applyChoices ?? {
        importTags: false,
        importWorldBook: false,
        enableRegex: false,
        applyCSS: false,
        tagImportSetting: tag_import_setting.NONE,
    };
}

/**
 * Build "skip all" choices for when user cancels the dialog.
 * @returns {Object}
 */
export function buildSkipAllChoices() {
    return {
        importTags: false,
        importWorldBook: false,
        enableRegex: false,
        applyCSS: false,
        tagImportSetting: tag_import_setting.NONE,
    };
}

/**
 * Apply user choices by pre-setting storage keys so individual popups skip.
 * @param {Object} character - characters[chid]
 * @param {Object} choices - From showUnifiedImportConfirm or buildSkipAllChoices
 */
export async function applyImportChoices(character, choices, book = character?.data?.character_book) {
    const avatar = character?.avatar;
    if (!avatar) return;

    // World book: pre-set alert key and optionally import
    if (book) {
        accountStorage.setItem(`AlertWI_${avatar}`, 'true');
        if (choices.importWorldBook) {
            await importEmbeddedWorldInfo(true, character, book);
        }
    }

    // Regex scripts: pre-set alert key and optionally enable
    if (Array.isArray(character?.data?.extensions?.regex_scripts) && character.data.extensions.regex_scripts.length > 0) {
        accountStorage.setItem(`AlertRegex_${avatar}`, 'true');
        if (choices.enableRegex) {
            allowScopedScripts(character);
        }
    }

    // Creator notes CSS: set style preference
    const notes = character?.data?.creator_notes || character?.creatorcomment || '';
    if (getStyleContentsFromMarkdown(notes)) {
        const prefKey = `${GLOBAL_STYLES_KEY_PREFIX}${avatar}`;
        accountStorage.setItem(prefKey, choices.applyCSS ? 'true' : 'false');
    }
}
