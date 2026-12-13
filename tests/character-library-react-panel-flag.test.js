import { describe, expect, test } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

function read(relativePath) {
    return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

describe('character library React sole owner', () => {
    test('always enables the React character library owner without a product flag branch', () => {
        const librarySource = read('app/lib/characters/library-runtime.js');
        const navigationOwner = read('app/lib/characters/character-lifecycle-workspace.js');
        expect(navigationOwner).toContain('return createWorkspaceShellPanelResult(\'characterLibrary\', true);');
        expect(librarySource).toContain('publishPanelProps: publishCharacterLibraryPanelProps');
        expect(read('app/lib/characters/library-runtime-dom.js')).toContain('ports.publishPanelProps(');
    });

    test('renders React-owned character rows instead of LegacyElementHost list rows', () => {
        const panelSource = read('app/components/character-library/CharacterLibraryPanel.tsx');
        expect(panelSource).toContain('CharacterLibraryCharacterRow');
        expect(panelSource).not.toContain('CharacterLibraryGroupRow');
        expect(panelSource).toContain('CharacterLibraryFolderRow');
        expect(panelSource).not.toContain('LegacyElementHost');
        expect(fs.existsSync(path.join(repoRoot, 'app/components/character-library/LegacyElementHost.tsx'))).toBe(false);
        expect(fs.existsSync(path.join(repoRoot, 'app/components/character-library/HostedDomSlot.tsx'))).toBe(true);
    });

    test('removes the retired character-library product flag and workspace bootstrap payload', () => {
        const serverMainSource = read('src/server-main.ts');

        expect(serverMainSource).not.toContain('injectWorkspaceReactFeatures');
        expect(serverMainSource).not.toContain('getWorkspaceReactFeatures');
    });

    test('removes retired character-library config and feature module', () => {
        const configSource = read('default/config.jsonc');
        expect(configSource).not.toMatch(/"react"\s*:/);
        expect(configSource).not.toMatch(/"panels"\s*:/);
        expect(configSource).not.toMatch(/"characterLibrary"\s*:/);
        expect(fs.existsSync(path.join(repoRoot, 'src/react-character-library-feature.js'))).toBe(false);
    });
});
