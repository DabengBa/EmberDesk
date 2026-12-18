/* global globalThis, window */
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const expectedExportNames = [
    'Bowser',
    'chevrotain',
    'css',
    'DOMPurify',
    'droll',
    'Fuse',
    'gzip',
    'Handlebars',
    'hljs',
    'isProbablyReaderable',
    'localforage',
    'lodash',
    'moment',
    'Readability',
    'seedrandom',
];

const legacyGlobalNames = [
    '_',
    'Fuse',
    'DOMPurify',
    'hljs',
    'localforage',
    'Handlebars',
    'diff_match_patch',
    'SVGInject',
    'showdown',
    'moment',
    'Popper',
    'droll',
];

async function importFreshSharedLibs() {
    vi.resetModules();
    return import('../app/lib/shared-libs.ts');
}

describe('frontend shared library boundary', () => {
    const originalDataRoot = globalThis.DATA_ROOT;
    const originalWindow = globalThis.window;
    const originalDocument = globalThis.document;

    beforeEach(() => {
        const documentStub = {
            addEventListener: () => {},
            getElementsByTagName: () => [],
            createElement: () => ({
                setAttribute: () => {},
                addEventListener: () => {},
                removeEventListener: () => {},
                appendChild: () => {},
                style: {},
            }),
            documentElement: {
                style: {},
            },
        };
        const windowStub = Object.assign(Object.create(globalThis), {
            document: documentStub,
        });
        windowStub.window = windowStub;
        windowStub.self = windowStub;
        globalThis.window = windowStub;
        globalThis.document = documentStub;
    });

    afterEach(() => {
        if (originalWindow === undefined) {
            delete globalThis.window;
        } else {
            globalThis.window = originalWindow;
        }
        if (originalDocument === undefined) {
            delete globalThis.document;
        } else {
            globalThis.document = originalDocument;
        }
        if (originalDataRoot === undefined) {
            delete globalThis.DATA_ROOT;
        } else {
            globalThis.DATA_ROOT = originalDataRoot;
        }
    });

    test('retires standalone public/lib.js build and exports shared libraries from app/lib/shared-libs.ts', async () => {
        const repoRoot = path.resolve(process.cwd(), '..');
        expect(fs.existsSync(path.join(repoRoot, 'public', 'lib.js'))).toBe(false);
        expect(fs.existsSync(path.join(repoRoot, 'src', 'middleware', 'vite-lib-serve.ts'))).toBe(false);

        const lib = await importFreshSharedLibs();
        expect(lib).not.toHaveProperty('sha256');
        expect(Object.keys(lib).sort()).toEqual(expectedExportNames.toSorted());
        for (const exportName of expectedExportNames) {
            expect(lib).toHaveProperty(exportName);
            expect(lib[exportName]).toBeDefined();
        }
    });

    test('does not install legacy library globals on import', async () => {
        await importFreshSharedLibs();
        for (const globalName of legacyGlobalNames) {
            expect(window).not.toHaveProperty(globalName);
        }
    });

    test('main SPA foundation build emits /react/login/workspace/foundation.js with expected exports', () => {
        const foundationOutputFile = path.resolve(process.cwd(), '..', 'app/dist/workspace/foundation.js');
        expect(fs.existsSync(foundationOutputFile)).toBe(true);
        const builtSource = fs.readFileSync(foundationOutputFile, 'utf8');
        const exportedNames = new Set();
        for (const match of builtSource.matchAll(/export\s*\{([^}]+)\}/g)) {
            for (const part of match[1].split(',')) {
                const trimmed = part.trim();
                if (!trimmed) continue;
                const aliasMatch = trimmed.match(/\bas\s+([A-Za-z_$][\w$]*)$/);
                exportedNames.add(aliasMatch ? aliasMatch[1] : trimmed);
            }
        }
        expect(exportedNames.has('sha256')).toBe(false);
        expect(exportedNames.has('Popper')).toBe(false);
        expect(exportedNames.has('showdown')).toBe(false);
        for (const exportName of expectedExportNames) {
            expect(exportedNames.has(exportName)).toBe(true);
        }
    });
});
