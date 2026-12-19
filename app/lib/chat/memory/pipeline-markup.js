export function pipelineTag(invocation) {
    const name = String(invocation?.pipeline?.tool ?? invocation?.name ?? '');
    return /^[a-zA-Z][a-zA-Z0-9_-]*$/.test(name) ? name : 'step';
}

/** Strip intermediate step blocks without dropping the final text of earlier runs in a continued reply. */
export function stripPipelineMarkup(content, invocations) {
    if (typeof content !== 'string' || !Array.isArray(invocations) || !invocations.length) return content;
    const blocks = new Map();
    for (const [index, invocation] of invocations.entries()) {
        const name = pipelineTag(invocation);
        const next = invocations[index + 1];
        const final = !next || invocation?.pipeline?.runId !== next?.pipeline?.runId;
        if (!blocks.has(name)) blocks.set(name, []);
        blocks.get(name).push(final);
    }
    if (blocks.size) {
        const tags = [...blocks.keys()].join('|');
        const pattern = new RegExp(`&lt;(${tags})&gt;([\\s\\S]*?)&lt;/\\1&gt;|<(${tags})>([\\s\\S]*?)</\\3>`, 'g');
        const reversed = [];
        let end = content.length;
        for (const { 0: block, 1: escaped, 2: escapedText, 3: raw, 4: rawText, index } of [...content.matchAll(pattern)].reverse()) {
            const final = blocks.get(escaped ?? raw).pop();
            reversed.push(content.slice(index + block.length, end), final === undefined ? block : final ? escapedText ?? rawText : '');
            end = index;
        }
        content = content.slice(0, end) + reversed.reverse().join('');
    }
    return content.replace(/<div data-respond-options[^>]*>[\s\S]*?<\/div><\/div>/g, '')
        .replace(/\s*<section data-pipeline-card\b[\s\S]*?<\/section>\s*/g, '')
        .replace(/\s*<section data-pipeline-card\b[\s\S]*$/, '');
}
