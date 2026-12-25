import { describe, expect, test } from 'vitest';

import {
    openBoundWorldInfoBook,
    resolveBoundWorldInfoBookName,
} from '../app/lib/world-info/world-info-bound-book.ts';
import { readRepoFile } from './helpers/frontend-structure-contract.js';

function sliceCommand(source, commandName, length = 1200) {
    const start = source.indexOf(`${commandName}:`);
    if (start === -1) {
        throw new Error(`missing authoring command ${commandName}`);
    }
    return source.slice(start, start + length);
}

describe('bound World Info book resolution', () => {
    test('resolves the bound book when it is a real book in the world list', () => {
        expect(resolveBoundWorldInfoBookName('Colony Lore', ['Colony Lore', 'Orbital Archive'])).toBe('Colony Lore');
        expect(resolveBoundWorldInfoBookName('  Colony Lore  ', ['Colony Lore'])).toBe('Colony Lore');
        // Integer-named books stay resolvable: names win over indexes.
        expect(resolveBoundWorldInfoBookName('1', ['1', '2'])).toBe('1');
    });

    test('resolves to nothing when no book is bound', () => {
        expect(resolveBoundWorldInfoBookName('', ['Colony Lore'])).toBe('');
        expect(resolveBoundWorldInfoBookName('   ', ['Colony Lore'])).toBe('');
        expect(resolveBoundWorldInfoBookName(undefined, ['Colony Lore'])).toBe('');
        expect(resolveBoundWorldInfoBookName(null, ['Colony Lore'])).toBe('');
        expect(resolveBoundWorldInfoBookName(42, ['Colony Lore'])).toBe('');
    });

    test('resolves to nothing when the bound name is not an available book', () => {
        // A dangling link must disable the action instead of opening anything else.
        expect(resolveBoundWorldInfoBookName('Missing Book', ['Colony Lore'])).toBe('');
        expect(resolveBoundWorldInfoBookName('Colony Lore', [])).toBe('');
        expect(resolveBoundWorldInfoBookName('Colony Lore', undefined)).toBe('');
    });
});

describe('opening the bound book', () => {
    test('does not report a bound book opened when the editor blocks selection', async () => {
        await expect(openBoundWorldInfoBook({
            boundName: 'Colony Lore', worldNames: ['Colony Lore'], openEditor: async () => false,
        })).resolves.toBe('');
    });
    test('opens exactly the selected book and reports it', async () => {
        const opened = [];
        const result = await openBoundWorldInfoBook({
            boundName: 'Orbital Archive',
            worldNames: ['Colony Lore', 'Orbital Archive'],
            openEditor: name => {
                opened.push(name);
            },
        });

        expect(opened).toEqual(['Orbital Archive']);
        expect(result).toBe('Orbital Archive');
    });

    test('opens nothing and does not fall back when the binding is missing or dangling', async () => {
        const opened = [];
        const openEditor = name => {
            opened.push(name);
        };

        await expect(openBoundWorldInfoBook({ boundName: '', worldNames: ['Colony Lore'], openEditor }))
            .resolves.toBe('');
        await expect(openBoundWorldInfoBook({ boundName: 'Deleted Book', worldNames: ['Colony Lore'], openEditor }))
            .resolves.toBe('');
        await expect(openBoundWorldInfoBook({ boundName: 'Colony Lore', worldNames: [], openEditor }))
            .resolves.toBe('');
        await expect(openBoundWorldInfoBook({ boundName: undefined, worldNames: undefined, openEditor }))
            .resolves.toBe('');

        expect(opened).toEqual([]);
    });
});

describe('character authoring opens the currently bound World Info book', () => {
    test('the authoring command opens that book directly instead of the general panel', () => {
        const authoringSource = readRepoFile('app/lib/characters/authoring-react-commands.ts');
        const command = sliceCommand(authoringSource, 'openBoundWorldInfo');

        expect(command).toContain('boundName: payload?.draft?.characterWorld');
        expect(command).toContain('worldNames: world_names');
        expect(command).toContain('openEditor: openWorldInfoEditor');
        // No generic-drawer fallback and no world-binding popup: an absent or
        // dangling binding must not open something other than the bound book.
        expect(command).not.toContain('openWorkspaceShellWorldInfo');
        expect(command).not.toContain('openCharacterWorldPopup');
        expect(command).not.toContain('openWorldInfo()');
        expect(command).toContain('return false;');
    });

    test('the opened book is selected, not just revealed', () => {
        const worldInfoSource = readRepoFile('app/lib/world-info/world-info.ts');
        const opener = worldInfoSource.match(/export async function openWorldInfoEditor\(worldName: any\)[\s\S]*?\n\}/)?.[0] ?? '';

        expect(opener).toContain('await getWorldInfoShell().openWorldInfoPanel();');
        // The focused editor selection is what makes this "that book", not "the panel".
        expect(opener).toContain('if (!await selectWorldInfoEditorName(worldName)) return false;');
        // A blocked selection must not reveal the wrong book.
        expect(opener.indexOf('selectWorldInfoEditorName(worldName)')).toBeLessThan(opener.indexOf('openWorldInfoPanel()'));
        expect(opener).toContain('Lorebook \'${worldName}\' is not available in the world list.');
    });

    test('the mounted workbench repaints onto the opened book', () => {
        const authoringSource = readRepoFile('app/lib/characters/authoring-react-commands.ts');
        const command = sliceCommand(authoringSource, 'openBoundWorldInfo', 1600);

        // Selection lives in workbench session state, so the declarative owner
        // must receive a fresh snapshot after the bound book is opened.
        expect(command).toContain('const openedBookName = await openBoundWorldInfoBook(');
        expect(command).toMatch(/if \(openedBookName\) \{[\s\S]*await publishReactWorldInfoPanelSnapshot\(\);/);
        expect(command.indexOf('openBoundWorldInfoBook')).toBeLessThan(command.indexOf('publishReactWorldInfoPanelSnapshot'));
    });

    test('the bound-world field owns the button and disables it without a valid binding', () => {
        const panels = (readRepoFile('app/components/authoring/AuthoringWorkspacePanel.tsx') + readRepoFile('app/components/authoring/AuthoringWorkspacePanelBasics.tsx') + readRepoFile('app/components/authoring/AuthoringWorkspacePanelParts.tsx'));
        const fieldStart = panels.indexOf('data-react-authoring-field="characterWorld"');
        expect(fieldStart).toBeGreaterThan(-1);
        const field = panels.slice(fieldStart, fieldStart + 4300);

        expect(field).toContain('data-react-authoring-action="openBoundWorldInfo"');
        expect(field).toContain('isDisabled={!boundWorldInfoBookName || isActionPending}');
        expect(field).toContain('commands?.openBoundWorldInfo?.(characterToolActionPayload)');
        expect(panels).toContain('resolveBoundWorldInfoBookName(stringDraft(\'characterWorld\'), worldNames)');
    });

    test('the command is declared on the authoring bridge contract', () => {
        const commands = readRepoFile('app/lib/workspace/commands.ts');
        expect(commands).toContain('openBoundWorldInfo?(payload?: Record<string, unknown>): CommandResult;');
    });

    test('the button label is translated', () => {
        const zh = JSON.parse(readRepoFile('public/locales/zh-cn.json'));
        expect(zh['Open bound World Info book']).toMatch(/[\u4e00-\u9fff]/);
        expect(zh['No bound world book to open']).toMatch(/[\u4e00-\u9fff]/);
    });
});
