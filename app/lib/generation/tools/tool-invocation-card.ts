import { tryParse } from './tool-definition.ts';

/** DOM rendering for persisted tool-call cards, shared by write-time and Pipeline progress. */

/** Groups tool names by count. */
function groupToolNames(toolNames: any) {
    const toolCounts = toolNames.reduce((acc: any, name: any) => {
        acc[name] = (acc[name] || 0) + 1;
        return acc;
    }, {});
    return Object.entries(toolCounts).map(([name, count]) => Number(count) > 1 ? `${name} (${String(count)})` : name).join(', ');
}

/** Renders one option-chip element. data-* hooks survive the MESSAGE_SANITIZE class rewrite. */
function renderOptionChip(item: any) {
    const line = document.createElement('div');
    line.classList.add('tool-invocation-item', 'respond-option');
    line.setAttribute('data-respond-option', '');
    line.setAttribute('role', 'button');
    line.setAttribute('tabindex', '0');
    line.textContent = `▸ ${typeof item === 'string' ? item : JSON.stringify(item)}`;
    return line;
}

/** Renders one tool-invocation parameter value as a readable block. */
function renderInvocationValue(value: any) {
    const container = document.createElement('div');
    if (typeof value === 'string') {
        container.classList.add('tool-invocation-text');
        container.setAttribute('data-tool-invocation-text', '');
        container.textContent = value;
        return container;
    }
    if (Array.isArray(value)) {
        container.classList.add('tool-invocation-list');
        for (const item of value) {
            container.append(renderOptionChip(item));
        }
        return container;
    }
    container.classList.add('tool-invocation-text');
    container.setAttribute('data-tool-invocation-text', '');
    container.textContent = JSON.stringify(value);
    return container;
}

/** Renders the option-chip row element. */
function renderOptionChipRow(items: any) {
    const chipRow = document.createElement('div');
    chipRow.setAttribute('data-respond-options', '');
    for (const item of items) {
        chipRow.append(renderOptionChip(item));
    }
    return chipRow;
}

/** Run-level card display: 'hidden' only when every step hides and no chips render. */
export function pipelineCardDisplay(invocations: any) {
    const allStepsHidden = invocations
        .filter((invocation: any) => invocation?.pipeline)
        .every((invocation: any) => invocation.pipeline.display === 'hidden');
    const hasChips = invocations.some((invocation: any) => {
        const params = typeof invocation?.parameters === 'string' ? tryParse(invocation.parameters) : invocation?.parameters;
        return params && typeof params === 'object' && Object.values(params).some(Array.isArray);
    });
    return allStepsHidden && !hasChips ? 'hidden' : 'summary';
}

/**
 * Formats tool invocations as one card. Pipeline runs render as a single
 * `<details data-pipeline-run>` with a step section per round; array params
 * lift to a footer chip row outside the fold. All data-* attributes are
 * regex/sanitizer-stable anchors.
 */
/** Builds the per-invocation parameters markup, collecting option chips for the footer. */
function appendInvocationParams(item: any, invocation: any, optionChips: any) {
    const params = invocation.parameters;
    if (params && typeof params === 'object' && !Array.isArray(params)) {
        const entries = Object.entries(params);
        for (const [key, value] of entries) {
            if (invocation.pipeline && Array.isArray(value)) {
                optionChips.push(...value);
                continue;
            }
            if (entries.length > 1) {
                const label = document.createElement('div');
                label.classList.add('tool-invocation-key');
                label.setAttribute('data-tool-invocation-key', '');
                label.textContent = key;
                item.append(label);
            }
            item.append(renderInvocationValue(value));
        }
    } else {
        item.append(renderInvocationValue(params));
    }
}

/** Builds one tool-invocation item element. */
function buildInvocationItem(invocation: any) {
    // div, not section: <section data-pipeline-card> must stay the only
    // section in the markup so prompt-side strip can match it exactly.
    const item = document.createElement('div');
    item.classList.add('tool-invocation');
    item.setAttribute('data-tool-invocation', '');
    if (invocation.pipeline) {
        item.setAttribute('data-pipeline-step', invocation.pipeline.tool ?? invocation.name);
        item.setAttribute('data-pipeline-display', invocation.pipeline.display ?? 'summary');
    }
    if (invocation.error) {
        item.classList.add('tool-invocation-error');
        item.setAttribute('data-tool-invocation-error', '');
    }
    const header = document.createElement('div');
    header.classList.add('tool-invocation-name');
    header.setAttribute('data-tool-invocation-name', '');
    header.textContent = invocation.displayName || invocation.name;
    item.append(header);
    return item;
}

/** Builds the collapsed Raw <details> containing the formatted JSON payload. */
function buildRawDetails(data: any) {
    const detailsElement = document.createElement('details');
    detailsElement.classList.add('tool-invocations-raw');
    detailsElement.setAttribute('data-tool-invocations-raw', '');
    const summaryElement = document.createElement('summary');
    const preElement = document.createElement('pre');
    const codeElement = document.createElement('code');
    codeElement.classList.add('language-json');
    codeElement.textContent = JSON.stringify(data, null, 2);
    summaryElement.textContent = 'Raw';
    preElement.append(codeElement);
    detailsElement.append(summaryElement, preElement);
    return detailsElement;
}

export function formatToolInvocationMessage(invocations: any) {
    const data = structuredClone(invocations);
    data.forEach((i: any) => {
        i.parameters = tryParse(i.parameters);
        i.result = tryParse(i.result);
    });

    const runId = data.find((invocation: any) => invocation?.pipeline?.runId)?.pipeline?.runId ?? null;

    const root = document.createElement('details');
    root.classList.add('tool-invocations');
    root.setAttribute('data-tool-invocations', '');
    if (runId) {
        root.setAttribute('data-pipeline-run', runId);
    }
    if (data.some((invocation: any) => invocation?.pipeline?.display === 'full')) {
        root.setAttribute('open', '');
    }
    const outerSummary = document.createElement('summary');
    const toolNames = data.map((i: any) => i.displayName || i.name);
    outerSummary.textContent = `Tool calls: ${groupToolNames(toolNames)}`;
    root.append(outerSummary);

    const optionChips: any[] = [];
    for (const invocation of data) {
        const item = buildInvocationItem(invocation);
        appendInvocationParams(item, invocation, optionChips);

        if (invocation.error) {
            const resultLine = document.createElement('div');
            resultLine.classList.add('tool-invocation-result');
            resultLine.setAttribute('data-tool-invocation-result', '');
            resultLine.textContent = typeof invocation.result === 'string' ? invocation.result : JSON.stringify(invocation.result);
            item.append(resultLine);
        }
        root.append(item);
    }

    root.append(buildRawDetails(data));

    if (runId) {
        // Pipeline markup gets a single root so it can be embedded into the
        // final reply message and stripped from prompt sends by truncating
        // on this marker (the card always sits at the end of `mes`).
        const section = document.createElement('section');
        section.setAttribute('data-pipeline-card', '');
        section.append(root);
        if (optionChips.length) {
            section.append(renderOptionChipRow(optionChips));
        }
        return section.outerHTML;
    }

    if (!optionChips.length) {
        return root.outerHTML;
    }
    const wrapper = document.createElement('div');
    wrapper.setAttribute('data-invocation-card', '');
    wrapper.append(root);
    wrapper.append(renderOptionChipRow(optionChips));
    return wrapper.outerHTML;
}
