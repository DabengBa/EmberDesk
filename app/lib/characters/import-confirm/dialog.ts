import { renderWorkspaceMarkdown, substituteParams as substituteWorkspaceParams } from '../../generation/prompt-runtime.ts';
import { accountStorage } from '../../account-storage.ts';
import { tag_import_setting } from '../../tags/index.ts';
import { t } from '../../i18n/runtime.ts';
import { buildImportConfirmHtml } from './confirm-html.ts';
import { getImportConfirmPorts } from './shell-context.ts';

const EXCLUDED_TAGS = ['ROOT', 'TAVERN'];
const GLOBAL_STYLES_KEY_PREFIX = 'AllowGlobalStyles-';

export interface ImportScanResult {
    avatar: string;
    name: string;
    hasTags: boolean;
    tagNames: string[];
    hasWorldBook: boolean;
    worldBookName: string;
    hasRegexScripts: boolean;
    regexScriptCount: number;
    hasCreatorNotesCSS: boolean;
    hasAnyContent: boolean;
}

export interface ImportConfirmChoices {
    importTags: boolean;
    importWorldBook: boolean;
    enableRegex: boolean;
    applyCSS: boolean;
    tagImportSetting: number;
}

/**
 * Scan a character for importable embedded content.
 */
export function scanImportedCharacter(character: any): ImportScanResult {
    const data = character?.data ?? character;
    const avatar: string = character?.avatar ?? '';

    // Tags
    const rawTags: unknown[] = character?.tags ?? data?.tags ?? [];
    const tagNames = rawTags
        .map(tag => String(tag).trim())
        .filter(tag => Boolean(tag) && !EXCLUDED_TAGS.includes(tag));
    const hasTags = tagNames.length > 0;

    // World book
    const hasWorldBook = Boolean(data?.character_book);
    const worldBookName: string = data?.character_book?.name || `${character?.name ?? 'Unknown'}'s Lorebook`;

    // Regex scripts
    const regexScripts: unknown[] = Array.isArray(data?.extensions?.regex_scripts)
        ? data.extensions.regex_scripts
        : [];
    const hasRegexScripts = regexScripts.length > 0 && !(getImportConfirmPorts().isScopedScriptsAllowed?.(character) ?? false);

    // Creator notes CSS
    const notes: string = data?.creator_notes || character?.creatorcomment || '';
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
 */
function getStyleContentsFromMarkdown(text: string): string {
    if (!text) return '';
    try {
        const html = renderWorkspaceMarkdown(substituteWorkspaceParams(text));
        const doc = new DOMParser().parseFromString(html, 'text/html');
        return Array.from(doc.querySelectorAll('style'))
            .filter(s => (s.textContent ?? '').trim().length > 0)
            .map(s => (s.textContent ?? '').trim())
            .join('\n\n');
    } catch {
        return '';
    }
}

/**
 * Show unified import confirmation dialog.
 */
export async function showUnifiedImportConfirm(results: ImportScanResult[]): Promise<ImportConfirmChoices | null> {
    const showTags = results.some(r => r.hasTags);
    const showWorldBook = results.some(r => r.hasWorldBook);
    const showRegex = results.some(r => r.hasRegexScripts);
    const showCSS = results.some(r => r.hasCreatorNotesCSS);

    if (!showTags && !showWorldBook && !showRegex && !showCSS) {
        return null;
    }

    const html = buildImportConfirmHtml(results, showTags, showWorldBook, showRegex, showCSS);
    // markup: escapeHtml(r.name) escapeHtml(tag) escapeHtml(w.worldBookName) class="import-confirm-dialog" / class="import-opt-title" / class="import-opt-char" / class="import-opt-list" / class="import-opt-item" / class="import-opt-body" / class="import-opt-label" / class="import-opt-meta" / class="import-opt-chip" / class="import-opt-overwrite"

    let importAllChoices: ImportConfirmChoices | null = null;
    let applyChoices: ImportConfirmChoices | null = null;

    const {
        callGenericPopup,
        POPUP_RESULT = { AFFIRMATIVE: 1, NEGATIVE: 0 },
        POPUP_TYPE = { CONFIRM: 2 },
    } = getImportConfirmPorts();
    const result = await callGenericPopup?.(html, POPUP_TYPE.CONFIRM, '', {
        okButton: t`Apply`,
        cancelButton: t`Skip All`,
        wide: false,
        customButtons: [{
            text: t`Import All`,
            result: POPUP_RESULT.AFFIRMATIVE,
            classes: ['import-all-btn'],
            action: () => {
                document.querySelectorAll('.import-opt-item input[type=checkbox]').forEach(el => { const cb = el as HTMLInputElement; cb.checked = true; });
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
        onClosing: (popup: any) => {
            if (popup.result === POPUP_RESULT.AFFIRMATIVE) {
                const isChecked = (id: string) => Boolean((popup?.dlg?.querySelector(`#${id}`) as HTMLInputElement | null)?.checked);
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
 */
export function buildSkipAllChoices(): ImportConfirmChoices {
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
 */
export async function applyImportChoices(
    character: any,
    choices: ImportConfirmChoices,
    book: any = character?.data?.character_book,
): Promise<void> {
    const avatar = character?.avatar;
    if (!avatar) return;

    // World book: pre-set alert key and optionally import
    if (book) {
        accountStorage.setItem(`AlertWI_${avatar}`, 'true');
        if (choices.importWorldBook) {
            await getImportConfirmPorts().importEmbeddedWorldInfo?.(true, character, book);
        }
    }

    // Regex scripts: pre-set alert key and optionally enable
    if (Array.isArray(character?.data?.extensions?.regex_scripts) && character.data.extensions.regex_scripts.length > 0) {
        accountStorage.setItem(`AlertRegex_${avatar}`, 'true');
        if (choices.enableRegex) {
            getImportConfirmPorts().allowScopedScripts?.(character);
        }
    }

    // Creator notes CSS: set style preference
    const notes: string = character?.data?.creator_notes || character?.creatorcomment || '';
    if (getStyleContentsFromMarkdown(notes)) {
        const prefKey = `${GLOBAL_STYLES_KEY_PREFIX}${avatar}`;
        accountStorage.setItem(prefKey, choices.applyCSS ? 'true' : 'false');
    }
}
