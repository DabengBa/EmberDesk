/**
 * Session-scoped message identity for React row keys and frame ownership.
 *
 * Message objects in `chat[]` keep their object identity across splice,
 * reorder, and in-place edits (mes/extra mutation), so a WeakMap gives every
 * message a stable uid for React row commands and rendering without touching
 * the persisted data model. Compatibility commands continue to accept indices.
 */

const messageUids = new WeakMap<object, string>();
let uidCounter = 0;

/**
 * Returns a session-stable uid for a chat message object.
 */
export function getMessageUid(message: unknown): string {
    if (!message || typeof message !== 'object') {
        return '';
    }

    let uid = messageUids.get(message);
    if (!uid) {
        uid = `m${(uidCounter++).toString(36)}x${Math.random().toString(36).slice(2, 10)}`;
        messageUids.set(message, uid);
    }
    return uid;
}

/**
 * Copy a stable session UID from a previously mounted message object onto its
 * reloaded replacement when the message identity is unchanged.
 */
export function preserveMessageUid(fromMessage: unknown, toMessage: unknown): string {
    if (!toMessage || typeof toMessage !== 'object') {
        return '';
    }
    const existing = messageUids.get(toMessage);
    if (existing) {
        return existing;
    }
    const sourceUid = getMessageUid(fromMessage);
    if (!sourceUid) {
        return getMessageUid(toMessage);
    }
    messageUids.set(toMessage, sourceUid);
    return sourceUid;
}
