import { preserveMessageUid } from '../../../public/scripts/message-uid.js';
import { ensureMessageMediaIsArray } from '../../../public/scripts/message-service.js';

function reconcileEntry(previousEntry, entry) {
    if (!previousEntry || typeof previousEntry !== 'object') return entry;
    try {
        if (JSON.stringify(previousEntry) === JSON.stringify(entry)) return previousEntry;
    } catch {
        // Non-serializable values fall through to the identity comparison.
    }
    const sameIdentity = typeof entry === 'object' && entry !== null
        && Boolean(previousEntry.is_user) === Boolean(entry.is_user)
        && Boolean(previousEntry.is_system) === Boolean(entry.is_system)
        && previousEntry.name === entry.name
        && previousEntry.mes === entry.mes
        && previousEntry.send_date === entry.send_date;
    if (sameIdentity) preserveMessageUid(previousEntry, entry);
    return entry;
}

export function reconcileReloadedMessages(previousMessages, incomingMessages) {
    const prior = Array.isArray(previousMessages) ? previousMessages : [];
    const nextList = Array.isArray(incomingMessages) ? incomingMessages : [];
    return nextList.map((entry, index) => {
        ensureMessageMediaIsArray(entry);
        return reconcileEntry(prior[index], entry);
    });
}
