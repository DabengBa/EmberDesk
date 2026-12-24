import { afterEach, describe, expect, vi, test } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { initStandaloneMode } from '../app/lib/workspace-startup.ts';

import {
    FIRST_PARTY_SCRIPT_JS_IMPORT_CONTRACT,
    FIRST_PARTY_SCRIPT_JS_IMPORT_ALLOWLIST,
    collectFirstPartyScriptJsImports,
    collectFirstPartyScriptJsImporters,
    collectForbiddenNameImporters,
} from './helpers/script-js-reverse-import-contract.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

function read(relativePath) {
    return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

function withScriptContractFixture(files, callback) {
    const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'emberdesk-script-contract-'));
    const scriptsRoot = path.join(fixtureRoot, 'public/scripts');
    fs.mkdirSync(scriptsRoot, { recursive: true });

    try {
        for (const [relativePath, source] of Object.entries(files)) {
            const absolutePath = path.join(scriptsRoot, relativePath);
            fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
            fs.writeFileSync(absolutePath, source);
        }
        return callback(fixtureRoot);
    } finally {
        fs.rmSync(fixtureRoot, { recursive: true, force: true });
    }
}

async function importRequestContextModule() {
    vi.resetModules();
    return import('../app/lib/request-context.ts');
}

const originalGlobals = {
    $: globalThis.$,
    fetch: globalThis.fetch,
    console: globalThis.console,
};

afterEach(() => {

    globalThis.$ = originalGlobals.$;
    globalThis.fetch = originalGlobals.fetch;
    globalThis.console = originalGlobals.console;
});

