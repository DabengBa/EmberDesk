import { defineAppHotkeys, type CustomHotkeys } from '@tanstack/react-hotkeys';

export const CUSTOM_HOTKEYS_STORAGE_KEY = 'emberdesk.customHotkeys.v1';
export const OPEN_HOTKEYS_CHEATSHEET_EVENT = 'emberdesk:open-hotkeys-cheatsheet';

export function openHotkeysCheatSheet(): void {
    if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent(OPEN_HOTKEYS_CHEATSHEET_EVENT));
    }
}

/**
 * Centralized, type-safe application hotkey catalog for EmberDesk.
 *
 * Components attach runtime callbacks with `useHotkey(appHotkeys[id], ...)`
 * or `useHotkeys([...])`, while the shortcuts cheat sheet and settings UI
 * read every declared shortcut via `useAppHotkeyList()` regardless of which
 * panels or routes are currently mounted.
 */
export const appHotkeys = defineAppHotkeys({
    'chat.commitOrSend': {
        hotkey: 'Control+Enter',
        meta: {
            name: 'Send / Save edit',
            description: 'Save the active message edit, send a composer draft or attachment, or regenerate when empty',
            group: 'Chat',
        },
        options: {
            ignoreInputs: false,
            preventDefault: false,
            stopPropagation: false,
            requireReset: true,
        },
    },
    'chat.cancelOrStop': {
        hotkey: 'Escape',
        meta: {
            name: 'Cancel edit / Stop generation',
            description: 'Cancel an active message or reasoning edit, or stop an in-progress AI reply',
            group: 'Chat',
        },
        options: {
            ignoreInputs: false,
            preventDefault: false,
            stopPropagation: false,
        },
    },
    'chat.editLastMessage': {
        hotkey: 'ArrowUp',
        meta: {
            name: 'Edit last message',
            description: 'When the chat input is empty and the cursor is at the start, edit the latest message',
            group: 'Chat',
        },
        options: {
            ignoreInputs: false,
            preventDefault: false,
            stopPropagation: false,
        },
    },
    'chat.editLastUserMessage': {
        hotkey: 'Control+ArrowUp',
        meta: {
            name: 'Edit last user message',
            description: 'When the chat input is empty and the cursor is at the start, edit your latest message',
            group: 'Chat',
        },
        options: {
            ignoreInputs: false,
            preventDefault: false,
            stopPropagation: false,
        },
    },
    'chat.scrollToContext': {
        hotkey: 'Control+Shift+ArrowUp',
        meta: {
            name: 'Scroll to context line',
            description: 'Jump the chat viewport to the context boundary marker',
            group: 'Chat',
        },
        options: {
            ignoreInputs: false,
        },
    },
    'chat.scrollToBottom': {
        hotkey: 'Control+Shift+ArrowDown',
        meta: {
            name: 'Scroll chat to bottom',
            description: 'Jump the chat viewport to the latest message',
            group: 'Chat',
        },
        options: {
            ignoreInputs: false,
        },
    },
    'authoring.save': {
        hotkey: 'Mod+S',
        scope: 'authoring',
        meta: {
            name: 'Save character draft',
            description: 'Save pending edits in the character authoring panel or expanded field editor',
            group: 'Authoring',
        },
        options: {
            ignoreInputs: false,
        },
    },
    'import.submit': {
        hotkey: 'Mod+Enter',
        scope: 'external-import',
        meta: {
            name: 'Submit external import',
            description: 'Start importing links or IDs in the external import dialog',
            group: 'Character Library',
        },
        options: {
            ignoreInputs: false,
        },
    },
    'workspace.shortcutsHelp': {
        hotkey: 'Mod+/',
        scope: 'global',
        meta: {
            name: 'Keyboard shortcuts',
            description: 'Open or close the keyboard shortcuts reference and rebinding dialog',
            group: 'Workspace',
        },
    },
});

declare module '@tanstack/react-hotkeys' {
    interface Register {
        appHotkeys: typeof appHotkeys;
    }
}

export type EmberDeskCustomHotkeys = CustomHotkeys<typeof appHotkeys>;

export function readCustomHotkeys(storage: Pick<Storage, 'getItem'> | null | undefined = safeLocalStorage()): EmberDeskCustomHotkeys {
    if (!storage) return {};
    try {
        const raw = storage.getItem(CUSTOM_HOTKEYS_STORAGE_KEY);
        if (!raw) return {};
        const parsed: unknown = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
        return parsed as EmberDeskCustomHotkeys;
    } catch {
        return {};
    }
}

export function writeCustomHotkeys(
    customHotkeys: EmberDeskCustomHotkeys,
    storage: Pick<Storage, 'setItem' | 'removeItem'> | null | undefined = safeLocalStorage(),
): void {
    if (!storage) return;
    try {
        const entries = Object.keys(customHotkeys);
        if (entries.length === 0) {
            storage.removeItem(CUSTOM_HOTKEYS_STORAGE_KEY);
            return;
        }
        storage.setItem(CUSTOM_HOTKEYS_STORAGE_KEY, JSON.stringify(customHotkeys));
    } catch {
        // Ignore storage quota or private browsing errors.
    }
}

function safeLocalStorage(): Storage | null {
    try {
        return typeof globalThis !== 'undefined' && 'localStorage' in globalThis ? globalThis.localStorage : null;
    } catch {
        return null;
    }
}
