import { ServerPromptError } from './server-prompt/snapshot.ts';
import type { ServerPromptMessage } from './server-prompt/history.ts';

type Selection = {
    budget: { fixed: number; measure: (messages: readonly object[], costs: ReadonlyMap<object, number>) => number };
    mediaCosts: ReadonlyMap<object, number>;
    assemble: (start: number) => ServerPromptMessage[];
    limit: number; currentUser: number;
    prepared: readonly { role: string; summaryText?: string }[];
    pipelineHistory: boolean;
};

export function selectPromptHistory({ budget, mediaCosts, assemble, limit, currentUser, prepared, pipelineHistory }: Selection) {
    const reserved = budget.fixed;
    const measure = (messages: ServerPromptMessage[]) => reserved + budget.measure(messages, mediaCosts);
    // Keep the current user turn (including the reply being continued) and
    // mandatory prompts before adding the newest contiguous older suffix.
    let start = currentUser;
    if (start < 0) start = Math.max(0, prepared.length - 1);
    let messages = assemble(start);
    let promptTokens = measure(messages);
    if (promptTokens > limit) throw new ServerPromptError('budget_exceeded', 'Mandatory prompts exceed the context size');
    const retain = (candidate: number) => {
        const previous = assemble(candidate);
        const tokens = measure(previous);
        if (tokens > limit) return false;
        start = candidate;
        messages = previous;
        promptTokens = tokens;
        return true;
    };
    if (pipelineHistory) {
        // A user turn and its replies enter or leave the retained suffix together.
        const boundaries = prepared.slice(0, start).flatMap((row, index) => !index || row.role === 'user' || row.summaryText !== undefined ? [index] : []);
        let fits = boundaries.length;
        let distance = 1;
        while (fits > 0 && retain(boundaries[Math.max(0, boundaries.length - distance)])) {
            fits = Math.max(0, boundaries.length - distance);
            distance *= 2;
        }
        let outside = Math.max(0, boundaries.length - distance);
        while (outside + 1 < fits) {
            const middle = Math.floor((outside + fits) / 2);
            if (retain(boundaries[middle])) fits = middle;
            else outside = middle;
        }
    } else {
        while (start > 0 && retain(start - 1)) { /* Keep fitting older groups. */ }
    }
    return { messages, promptTokens, start };
}
