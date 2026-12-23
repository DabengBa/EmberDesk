/** Shared remount predicate for React World Info command results. */
export function shouldRemountWorldInfoCommand(result: any, commandName: any, args: any) {
    if (commandName === 'setSelectionBlocked' || commandName === 'setOperationListener') return false;
    if (commandName === 'updateEntryFields') {
        // The entry-row switch is the sole disable-only writer: remount so
        // its state repaints from a fresh snapshot. Other field edits keep
        // local draft focus.
        const fields = args?.[1];
        const keys = fields && typeof fields === 'object' ? Object.keys(fields) : [];
        return result !== false && keys.length > 0 && keys.every(key => key === 'disable');
    }
    // Field edits keep local draft focus; the scan depth input commits on blur.
    return commandName !== 'setScanDepth';
}
