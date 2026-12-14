import type { ServerPromptMessage } from './server-prompt/history.ts';
import type { Injection, Role } from './server-prompt/world-info.ts';

const roleOrder: Role[] = ['system', 'user', 'assistant'];

/** Apply absolute injections in the reference reverse-history depth/order/role order. */
export function groupInjections(injections: Injection[], historyLength: number) {
    const groups = new Map<number, Injection[]>();
    for (const entry of injections) {
        if (!Number.isInteger(entry.depth) || entry.depth < 0) continue;
        const bucket = groups.get(entry.depth) ?? [];
        bucket.push(entry);
        groups.set(entry.depth, bucket);
    }
    return [...groups].sort(([a], [b]) => a - b).map(([depth, entries]) => {
        const order = [...new Set(entries.map(entry => entry.order))].sort((a, b) => a - b);
        const messages = order.flatMap(priority => roleOrder.slice().reverse().flatMap(role => {
            const matching = entries.filter(entry => entry.order === priority && entry.role === role);
            const content = matching.map(entry => entry.content.trim()).filter(Boolean).join('\n');
            return content ? [{ role, content }] : [];
        }));
        return [Math.max(0, historyLength - depth), messages] as const;
    });
}

export function squash(messages: ServerPromptMessage[], newChat: ServerPromptMessage) {
    const result: ServerPromptMessage[] = [];
    for (const message of messages) {
        if (message.role === 'system' && message.content === '') continue;
        const last = result.at(-1);
        if (last?.role === 'system' && message.role === 'system' && typeof last.content === 'string' && typeof message.content === 'string' && last !== newChat && message !== newChat && !last.name && !message.name) last.content += `\n${message.content}`;
        else result.push(message !== newChat && message.role === 'system' && typeof message.content === 'string' ? { ...message } : message);
    }
    return result;
}
