/**
 * Deferred panel loader for lazy-loading heavy markup blocks.
 * Serves fragments from /panels/<id>.html, inserts them into
 * data-deferred-panel placeholders, localizes, and runs post-insert hooks.
 */

import { DOMPurify } from '../lib.js';
import { applyLocale } from './i18n.js';

/** @type {Map<string, 'loading'|'loaded'|'error'>} */
const panelState = new Map();

/** @type {Map<string, Promise<void>>} */
const inflight = new Map();

/** @type {Map<string, (container: HTMLElement) => void>} */
const onLoadHooks = new Map();

/**
 * Register a post-load hook for a panel.
 * @param {string} id Panel ID
 * @param {(container: HTMLElement) => void} hook
 */
export function registerPanelHook(id, hook) {
    onLoadHooks.set(id, hook);
}

/**
 * Ensure a deferred panel is loaded. Loads once, reuses on subsequent calls.
 * @param {string} id Panel ID matching the data-deferred-panel attribute and the fragment file name
 * @returns {Promise<void>}
 */
export async function ensurePanel(id) {
    if (panelState.get(id) === 'loaded') return;

    if (inflight.has(id)) return inflight.get(id);

    const promise = (async () => {
        try {
            panelState.set(id, 'loading');
            const container = document.querySelector(`[data-deferred-panel="${id}"]`);
            if (!container) {
                panelState.set(id, 'error');
                return;
            }

            const resp = await fetch(`/panels/${id}.html`);
            if (!resp.ok) throw new Error(`Failed to load panel ${id}: ${resp.status}`);

            const html = await resp.text();
            const fragment = DOMPurify.sanitize(html, { RETURN_DOM_FRAGMENT: true });
            if (!fragment) throw new Error(`Failed to render panel ${id}`);
            container.replaceChildren(fragment);

            // Localize inserted content
            applyLocale(container);

            // Run post-load hook
            const hook = onLoadHooks.get(id);
            if (hook) hook(container);

            panelState.set(id, 'loaded');
        } catch (err) {
            console.error(`Deferred panel ${id} load failed:`, err);
            panelState.set(id, 'error');

            // Show retry affordance
            const container = document.querySelector(`[data-deferred-panel="${id}"]`);
            if (container) {
                const retry = document.createElement('div');
                retry.className = 'deferred-panel-placeholder';
                retry.style.cssText = 'padding:1em;color:var(--SmartThemeQuoteColor);text-align:center;cursor:pointer;';
                retry.dataset.deferredRetry = id;
                const icon = document.createElement('i');
                icon.className = 'fa-solid fa-rotate-right';
                const label = document.createElement('span');
                label.dataset.i18n = 'Retry';
                label.textContent = 'Retry';
                retry.append(icon, ' ', label);
                container.replaceChildren(retry);
            }
        } finally {
            inflight.delete(id);
        }
    })();

    inflight.set(id, promise);
    return promise;
}

/**
 * Check if a panel is loaded.
 * @param {string} id
 * @returns {boolean}
 */
export function isPanelLoaded(id) {
    return panelState.get(id) === 'loaded';
}

// Auto-wire retry clicks
document.addEventListener('click', (e) => {
    const retryTarget = e.target.closest('[data-deferred-retry]');
    if (retryTarget) {
        ensurePanel(retryTarget.dataset.deferredRetry);
    }
});
