// Integration test: the app-owned characters entry is the single owner of the
// classic authoring view state (menu type, create draft, session identity).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const storePath = path.join(repoRoot, 'app', 'stores', 'characters-store.ts');
const selectionPath = path.join(repoRoot, 'app', 'lib', 'characters', 'character-selection.ts');
const compatPath = path.join(repoRoot, 'app', 'compat', 'workspace-characters.ts');
const scriptPath = path.join(repoRoot, 'public', 'script.js');

function runProbe(source) {
    const compatSource = fs.readFileSync(compatPath, 'utf8')
        .replace(/from '\.\.\/stores\/characters-store'/, `from 'file://${storePath}'`)
        .replace(/from '\.\.\/lib\/characters\/character-selection'/, `from 'file://${selectionPath}'`)
        .replace(/from '(\.\.\/lib\/characters\/[^']+)'/g, (_, spec) => spec.includes('/lib/characters/')
            ? `from 'file://${path.join(repoRoot, 'app', spec.slice(3))}'`
            : spec);
    const cleanedSource = compatSource.replace(/^export \{[^\n]*\} from 'file:\/\/[^']+';\n/gm, '');
    const script = `
        const compat = await import('data:text/javascript,' + encodeURIComponent(${JSON.stringify(cleanedSource)}));
        const { getCharactersOwner, resetCharactersOwner, resetCharactersStore } = compat;
        ${source}
    `;
    return JSON.parse(execFileSync(
        process.execPath,
        ['--experimental-strip-types', '--input-type=module', '--eval', script],
        { cwd: repoRoot, encoding: 'utf8' },
    ));
}

test('owns menu, draft object and unique session identity with live compat exports', () => {
    const result = runProbe(`
        resetCharactersStore(); resetCharactersOwner();
        const owner = compat.getAuthoringOwner();
        const before = {
            menu: compat.menu_type,
            name: compat.create_save.name,
            depth: compat.create_save.depth_prompt_depth,
            role: compat.create_save.depth_prompt_role,
            sameDraft: compat.create_save === owner.getCreateSave(),
            identity: owner.getAuthoringIdentity(),
        };
        owner.setMenuType('create');
        const afterMenu = {
            menu: compat.menu_type,
            identityChanged: owner.getAuthoringIdentity() !== before.identity,
        };
        const draft = compat.create_save;
        draft.name = 'Draft';
        owner.invalidateAuthoringDraft();
        const invalidated = {
            identityChanged: owner.getAuthoringIdentity() !== before.identity,
            sameDraft: compat.create_save === draft,
            name: compat.create_save.name,
        };
        owner.setMenuType('character_edit');
        const afterEdit = {
            menu: compat.menu_type,
            identityChanged: owner.getAuthoringIdentity() !== before.identity,
        };
        console.log(JSON.stringify({ before, afterMenu, invalidated, afterEdit }));
    `);
    expect(result.before).toEqual({
        menu: '', name: '', depth: 4, role: 'system', sameDraft: true, identity: {},
    });
    expect(result.afterMenu).toEqual({ menu: 'create', identityChanged: true });
    expect(result.invalidated).toEqual({ identityChanged: true, sameDraft: true, name: 'Draft' });
    expect(result.afterEdit).toEqual({ menu: 'character_edit', identityChanged: true });
});

test('classic composition root has no parallel authoring state or identity writer', () => {
    const source = fs.readFileSync(scriptPath, 'utf8');
    expect(source).not.toMatch(/^export let (menu_type|create_save) = /m);
    expect(source).not.toMatch(/^let characterWorldDraftIdentity = /m);
    expect(source).toMatch(/export \{ characters, this_chid, name2, menu_type, create_save \} from '\/react\/login\/workspace\/characters\.js';/);
    expect(source).toMatch(/export \{[\s\S]*?menu_type[\s\S]*?create_save[\s\S]*?\} from '\/react\/login\/workspace\/characters\.js';/);
    expect(source).toMatch(/const authoringOwner = getAuthoringOwner\(\);/);
    expect(source).toMatch(/export function setMenuType\(value\) \{[\s\S]*?authoringOwner\.setMenuType\(value\);[\s\S]*?\}/);
    expect(source).toMatch(/export function setCharacterId\(value\) \{[\s\S]*?if \(previousId !== this_chid\) authoringOwner\.invalidateAuthoringDraft\(\);[\s\S]*?\}/);
});

test('shell menu adapter writes the DOM attribute synchronously', () => {
    const source = fs.readFileSync(scriptPath, 'utf8');
    const setMenuType = source.match(/export function setMenuType\(value\) \{[\s\S]*?\n\}/)?.[0] ?? '';
    expect(setMenuType).toContain('authoringOwner.setMenuType(value)');
    expect(setMenuType).toContain("document.getElementById('right-nav-panel').dataset.menuType = menu_type;");
});
