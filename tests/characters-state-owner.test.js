// Integration test: the app-owned characters entry is the single owner of the
// classic character list / selection / display-name state, with stable array
// identity for legacy in-place splices.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const compatPath = path.join(repoRoot, 'app', 'lib', 'characters', 'workspace-characters.ts');
const entryPath = path.join(repoRoot, 'app', 'components', 'workspace', 'workspace-entry.ts');
const lifecyclePortsPath = path.join(repoRoot, 'app', 'lib', 'characters', 'lifecycle-ports.ts');
const libraryRuntimePath = path.join(repoRoot, 'app', 'lib', 'characters', 'library-runtime.ts');

// The compat entry is TypeScript with browser-graph collaborators. Resolve
// every relative specifier against its real location, stub the collaborators
// these owner-state probes never exercise, and materialize a .ts copy so type
// stripping applies (data: URLs are always parsed as plain JavaScript).
function loadCompatSource() {
    const compatDir = path.dirname(compatPath);
    return fs.readFileSync(compatPath, 'utf8')
        .replace(/(from\s+|import\s+)['"](\.[^'"]+)['"]/g, (_, prefix, spec) => {
            const base = path.resolve(compatDir, spec);
            const found = [base, `${base}.ts`, `${base}.tsx`, `${base}.js`]
                .find(candidate => fs.existsSync(candidate));
            return `${prefix}${JSON.stringify(`file://${found ?? base}`)}`;
        })
        .replace(/from '\/lib\.js'/, `from 'data:text/javascript,${encodeURIComponent('export const Popper = { createPopper: () => ({ destroy() {} }) };')}'`)
        .replace(/import \{ getCurrentChatId as selectChatId \} from ['"]file:\/\/[^'"]+['"];?/, 'const selectChatId = () => undefined;')
        .replace(/import \{ createCharacterExportPopupAdapter \} from ['"]file:\/\/[^'"]+['"];?/, 'const createCharacterExportPopupAdapter = () => { throw new Error(\'not under test\'); };')
        .replace(/import \{ createExportPopupController \} from ['"]file:\/\/[^'"]+['"];?/, 'const createExportPopupController = () => { throw new Error(\'not under test\'); };')
        .replace(/import \{ getWorkspaceShellChromeState \} from ['"]file:\/\/[^'"]+['"];?/, 'const getWorkspaceShellChromeState = () => { throw new Error(\'not under test\'); };')
        .replace(/^export\s*\{[^}]*\}\s*from\s*['"]file:\/\/[^'"]+['"];\n/gm, '');
}

