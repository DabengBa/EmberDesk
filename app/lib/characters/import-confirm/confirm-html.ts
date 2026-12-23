import { t } from '../../i18n/runtime.ts';
import { getImportConfirmPorts } from './shell-context.ts';
import type { ImportScanResult } from './dialog.ts';

function escapeHtml(text: string): string {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

export function buildImportConfirmHtml(
    results: ImportScanResult[],
    showTags: boolean,
    showWorldBook: boolean,
    showRegex: boolean,
    showCSS: boolean,
): string {
    const nameList = results.map(r => `<span class="import-opt-char">${escapeHtml(r.name)}</span>`);
    const titleHtml = results.length > 3
        ? nameList.slice(0, 3).join(', ') + ` +${results.length - 3}`
        : nameList.join(', ');
    let html = `<div class="import-confirm-dialog">
        <div class="import-opt-title">${titleHtml}</div>
        <div class="import-opt-list">`;

    if (showTags) {
        const allTags = [...new Set(results.flatMap(r => r.tagNames))];
        const chips = allTags.slice(0, 5).map(tag => `<span class="import-opt-chip">${escapeHtml(tag)}</span>`).join('')
            + (allTags.length > 5 ? `<span class="import-opt-chip">+${allTags.length - 5}</span>` : '');
        html += `<label class="import-opt-item">
            <input type="checkbox" id="import_opt_tags" checked />
            <div class="import-opt-body">
                <span class="import-opt-label">${t`Tags`}</span>
                <span class="import-opt-meta">${chips}</span>
            </div>
        </label>`;
    }

    if (showWorldBook) {
        const worlds = results.filter(r => r.hasWorldBook);
        const metaParts = worlds.map(w => {
            const name = escapeHtml(w.worldBookName);
            return (getImportConfirmPorts().getWorldNames?.() ?? []).includes(w.worldBookName)
                ? `${name} <span class="import-opt-overwrite">${t`will overwrite`}</span>`
                : name;
        });
        const label = worlds.length > 1 ? t`World Books` : t`World Book`;
        html += `<label class="import-opt-item">
            <input type="checkbox" id="import_opt_world" />
            <div class="import-opt-body">
                <span class="import-opt-label">${label}</span>
                <span class="import-opt-meta">${metaParts.join(', ')}</span>
            </div>
        </label>`;
    }

    if (showRegex) {
        const total = results.reduce((sum, r) => sum + r.regexScriptCount, 0);
        html += `<label class="import-opt-item">
            <input type="checkbox" id="import_opt_regex" />
            <div class="import-opt-body">
                <span class="import-opt-label">${t`Regex Scripts`}</span>
                <span class="import-opt-meta">${t`${String(total)} script(s)`}</span>
            </div>
        </label>`;
    }

    if (showCSS) {
        html += `<label class="import-opt-item">
            <input type="checkbox" id="import_opt_css" />
            <div class="import-opt-body">
                <span class="import-opt-label">${t`Creator CSS`}</span>
                <span class="import-opt-meta">${t`Apply to entire app`}</span>
            </div>
        </label>`;
    }

    html += '</div></div>';
    return html;
}
