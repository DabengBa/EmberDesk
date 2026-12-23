export { populateFileAttachment, appendFileContent } from './chat-attachments.ts';
export type { FileAttachment } from './chat-attachments.ts';
export { hasPendingFileAttachment } from '../pending-attachment.ts';
export { addDOMPurifyHooks } from '../purify-hooks.ts';
export { preserveNeutralChat, restoreNeutralChat } from '../neutral-state.ts';
export {
    encodeStyleTags,
    normalizeStyleTagsForMarkdown,
    decodeStyleTags,
    formatCreatorNotes,
    renderCreatorNotesFragment,
} from '../style-tags.ts';
export { openFileAttachmentPicker, initChatUtilities } from './chat-interactions.ts';
