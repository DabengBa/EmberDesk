'use strict';
import toastr from '/react/login/workspace/notifications.js';

import { requireCharacterLifecycleShellContext } from './character-lifecycle-shell-context.js';
import { createBulkTagEditorRuntime, openCharacterTagManager } from './tags.js';
import { loadWorkspacePanelsModule } from './workspace-panels-react-bridge.js';
import { t } from '/react/login/workspace/foundation.js';

/**
 * Represents a tag control not bound to a single character.
 * Owns the shadow popup DOM, its Escape listener, and command-idle tracking.
 */
export class BulkTagPopupHandler {
    #previousFocus = null;
    #escapeListener = null;
    #popup = null;
    #cleanup = null;
    #generation = 0;
    #pendingTagActions = 0;

    get isBusy() {
        return this.#popup !== null || this.#pendingTagActions > 0;
    }

    /**
     * Wraps a tag command so refresh stays blocked while it runs and idle is
     * reported when it settles. A confirmation dialog can outlive the popup,
     * so the counter keeps refresh blocked after hide() until the command
     * finishes.
     *
     * @param {function(...any): any} command
     * @returns {function(...any): any}
     */
    #trackCommand(command) {
        return (...args) => {
            this.#pendingTagActions++;
            let settled = false;
            const settle = () => {
                if (settled) return;
                settled = true;
                this.#pendingTagActions = Math.max(0, this.#pendingTagActions - 1);
                window.dispatchEvent(new Event('character-library-bulk-idle'));
            };
            let result;
            try {
                result = command(...args);
            } catch (error) {
                settle();
                throw error;
            }
            if (result && typeof result.then === 'function') {
                return result.finally(settle);
            }
            settle();
            return result;
        };
    }

    /**
     * Keeps the runtime's snapshot/subscription but tracks every command.
     *
     * @param {object} runtime
     * @returns {object}
     */
    #trackRuntime(runtime) {
        const commands = Object.fromEntries(Object.entries(runtime.commands).map(([key, command]) => [key, this.#trackCommand(command)]));
        return { ...runtime, commands };
    }

    /** @param {number[]} characterIds */
    async show(characterIds) {
        const selected = characterIds.map(id => ({ id, character: requireCharacterLifecycleShellContext().state.characters[id] })).filter(entry => entry.character?.avatar);
        if (!selected.length) return;
        this.hide();
        const generation = ++this.#generation;
        const avatarKeys = selected.map(entry => entry.character.avatar);
        const avatars = selected.map(({ id, character }) => ({
            id: String(id), name: character.name, isFav: Boolean(character.data?.extensions?.fav),
            url: character.avatar === 'none' ? requireCharacterLifecycleShellContext().state.default_avatar : requireCharacterLifecycleShellContext().getThumbnailUrl('avatar', character.avatar),
        }));
        this.#previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        const popup = document.createElement('div');
        popup.id = 'bulk_tag_shadow_popup';
        const body = document.createElement('div');
        body.id = 'bulk_tag_popup';
        body.className = 'wider_dialogue_popup';
        body.setAttribute('role', 'dialog');
        body.setAttribute('aria-modal', 'true');
        body.setAttribute('aria-labelledby', 'bulk_tag_popup_title');
        popup.append(body);
        document.body.append(popup);
        this.#popup = popup;
        this.#escapeListener = event => {
            if (event.key === 'Escape' && !document.querySelector('dialog[open]')) {
                event.stopPropagation();
                this.hide();
            }
        };
        document.addEventListener('keydown', this.#escapeListener);
        try {
            const panels = await loadWorkspacePanelsModule();
            if (generation !== this.#generation || this.#popup !== popup) return;
            this.#cleanup = panels.publishBulkTagEditorProps(body, {
                runtime: this.#trackRuntime(createBulkTagEditorRuntime(avatarKeys)),
                avatars,
                onClose: () => this.hide(),
                onOpenTagManager: () => void openCharacterTagManager(),
            }, () => this.hide());
        } catch (error) {
            console.error('Failed to open bulk tag editor', error);
            toastr.error(t`Could not open tag editor.`);
            this.hide();
        }
    }

    hide() {
        ++this.#generation;
        if (this.#escapeListener) document.removeEventListener('keydown', this.#escapeListener);
        this.#escapeListener = null;
        const hadFocus = this.#popup?.contains(document.activeElement);
        this.#cleanup?.();
        this.#cleanup = null;
        this.#popup?.remove();
        this.#popup = null;
        if (hadFocus) this.#previousFocus?.focus();
        this.#previousFocus = null;
        // Pending tag commands may still be waiting on a confirmation; the
        // handler reports idle again when they settle.
        window.dispatchEvent(new Event('character-library-bulk-idle'));
    }
}
