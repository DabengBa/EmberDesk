const SUMMARY_VISIBLE_FIELDS = new Set([
    'disable',
    'comment',
    'key',
    'constant',
    'order',
    'probability',
    'useProbability',
    'position',
    'depth',
]);

/** Shared remount predicate for React World Info command results. */
export function shouldRemountWorldInfoCommand(result: any, commandName: any, args: any) {
    if (commandName === 'setSelectionBlocked' || commandName === 'setOperationListener') return false;
    if (commandName === 'updateEntryFields') {
        // Refresh the list snapshot whenever a summary-visible field (title,
        // keywords, enabled/constant toggle, order, position, probability) is
        // saved so the left entry list stays in sync immediately.
        const fields = args?.[1];
        const keys = fields && typeof fields === 'object' ? Object.keys(fields) : [];
        return result !== false && keys.some(key => SUMMARY_VISIBLE_FIELDS.has(key));
    }
    // Field edits keep local draft focus; the scan depth input commits on blur.
    return commandName !== 'setScanDepth';
}
