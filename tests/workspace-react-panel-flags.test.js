import { describe, expect, test } from '@jest/globals';
import fs from 'node:fs';

import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    hasEnabledWorkspaceReactPlaywrightFlag,
    shouldBuildCharacterLibraryPanel,
    shouldBuildWorkspacePanels,
} from './helpers/workspace-react-playwright-flags.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

function read(relativePath) {
    return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

describe('workspace React shell retirement', () => {
    test('removes shell feature flags and inline workspace bootstrap payloads', () => {
        const configSource = read('default/config.jsonc');
        const serverMainSource = read('src/server-main.ts');
        const shellSource = read('app/components/workspace/workspace-entry.ts');

        expect(configSource).not.toMatch(/"takeover"\s*:/);
        expect(configSource).not.toMatch(/"shell"\s*:/);
        expect(serverMainSource).not.toContain('injectWorkspaceReactFeatures');
        expect(serverMainSource).not.toContain('getWorkspaceReactFeatures');
        expect(shellSource).not.toContain('__emberDeskWorkspaceFeatures');
    });

    test('always builds React workspace assets without Playwright flag setup', () => {
        const seedSource = read('scripts/seed-dev-environment.mjs');

        expect(shouldBuildCharacterLibraryPanel({})).toBe(true);
        expect(shouldBuildWorkspacePanels({})).toBe(true);
        expect(hasEnabledWorkspaceReactPlaywrightFlag({})).toBe(false);
        expect(seedSource).not.toContain('EMBERDESK_FEATURES_REACT_SHELL_TAKEOVER');
        expect(seedSource).not.toContain('EMBERDESK_FEATURES_REACT_SHELL_STRICT');
        expect(seedSource).not.toContain('    shell:');
    });

    test('builds workspace dependencies with the single React build', () => {
        const scripts = JSON.parse(read('package.json')).scripts;

        expect(scripts['build:react']).toBe('vite build --mode login');
        expect(scripts['build:react:workspace-panels']).toBeUndefined();
    });
});
