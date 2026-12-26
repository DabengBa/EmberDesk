// Turns debug groups into rendered transformation steps. Panel-facing only.
import { escapeHtml } from '../utils/string.ts';
import { translate } from '../i18n/index.ts';
import { messageFormatting } from './shell-context.ts';
import { executeRegexScriptForDebugging } from './regex-debug-executor.ts';

export interface RegexDebugGroup {
    key: string;
    type?: number;
    rules: Array<{ id: string; name: string; enabled?: boolean }>;
}

export interface RegexDebugRunOptions {
    displayMode: 'replace' | 'highlight';
    renderMode: 'text' | 'message';
}

interface RegexDebugStep {
    label: string;
    html: string;
    id: string;
}

export interface RegexDebugRunResult {
    steps: RegexDebugStep[];
    final: string;
    finalHtml: string;
}

/**
 * Executes enabled rules across the given groups in order and reports each
 * transformation step plus the final output.
 */
export function runForDebug(
    groups: RegexDebugGroup[],
    input: string,
    { displayMode, renderMode }: RegexDebugRunOptions,
    { getScriptsByType }: { getScriptsByType: (type: number) => any[] },
): RegexDebugRunResult {
    let textForNextStep = input;
    let totalCaptured = 0;
    let totalAdded = 0;
    let totalRemoved = 0;
    const steps: RegexDebugStep[] = [];

    for (const group of groups) {
        if (group.type === undefined) continue;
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
            const metrics = `<div class="step-metrics">${escapeHtml(translate('Captured'))}: ${result.charsCaptured} · ${escapeHtml(translate('Added'))}: ${result.charsAdded} · ${escapeHtml(translate('Removed'))}: ${result.charsRemoved}</div>`;
            const errorHtml = result.error ? `<div class="regex-debugger-error">${escapeHtml(result.error)}</div>` : '';
            const outputHtml = displayMode === 'highlight' ? result.highlightedOutput : escapeHtml(result.output);
            steps.push({
                label: `${translate('After')}: ${script.scriptName}`,
                html: `${metrics}${errorHtml}${outputHtml}`,
                id: script.id,
            });
            textForNextStep = result.output;
        }
    }

    const summary = `<div id="regex_debugger_final_summary" class="regex-debugger-summary">${escapeHtml(translate('Captured'))}: ${totalCaptured} · ${escapeHtml(translate('Added'))}: ${totalAdded} · ${escapeHtml(translate('Removed'))}: ${totalRemoved}</div>`;
    const finalHtml = renderMode === 'message'
        ? `<div class="mes"><div class="mes_text">${messageFormatting(textForNextStep, 'Debugger', true, false, null)}</div></div>${summary}`
        : `${escapeHtml(textForNextStep)}${summary}`;

    return { steps, final: textForNextStep, finalHtml };
}
