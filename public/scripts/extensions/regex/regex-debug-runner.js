// Turns debug groups into rendered transformation steps. Panel-facing only.
import { escapeHtml } from '../../utils.js';
import { messageFormatting } from '../../message-service.js';
import { executeRegexScriptForDebugging } from './regex-debug-executor.js';

/**
 * Executes enabled rules across the given groups in order and reports each
 * transformation step plus the final output.
 * @param {{key:string,type?:number,rules:{id:string,name:string,enabled?:boolean}[]}[]} groups Debug groups
 * @param {string} input Test input
 * @param {{displayMode:'replace'|'highlight',renderMode:'text'|'message'}} options Display options
 * @param {{getScriptsByType:Function}} deps Live script lookup
 * @returns {{steps:{label:string,html:string,id:string}[],final:string,finalHtml:string}}
 */
export function runForDebug(groups, input, { displayMode, renderMode }, { getScriptsByType }) {
    let textForNextStep = input;
    let totalCaptured = 0;
    let totalAdded = 0;
    let totalRemoved = 0;
    const steps = [];

    for (const group of groups) {
        const live = getScriptsByType(group.type);
        for (const rule of group.rules) {
            const script = live.find(entry => entry.id === rule.id);
            if (!script) {
                continue;
            }

            const result = executeRegexScriptForDebugging(script, textForNextStep);
            totalCaptured += result.charsCaptured;
            totalAdded += result.charsAdded;
            totalRemoved += result.charsRemoved;
            const metrics = `<div class="step-metrics">Captured: ${result.charsCaptured} · Added: ${result.charsAdded} · Removed: ${result.charsRemoved}</div>`;
            const errorHtml = result.error ? `<div class="regex-debugger-error">${escapeHtml(result.error)}</div>` : '';
            const outputHtml = displayMode === 'highlight' ? result.highlightedOutput : escapeHtml(result.output);
            steps.push({
                label: `After: ${script.scriptName}`,
                html: `${metrics}${errorHtml}${outputHtml}`,
                id: script.id,
            });
            textForNextStep = result.output;
        }
    }

    const summary = `<div id="regex_debugger_final_summary" class="regex-debugger-summary">Captured: ${totalCaptured} · Added: ${totalAdded} · Removed: ${totalRemoved}</div>`;
    const finalHtml = renderMode === 'message'
        ? `<div class="mes"><div class="mes_text">${messageFormatting(textForNextStep, 'Debugger', true, false, null)}</div></div>${summary}`
        : `${escapeHtml(textForNextStep)}${summary}`;

    return { steps, final: textForNextStep, finalHtml };
}
