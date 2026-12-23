import { createWorldInfoEntryFieldDefinitions, createWorldInfoEntryTemplate } from './world-info-domain-field-defaults.ts';

/** Standalone entry defaults and compatibility commands. */
export function createWorldInfoEntryCommands({ getFreeWorldEntryUid, Popup, t, escapeHtml }: Record<string, any>) {
    /**
     * Duplicate a WI entry by copying all of its properties and assigning a new uid
     * @param {*} data - The data of the book
     * @param {number} uid - The uid of the entry to copy in this book
     * @returns {*} The new WI duplicated entry
     */
    function duplicateWorldInfoEntry(data: any, uid: any) {
        if (!data || !('entries' in data) || !data.entries[uid]) {
            return;
        }

        // Exclude uid and gather the rest of the properties
        const originalData = structuredClone(data.entries[uid]);
        delete originalData.uid;

        // Create new entry and copy over data
        const entry = createWorldInfoEntry(data.name, data);
        Object.assign(entry as Record<string, any>, originalData);

        return entry;
    }

    /**
     * Deletes a WI entry, with a user confirmation dialog
     * @param {*[]} data - The data of the book
     * @param {number} uid - The uid of the entry to copy in this book
     * @param {object} [options={}] - Optional arguments
     * @param {boolean} [options.silent=false] - Whether to prompt the user for deletion or just do it
     * @returns {Promise<boolean>} Whether the entry deletion was successful
     */
    async function deleteWorldInfoEntry(data: any, uid: any, { silent = false } = {}) {
        if (!data || !('entries' in data)) {
            return;
        }

        const entry = data.entries[uid];
        if (!entry) {
            return false;
        }

        let previewText = '';
        if (entry.comment && entry.comment.trim()) {
            previewText = entry.comment.trim();
        } else if (entry.content) {
            const lines = entry.content.split(/\r?\n/).filter((line: any) => line.trim());
            previewText = lines.slice(0, 2).join('\n');
        }

        const popupHeader = t`Delete world info entry with UID: ${uid}?`;
        const popupText = previewText
            ? `<strong>${t`Entry`}:</strong><br>${escapeHtml(previewText).replace(/\n/g, '<br>')}<br><br>${t`This action is irreversible!`}`
            : t`This action is irreversible!`;

        const confirmation = silent || await Popup.show.confirm(popupHeader, popupText);
        if (!confirmation) {
            return false;
        }

        delete data.entries[uid];
        return true;
    }

    const newWorldInfoEntryDefinition = createWorldInfoEntryFieldDefinitions();

    const newWorldInfoEntryTemplate = createWorldInfoEntryTemplate();

    /**
     * Creates a new world info entry from template.
     * @param {string} _name Name of the WI (unused)
     * @param {any} data WI data
     * @returns {object | undefined} New entry object or undefined if failed
     */
    function createWorldInfoEntry(_name: any, data: any) {
        const newUid = getFreeWorldEntryUid(data);

        if (!Number.isInteger(newUid)) {
            console.error('Couldn\'t assign UID to a new entry');
            return;
        }

        const newEntry = { uid: newUid, ...structuredClone(newWorldInfoEntryTemplate) };
        data.entries[newUid] = newEntry;

        return newEntry;
    }
    return { duplicateWorldInfoEntry, deleteWorldInfoEntry, newWorldInfoEntryDefinition, newWorldInfoEntryTemplate, createWorldInfoEntry };
}
