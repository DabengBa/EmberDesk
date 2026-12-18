// Shared leaf bridge for remaining native browser modules in public/scripts/
// so they share the exact same singleton instances (eventSource, CSRF token, i18n)
// and constants with the Vite-bundled React SPA.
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
