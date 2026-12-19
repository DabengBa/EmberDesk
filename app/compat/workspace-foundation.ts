// Shared runtime foundation bridge for remaining native browser modules in public/scripts/
// so they share the exact same singleton instances (eventSource, CSRF token, i18n, regex engine,
// and shell/UI port registries) and constants with the Vite-bundled React SPA.
export * from '../lib/constants';
export * from '../lib/request-context';
export * from '../lib/event-emitter';
export * from '../lib/events';
export * from '../lib/i18n/ui-locale';
export * from '../lib/i18n/data';
export * from '../lib/i18n/runtime';
export * from '../lib/user';
export * from '../lib/templates';
export * from '../lib/tokenizers/index';
export * from '../lib/utils/index';
export * from '../lib/shared-libs';
export { getRegexedString, regex_placement, isScopedScriptsAllowed, allowScopedScripts } from '../lib/regex/engine.js';
export { registerRegexShellContext } from '../lib/regex/shell-context.js';
export { registerWorldInfoUiPorts } from '../lib/world-info/ui-ports.js';
export * from '../stores/composer-store';
export * from '../lib/chat/ui-motion';
export * from '../lib/tool-bindings-core';
export * from '../lib/characters/external-media-authorization';
export * from '../lib/keyboard';
export * from '../lib/chat/ops-shell-context';
export * from '../lib/chat/external-media-policy';
export * from '../lib/chat/message-shell-context';
export * from '../lib/chat/message-css-policy';
export * from '../lib/chat/purify-hooks';
export * from '../lib/chat/pending-attachment';
export * from '../lib/chat/neutral-state';
export * from '../lib/characters/authoring-save-result';
export * from '../lib/characters/book-entry-ids';
export * from '../lib/characters/card-replacement';
export * from '../lib/characters/lifecycle-shell-context';
export * from '../lib/characters/sort-save-guard';
export * from '../lib/characters/version';
export * from '../lib/characters/delete-preflight';
export * from '../lib/characters/external-import';
export type * from '../lib/characters/char-data';
