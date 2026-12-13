export function createTurnHash({ ignoreSymbol, stripMarkupForSummary }) {
    function fnv1aHex(value) {
        let hash = 0x811c9dc5;
        const text = String(value);
        for (let i = 0; i < text.length; i++) {
            hash ^= text.charCodeAt(i);
            hash = (hash + ((hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24))) >>> 0;
        }
        return hash.toString(16).padStart(8, '0');
    }

    function computeTurnHash(chat, turn) {
        const pieces = [];
        for (const item of turn?.items ?? []) {
            const message = chat[item.index];
            if (!message || typeof message !== 'object') {
                continue;
            }
            const flag = message.extra?.[ignoreSymbol]
                ? 'i'
                : message.is_system ? 's' : message.is_user ? 'u' : 'a';
            const text = flag === 's' || flag === 'i'
                ? ''
                : stripMarkupForSummary(message.mes, message.extra?.tool_invocations);
            pieces.push([
                item.id ?? `#${item.index}`,
                flag,
                String(message.name ?? ''),
                text,
            ].join('\u0000'));
        }
        return fnv1aHex(pieces.join('\u0001'));
    }

    return { fnv1aHex, computeTurnHash };
}
