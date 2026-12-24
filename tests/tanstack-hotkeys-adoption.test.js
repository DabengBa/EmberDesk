import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { formatForAria, formatForDisplay, validateHotkey } from '@tanstack/react-hotkeys';
import {
    appHotkeys,
    CUSTOM_HOTKEYS_STORAGE_KEY,
    OPEN_HOTKEYS_CHEATSHEET_EVENT,
    openHotkeysCheatSheet,
    readCustomHotkeys,
    writeCustomHotkeys,
} from '../app/lib/hotkeys/app-hotkeys.ts';

describe('TanStack Hotkeys adoption', () => {
    test('appHotkeys catalog defines valid, metadata-complete shortcuts', () => {
        const entries = Object.entries(appHotkeys);
        expect(entries.length).toBeGreaterThanOrEqual(9);
        for (const [id, entry] of entries) {
            expect(entry.id).toBe(id);
            expect(entry.meta?.name).toBeTruthy();
            expect(entry.meta?.group).toBeTruthy();
            if (entry.hotkey) {
                const validation = validateHotkey(entry.hotkey);
                expect(validation.valid, `Invalid hotkey for ${id}: ${validation.errors.join(', ')}`).toBe(true);
                expect(formatForDisplay(entry.hotkey, { platform: 'mac' })).toBeTruthy();
                expect(formatForDisplay(entry.hotkey, { platform: 'linux' })).toBeTruthy();
                expect(formatForAria(entry.hotkey, { platform: 'linux' })).toBeTruthy();
            }
        }
    });

    test('readCustomHotkeys and writeCustomHotkeys persist and recover safely', () => {
        const store = new Map();
        const storage = {
            getItem: key => store.get(key) ?? null,
            setItem: (key, value) => store.set(key, value),
            removeItem: key => store.delete(key),
        };

        expect(readCustomHotkeys(storage)).toEqual({});

        writeCustomHotkeys({ 'workspace.shortcutsHelp': 'Mod+Shift+/' }, storage);
        expect(store.has(CUSTOM_HOTKEYS_STORAGE_KEY)).toBe(true);
        expect(readCustomHotkeys(storage)).toEqual({ 'workspace.shortcutsHelp': 'Mod+Shift+/' });

        // Resetting to empty removes the storage key cleanly.
        writeCustomHotkeys({}, storage);
        expect(store.has(CUSTOM_HOTKEYS_STORAGE_KEY)).toBe(false);

        // Corrupted JSON falls back to an empty override map.
        store.set(CUSTOM_HOTKEYS_STORAGE_KEY, '{not-valid-json');
        expect(readCustomHotkeys(storage)).toEqual({});
        expect(readCustomHotkeys(null)).toEqual({});
    });

    test('migrated React surfaces use @tanstack/react-hotkeys without raw document keydown listeners', () => {
        const migratedFiles = [
            '../app/components/main-chat/useMainChatHotkeys.ts',
            '../app/components/ai-config/PresetActionsMenu.tsx',
            '../app/components/authoring/AuthoringWorkspacePanel.tsx',
            '../app/components/authoring/AuthoringWorkspacePanelParts.tsx',
            '../app/components/character-library/CharacterLibraryToolbar.tsx',
            '../app/components/character-library/ExternalImportDialog.tsx',
            '../app/components/prompt-panel/PromptPanel.tsx',
            '../app/components/regex/RegexRuleList.tsx',
            '../app/components/tags/BulkTagEditor.tsx',
            '../app/components/fields/CharacterTagManagerDialog.tsx',
            '../app/components/hotkeys/AppHotkeysRoot.tsx',
            '../app/components/hotkeys/HotkeysCheatSheetDialog.tsx',
        ];
        for (const relPath of migratedFiles) {
            const source = readFileSync(new URL(relPath, import.meta.url), 'utf8');
            expect(source, `${relPath} should import @tanstack/react-hotkeys`).toContain('@tanstack/react-hotkeys');
            expect(source, `${relPath} should not register raw document keydown listeners`).not.toContain('document.addEventListener(\'keydown\'');
        }

        const clientSource = readFileSync(new URL('../app/client.tsx', import.meta.url), 'utf8');
        expect(clientSource).toContain('<AppHotkeysRoot>');
    });

    test('legacy hotkeys help entry and topbar button wire directly into HotkeysCheatSheetDialog', () => {
        const templatesSource = readFileSync(new URL('../app/lib/templates.ts', import.meta.url), 'utf8');
        expect(templatesSource).toContain('data-open-hotkeys-dialog');

        const systemMessagesSource = readFileSync(new URL('../app/lib/chat/messages/system-messages.ts', import.meta.url), 'utf8');
        expect(systemMessagesSource).toContain(OPEN_HOTKEYS_CHEATSHEET_EVENT);

        const rootSource = readFileSync(new URL('../app/components/hotkeys/AppHotkeysRoot.tsx', import.meta.url), 'utf8');
        expect(rootSource).toContain('OPEN_HOTKEYS_CHEATSHEET_EVENT');
        expect(rootSource).toContain('[data-open-hotkeys-dialog]');

        const panelsSource = readFileSync(new URL('../app/workspace-panels.tsx', import.meta.url), 'utf8');
        expect(panelsSource).toContain('data-workspace-shell-hotkeys-button="true"');
        expect(panelsSource).toContain('openHotkeysCheatSheet()');

        const dispatched = [];
        const previousWindow = globalThis.window;
        try {
            globalThis.window = {
                dispatchEvent: event => {
                    dispatched.push(event.type);
                    return true;
                },
            };
            openHotkeysCheatSheet();
        } finally {
            if (previousWindow === undefined) delete globalThis.window;
            else globalThis.window = previousWindow;
        }
        expect(dispatched).toEqual([OPEN_HOTKEYS_CHEATSHEET_EVENT]);
    });
});
