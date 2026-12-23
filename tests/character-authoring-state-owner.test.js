// Integration test: the app-owned characters entry is the single owner of the
// classic authoring view state (menu type, create draft, session identity).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const compatPath = path.join(repoRoot, 'app', 'lib', 'characters', 'workspace-characters.ts');
const lifecyclePortsPath = path.join(repoRoot, 'app', 'lib', 'characters', 'lifecycle-ports.ts');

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
            const { getCharactersOwner, resetCharactersOwner, resetCharactersStore } = compat;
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

test('compat entry is the single owner of authoring state and identity', () => {
    const compat = fs.readFileSync(compatPath, 'utf8');
    const lifecycle = fs.readFileSync(lifecyclePortsPath, 'utf8');
    expect(compat).toMatch(/^export let menu_type = authoringOwner\.getMenuType\(\);/m);
    expect(compat).toMatch(/^export let create_save = authoringOwner\.getCreateSave\(\);/m);
    expect(compat).not.toMatch(/^let characterWorldDraftIdentity = /m);
    expect(compat).toMatch(/const authoringOwner = getAuthoringOwner\(\);/);
    expect(lifecycle).toMatch(/export function setMenuType\(value\b[^)]*\) \{[\s\S]*?authoringOwner\.setMenuType\(value\);[\s\S]*?\}/);
    expect(lifecycle).toMatch(/export function setCharacterId\(value\b[^)]*\) \{[\s\S]*?if \(previousId !== this_chid\) authoringOwner\.invalidateAuthoringDraft\(\);[\s\S]*?\}/);
});

test('shell menu adapter writes the DOM attribute synchronously', () => {
    const source = fs.readFileSync(lifecyclePortsPath, 'utf8');
    const setMenuType = source.match(/export function setMenuType\(value\b[^)]*\) \{[\s\S]*?\n\}/)?.[0] ?? '';
    expect(setMenuType).toContain('authoringOwner.setMenuType(value)');
    expect(setMenuType).toMatch(/const rightNav = document\.getElementById\('right-nav-panel'\);\s*if \(rightNav\) rightNav\.dataset\.menuType = menu_type;/);
});