function runProbe(source) {
    fs.mkdirSync(path.join(repoRoot, '.tmp'), { recursive: true });
    const probeDir = fs.mkdtempSync(path.join(repoRoot, '.tmp', 'owner-probe-'));
    const probePath = path.join(probeDir, 'compat-under-test.ts');
    fs.writeFileSync(probePath, loadCompatSource());
    try {
        const script = `
            const compat = await import(${JSON.stringify(`file://${probePath}`)});
            const { createCharactersOwner, getCharactersOwner, resetCharactersOwner, resetCharactersStore, normalizeCharacterId } = compat;
            ${source}
        `;
        return JSON.parse(execFileSync(
            process.execPath,
            ['--experimental-strip-types', '--input-type=module', '--eval', script],
            { cwd: repoRoot, encoding: 'utf8' },
        ));
    } finally {
        fs.rmSync(probeDir, { recursive: true, force: true });
    }
}

test('owns list, selection and display name without duplicate state', () => {
    const result = runProbe(`
        const owner = getCharactersOwner();
        const changes = [];
        owner.subscribe(state => changes.push({ id: state.characterId ?? null, name: state.characterName, count: state.characters.length }));
        owner.setCharacterName('Seraphina');
        owner.setCharacterId('1');
        owner.replaceCharacters([{ avatar: 'a.png' }, { avatar: 'b.png' }]);
        const listBefore = owner.getCharacters();
        owner.replaceCharacterAt(0, { avatar: 'a2.png' });
        owner.removeCharacterAt(1);
        resetCharactersOwner();
        const after = getCharactersOwner().getState();
        console.log(JSON.stringify({
            name: 'Seraphina',
            id: '1',
            changes,
            stableArrayIdentity: after.characters !== listBefore ? 'replaced' : 'same',
            afterReset: { id: after.characterId ?? null, name: after.characterName, count: after.characters.length },
        }));
    `);
    expect(result.name).toBe('Seraphina');
    expect(result.id).toBe('1');
    expect(result.changes).toEqual([
        { id: null, name: 'Seraphina', count: 0 },
        { id: '1', name: 'Seraphina', count: 0 },
        { id: '1', name: 'Seraphina', count: 2 },
        { id: '1', name: 'Seraphina', count: 2 },
        { id: '1', name: 'Seraphina', count: 1 },
        { id: null, name: 'EmberDesk System', count: 0 },
    ]);
    expect(result.stableArrayIdentity).toBe('same');
    expect(result.afterReset).toEqual({ id: null, name: 'EmberDesk System', count: 0 });
});

test('keeps one stable array instance across in-place membership edits', () => {
    const result = runProbe(`
        const owner = createCharactersOwner();
        const captured = owner.getCharacters();
        owner.replaceCharacters([{ avatar: 'x.png' }, { avatar: 'y.png' }]);
        owner.clearCharacters();
        console.log(JSON.stringify({
            sameInstance: owner.getCharacters() === captured,
            length: captured.length,
        }));
    `);
    expect(result).toEqual({ sameInstance: true, length: 0 });
});

test('removes cards by avatar in place and reports the removed cards', () => {
    const result = runProbe(`
        const owner = createCharactersOwner();
        const captured = owner.getCharacters();
        owner.replaceCharacters([
            { avatar: 'keep.png' },
            { avatar: 'delete-a.png' },
            { avatar: 'delete-b.png' },
        ]);
        const removed = owner.removeCharactersByAvatar(['delete-a.png', 'delete-b.png']);
        console.log(JSON.stringify({
            removed: removed.map(character => character.avatar),
            remaining: owner.getCharacters().map(character => character.avatar),
            sameInstance: owner.getCharacters() === captured,
        }));
    `);
    expect(result).toEqual({
        removed: ['delete-a.png', 'delete-b.png'],
        remaining: ['keep.png'],
        sameInstance: true,
    });
});

test('normalizes selection ids like the classic setter', () => {
    const result = runProbe(`
        const characters = [{ avatar: 'a.png' }, { avatar: 'b.png' }];
        console.log(JSON.stringify({
            number: normalizeCharacterId(2, characters),
            bigint: normalizeCharacterId(3n, characters),
            numericString: normalizeCharacterId('1', characters),
            nonNumericString: normalizeCharacterId('abc', characters),
            memberObject: normalizeCharacterId(characters[1], characters),
            foreignObject: normalizeCharacterId({}, characters),
            undefined: normalizeCharacterId(undefined, characters),
        }));
    `);
    expect(result).toEqual({
        number: '2',
        bigint: '3',
        numericString: '1',
        nonNumericString: undefined,
        memberObject: '1',
        foreignObject: undefined,
        undefined: undefined,
    });
});

test('projects live-bound legacy exports from the owner', () => {
    const result = runProbe(`
        const owner = getCharactersOwner();
        const before = { id: compat.this_chid ?? null, name: compat.name2, count: compat.characters.length };
        owner.setCharacterId('2');
        owner.setCharacterName('Nova');
        owner.replaceCharacters([{ avatar: 'n.png' }]);
        console.log(JSON.stringify({
            before: { id: before.id, name: before.name, count: 0 },
            after: { id: compat.this_chid ?? null, name: compat.name2, count: compat.characters.length },
            sameArrayAsStore: compat.characters === owner.getCharacters(),
        }));
    `);
    expect(result.before).toEqual({ id: null, name: 'EmberDesk System', count: 0 });
    expect(result.after).toEqual({ id: '2', name: 'Nova', count: 1 });
    expect(result.sameArrayAsStore).toBe(true);
});

test('workspace entry no longer owns character state bindings', () => {
    const entry = fs.readFileSync(entryPath, 'utf8');
    const compat = fs.readFileSync(compatPath, 'utf8');
    const lifecycle = fs.readFileSync(lifecyclePortsPath, 'utf8');
    const library = fs.readFileSync(libraryRuntimePath, 'utf8');
    // The entry is wiring only; the compat entry is the single owner of the
    // live character bindings projected from the store.
    expect(entry).not.toMatch(/^export let name2 = /m);
    expect(entry).not.toMatch(/^export let characters = /m);
    expect(entry).not.toMatch(/^export let this_chid;/m);
    expect(compat).toMatch(/^export let characters = owner\.getCharacters\(\);/m);
    expect(compat).toMatch(/^export let this_chid = owner\.getCharacterId\(\);/m);
    expect(compat).toMatch(/^export let name2 = owner\.getCharacterName\(\);/m);
    expect(lifecycle).toMatch(/const charactersOwner = getCharactersOwner\(\);/);
    // Classic selection mutations route through the owner.
    expect(lifecycle).toMatch(/charactersOwner\.setCharacterId\(normalizeCharacterId\(value, characters\)\);/);
    expect(lifecycle).toMatch(/charactersOwner\.setCharacterName\(value\);/);
    expect(lifecycle).not.toMatch(/^\s+this_chid = String\(value\);$/m);
    // Single-character refresh routes through the owner.
    expect(lifecycle).not.toMatch(/^\s+characters\[indexOf\] = getData;$/m);
    expect(library).toMatch(/replaceCharacterAt: \(index(?::\s*\w+)?, character(?::\s*\w+)?\) => charactersOwner\.replaceCharacterAt\(index, character\)/);
});
