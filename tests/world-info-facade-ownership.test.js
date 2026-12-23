import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

test('import feedback has an explicit owner outside the World Info facade', () => {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const facade = fs.readFileSync(path.join(root, 'app/lib/world-info/world-info.ts'), 'utf8');
    expect(facade).not.toContain('function showWorldInfoBatchConflictPopup');
    expect(facade).not.toContain('function updateWorldInfoBatchProgress');
    const conflictOwner = fs.readFileSync(path.join(root, 'app/lib/world-info/world-info-import-runtime-conflicts.ts'), 'utf8');
    const progressOwner = fs.readFileSync(path.join(root, 'app/lib/world-info/world-info-import-runtime-progress.ts'), 'utf8');
    expect(conflictOwner).toContain('function showWorldInfoBatchConflictPopup');
    expect(progressOwner).toContain('function updateWorldInfoBatchProgress');
});

test('book lifecycle and character/chat commands have an owner outside the facade', () => {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const facade = fs.readFileSync(path.join(root, 'app/lib/world-info/world-info.ts'), 'utf8');
    expect(facade).not.toContain('async function renameWorldInfo(');
    expect(facade).not.toContain('async function moveWorldInfoEntry(');
    const commands = fs.readFileSync(path.join(root, 'app/lib/world-info/world-info-book-commands.ts'), 'utf8');
    expect(commands).toContain('async function renameWorldInfo(');
    expect(commands).toContain('async function moveWorldInfoEntry(');
});

test('book management dialogs and cascade feedback are owned by the book UI', () => {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const facade = fs.readFileSync(path.join(root, 'app/lib/world-info/world-info.ts'), 'utf8');
    expect(facade).not.toContain('async function deleteWorldInfoWithCascade(');
    const ui = fs.readFileSync(path.join(root, 'app/lib/world-info/world-info-book-ui.ts'), 'utf8');
    expect(ui).toContain('async function deleteWorldInfoWithCascade(');
});

test('panel event binding belongs to a dedicated UI adapter', () => {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const facade = fs.readFileSync(path.join(root, 'app/lib/world-info/world-info.ts'), 'utf8');
    expect(facade).not.toContain('$(\'#world_import_file\').on(\'change\'');
    const ui = fs.readFileSync(path.join(root, 'app/lib/world-info/world-info-panel-ui.ts'), 'utf8');
    expect(ui).toContain('document.querySelector(\'#world_import_file\')?.addEventListener(\'change\'');
});

test('book list replay and deletion reference cleanup live outside the facade', () => {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const facade = fs.readFileSync(path.join(root, 'app/lib/world-info/world-info.ts'), 'utf8');
    expect(facade).not.toContain('async function flushDeletedWorldsFromUI(');
    const sync = fs.readFileSync(path.join(root, 'app/lib/world-info/world-info-book-sync.ts'), 'utf8');
    expect(sync).toContain('async function flushDeletedWorldsFromUI(');
});

test('workbench dialogs and batch command presentation live outside the facade', () => {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const facade = fs.readFileSync(path.join(root, 'app/lib/world-info/world-info.ts'), 'utf8');
    expect(facade).not.toContain('async function promptApplyWorldInfoCurrentSorting(');
    const ui = fs.readFileSync(path.join(root, 'app/lib/world-info/world-info-editor-ui.ts'), 'utf8');
    expect(ui).toContain('async function promptApplyWorldInfoCurrentSorting(');
});

test('character embedded book and global selection adapters live outside the facade', () => {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const facade = fs.readFileSync(path.join(root, 'app/lib/world-info/world-info.ts'), 'utf8');
    expect(facade).not.toContain('function checkEmbeddedWorld(');
    expect(facade).not.toContain('function onWorldInfoChange(');
    const adapter = fs.readFileSync(path.join(root, 'app/lib/world-info/world-info-reference-ui.ts'), 'utf8');
    expect(adapter).toContain('function checkEmbeddedWorld(');
    expect(adapter).toContain('onWorldInfoChange: setWorldInfoGlobalActiveNames');
});

test('entry defaults and standalone entry commands have a separate owner', () => {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const facade = fs.readFileSync(path.join(root, 'app/lib/world-info/world-info.ts'), 'utf8');
    expect(facade).not.toContain('export function duplicateWorldInfoEntry(');
    const commands = fs.readFileSync(path.join(root, 'app/lib/world-info/world-info-entry-commands.ts'), 'utf8');
    expect(commands).toContain('function duplicateWorldInfoEntry(');
    expect(commands).toContain('newWorldInfoEntryDefinition =');
});