describe('script.js composition-root reverse-import contract', () => {
    test('retired singleton and runtime entry are absent', () => {
        expect(fs.existsSync(path.join(repoRoot, 'public/script.js'))).toBe(false);
        expect(fs.existsSync(path.join(repoRoot, 'public/scripts'))).toBe(false);
        expect(fs.existsSync(path.join(repoRoot, 'app/compat/workspace-runtime.ts'))).toBe(false);
        expect(read('app/components/workspace/workspace-entry.ts')).not.toMatch(/(?:from\s*|import\s*\()['"](?:[^'"]*\/)?script\.js(?:[?#][^'"]*)?['"]/);
    });
    test('first-party public/scripts modules cannot add new script.js reverse imports', () => {
        const actual = collectFirstPartyScriptJsImports();
        const allowlist = [...FIRST_PARTY_SCRIPT_JS_IMPORT_CONTRACT]
            .map(record => ({
                file: record.file,
                kind: record.kind,
                specifier: record.specifier,
                names: [...record.names].sort(),
            }))
            .sort((left, right) => left.file.localeCompare(right.file) || left.kind.localeCompare(right.kind) || left.specifier.localeCompare(right.specifier));

        expect(actual).toEqual(allowlist);
        expect(collectFirstPartyScriptJsImporters()).toEqual([...FIRST_PARTY_SCRIPT_JS_IMPORT_ALLOWLIST].sort());
    });

    test('no first-party module may import eventSource or event_types from script.js', () => {
        const hits = collectForbiddenNameImporters(['eventSource', 'event_types']);
        expect(hits).toEqual([]);
    });

    test('no first-party module may import getRequestHeaders from script.js', () => {
        const hits = collectForbiddenNameImporters(['getRequestHeaders']);
        expect(hits).toEqual([]);
    });

    test('detects side-effect, namespace, re-export, query, and dynamic reverse imports in contract fixtures', () => {
        withScriptContractFixture({
            'side-effect.js': 'import \'../script.js\';\n',
            'namespace.js': 'import * as shell from \'../script.js\';\nshell.eventSource.emit(\'event\');\n',
            'dynamic-namespace.js': 'const shell = await import(\'../script.js\');\nshell.event_types.APP_READY;\n',
            'dynamic-named.js': 'const { getRequestHeaders } = await import(\'../script.js\');\n',
            're-export.js': 'export { getRequestHeaders } from \'../script.js?cache=1\';\n',
            'export-all.js': 'export * from \'../script.js\';\n',
            'comment-only.js': '/** @type {import(\'../script.js\').eventSource} */\n',
        }, fixtureRoot => {
            expect(collectFirstPartyScriptJsImports(fixtureRoot)).toEqual([
                { file: 'dynamic-named.js', kind: 'dynamic', names: ['getRequestHeaders'], specifier: '../script.js' },
                { file: 'dynamic-namespace.js', kind: 'dynamic', names: ['<dynamic>'], specifier: '../script.js' },
                { file: 'export-all.js', kind: 'export', names: ['*'], specifier: '../script.js' },
                { file: 'namespace.js', kind: 'import', names: ['*'], specifier: '../script.js' },
                { file: 're-export.js', kind: 'export', names: ['getRequestHeaders'], specifier: '../script.js?cache=1' },
                { file: 'side-effect.js', kind: 'import', names: ['<side-effect>'], specifier: '../script.js' },
            ]);
            expect(collectForbiddenNameImporters(['eventSource', 'event_types', 'getRequestHeaders'], fixtureRoot)).toEqual([
                { file: 'dynamic-named.js', names: ['getRequestHeaders'] },
                { file: 'dynamic-namespace.js', names: ['event_types'] },
                { file: 'export-all.js', names: ['eventSource', 'event_types', 'getRequestHeaders'] },
                { file: 'namespace.js', names: ['eventSource'] },
                { file: 're-export.js', names: ['getRequestHeaders'] },
            ]);
        });
    });
});

describe('request context runtime contract', () => {
    test('preserves the pre-token CSRF header shape and supports omitContentType', async () => {
        const module = await importRequestContextModule();

        expect(module.getRequestHeaders()).toEqual({
            'Content-Type': 'application/json',
            'X-CSRF-Token': undefined,
        });
        expect(module.getRequestHeaders({ omitContentType: true })).toEqual({
            'X-CSRF-Token': undefined,
        });
    });

    test('loads the CSRF token into subsequent request headers', async () => {
        const module = await importRequestContextModule();
        globalThis.fetch = vi.fn(async () => ({
            json: async () => ({ token: 'csrf-test-token' }),
        }));

        await expect(module.loadCsrfToken()).resolves.toBeUndefined();
        expect(module.getRequestHeaders()).toEqual({
            'Content-Type': 'application/json',
            'X-CSRF-Token': 'csrf-test-token',
        });
    });

    test('propagates CSRF fetch errors to the bootstrap owner', async () => {
        const module = await importRequestContextModule();
        globalThis.fetch = vi.fn(async () => {
            throw new Error('csrf unavailable');
        });

        await expect(module.loadCsrfToken()).rejects.toThrow('csrf unavailable');
    });

    test('provides the current token for multipart requests without setting a content type', async () => {
        const module = await importRequestContextModule();
        globalThis.fetch = vi.fn(async () => ({ json: async () => ({ token: 'loaded-token' }) }));
        await module.loadCsrfToken();
        expect(module.getRequestHeaders({ omitContentType: true })).toEqual({ 'X-CSRF-Token': 'loaded-token' });
    });
});

describe('standalone mode runtime contract', () => {
    test.each([true, false])('preserves body classes when standalone is %s', standalone => {
        const classes = new Set(['existing']);
        const body = { classList: { add: value => classes.add(value) } };
        const matchMedia = vi.fn(() => ({ matches: standalone }));
        initStandaloneMode({ matchMedia }, { body });

        expect(matchMedia).toHaveBeenCalledWith('(display-mode: standalone)');
        expect([...classes]).toEqual(standalone ? ['existing', 'PWA'] : ['existing']);
    });
});

describe('native-ready entry DOM contracts', () => {

    function classList(initial) {
        const values = new Set(initial);
        return {
            values,
            toggle(name, force) { if (force) values.add(name); else values.delete(name); },
            remove(name) { values.delete(name); },
        };
    }

    function runtime(elements, extra = {}) {
        const document = { getElementById: id => elements[id] ?? null };
        const $ = selector => {
            const element = elements[selector.slice(1)];
            return {
                toggleClass(name, force) { element?.classList.toggle(name, force); return this; },
                removeClass(name) { element?.classList.remove(name); return this; },
                css(property, value) { if (element) element.style[property] = value; return this; },
                text(value) { if (element) element.textContent = value; return this; },
            };
        };
        return { document, $, ...extra };
    }

    test.each(['cover', 'contain', 'stretch', 'center', 'classic'])('background fitting %s preserves unrelated classes', fitting => {
        const background = { classList: classList(['existing', 'cover', 'stretch']) };
        const context = runtime({ bg1: background }, { fitting });
        vm.runInNewContext(`
            const setFittingClass = fitting => {
                const element = document.getElementById('bg1');
                for (const option of ['cover', 'contain', 'stretch', 'center']) element?.classList.toggle(option, option === fitting);
            };
            setFittingClass(fitting);
        `, context);
        expect([...background.classList.values].sort()).toEqual(['existing', ...(['cover', 'contain', 'stretch', 'center'].includes(fitting) ? [fitting] : [])].sort());
    });

    test.each(['confirm', 'cancel'])('dialogue hide %s retains its class and display contract', kind => {
        const source = read('app/lib/chat/dialogue-store.ts');
        const start = source.indexOf('hide: kind => {');
        const end = source.indexOf('schedule: callback =>', start);
        expect(start).toBeGreaterThanOrEqual(0);
        expect(end).toBeGreaterThan(start);
        const shadow = { style: { display: 'block' } };
        const popup = { classList: classList(['existing', 'large_dialogue_popup', 'wide_dialogue_popup', 'wider_dialogue_popup']) };
        const expression = `({${source.slice(start, end)}}).hide(kind)`;
        vm.runInNewContext(expression, runtime({ shadow_popup: shadow, dialogue_popup: popup }, { kind }));
        expect(shadow.style.display).toBe('none');
        expect([...popup.classList.values].sort()).toEqual(['existing', 'wider_dialogue_popup', ...(kind === 'cancel' ? ['wide_dialogue_popup'] : [])].sort());
        expect(() => vm.runInNewContext(expression, runtime({}, { kind }))).not.toThrow();
    });

});


describe('workspace bootstrap contract', () => {
    test('commits React panel props before startup bindings and reveals workspace', () => {
        const entry = read('app/components/workspace/workspace-entry.ts');

        expect(entry).toContain('prepare: () => prepareWorkspaceRuntime({');
        expect(entry).toMatch(/commitPanels: \(\) => \{[\s\S]*?commitPanels\(\{/);
        expect(entry).toContain('dialogue: createWorkspaceDialogueProps()');
        expect(entry).toContain('return initializeWorkspace({');
        expect(entry).toContain('...nativeInitializationTasks, loadCsrfToken');
        const native = read('app/lib/workspace-startup-orchestrator.ts');
        expect(entry).toContain('installAuxiliaryPanels();');
        expect(native).toContain('!getChatMemoryView()');

        expect(native).toContain('import(\'./generation/secrets.ts\')');
        expect(native).toContain('initSecrets, readSecretState, initSystemMessages, initTokenizers, initPresetManager,');
        expect(native).toContain('initChatUtilities(mergeAttachmentFiles)');
        expect(native).toContain('initOpenAI()');
        expect(entry).toContain('lateFeatureInit: deps.initLateNativeFeatures');
        expect(entry).toContain('bindDismissal: bindWorkspaceDismissal');

    });
});
test('React initialization installs native UI contexts through the app startup owner', () => {
    const entry = fs.readFileSync(new URL('../app/components/workspace/workspace-entry.ts', import.meta.url), 'utf8');
    const nativeStartup = fs.readFileSync(new URL('../app/lib/workspace-startup-orchestrator.ts', import.meta.url), 'utf8');
    expect(entry).toContain('loadSettings: () => getInstalledWorkspaceSettingsLifecycle().getSettings()');
    expect(entry).toContain('installContexts: () => deps.installUiContexts(refreshMainChatPresentation)');
    expect(entry).toContain('mountChat: refreshMainChatPresentation');
    expect(entry).toContain('scheduleChatPresentation: scheduleMainChatMessageListPanelRefresh');
    expect(entry).toMatch(/import \{[^}]*scheduleMainChatMessageListPanelRefresh[^}]*\} from '\.\.\/\.\.\/lib\/chat\/main-chat-store';/);
    expect(entry).not.toContain('createWorkspaceInitializationBindings');
    expect(nativeStartup).toContain('saveSettings: (loopCounter?: number, options?: unknown) => getInstalledWorkspaceSettingsLifecycle().saveSettings(loopCounter, options)');
    expect(nativeStartup).toContain('installWorkspaceUiContexts({');
    expect(nativeStartup).toContain('createPromptManagerDomain, createToolBindingsService,');
});
