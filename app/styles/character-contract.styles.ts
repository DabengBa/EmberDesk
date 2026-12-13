

/**
 * M2 character/tag/file-form styling contract.
 *
 * The selectors and ids below are still consumed by legacy scripts and
 * extension hooks. Their visual declarations now live here (StyleX) instead
 * of public/style.css, public/css/tags.css, public/css/file-form.css and
 * public/css/character-group-overlay.css so React can own the surface while
 * keeping browser workflows usable.
 *
 * Protected legacy selectors retained as contract markers for extensions:
 * .character_select, .bogus_folder_select, .character_selected,
 * .bulk_select_checkbox, .tags_inline, .ch_fav.
 */

export const narrowScreen = '@media screen and (max-width: 600px)';

export const legacyDynamicViewportFallback = '@supports not (height: 1dvh)';

export const webkitScrollbar = '::-webkit-scrollbar';

export { characterShellStyles } from './character-contract.character-shell-styles.styles.ts';

export { characterEditorStyles } from './character-contract.character-editor-styles.styles.ts';

export { characterListStyles } from './character-contract.character-list-styles.styles.ts';

export { tagStyles } from './character-contract.tag-styles.styles.ts';

export { fileFormStyles } from './character-contract.file-form-styles.styles.ts';

export { characterOverlayStyles } from './character-contract.character-overlay-styles.styles.ts';
