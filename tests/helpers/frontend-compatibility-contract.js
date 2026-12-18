/**
 * Provider-neutral frontend compatibility contract manifest.
 * Test-only structured data used by `pnpm run test:compat` and retirement gates.
 * Behavior is the contract; legacy file paths are current providers, not permanent APIs.
 *
 * Third-party extension support has been retired: this manifest now pins only
 * surfaces our own shell and test infrastructure still depend on internally.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '../..');
const publicRoot = path.join(repoRoot, 'public');

/** Contract families used for failure localization. */
const COMPAT_CONTRACT_FAMILIES = Object.freeze([
    'events',
    'aliases',

    'regex',
    'selectors',
    'internal-bridge',
]);

const requiredScriptExports = Object.freeze([
    'characters',
    'chat',
    'eventSource',
    'event_types',
    'getCurrentChatId',
    'getRequestHeaders',
    'printMessages',
    'reloadMarkdownProcessor',
    'saveChatConditional',
    'saveSettingsDebounced',
    'substituteParams',
    'substituteParamsExtended',
    'this_chid',
]);

const requiredRegexExports = Object.freeze([
    'getRegexedString',
    'regex_placement',
]);


const requiredRegexPlacements = Object.freeze({
    USER_INPUT: 1,
    AI_OUTPUT: 2,
    SLASH_COMMAND: 3,
    WORLD_INFO: 5,
    REASONING: 6,
});

const characterRowSelectors = Object.freeze([
    '.character_select',
    '.bogus_folder_select',
    '[data-chid]',
    '[chid]',
    '#CharID${id}',
    '.character_selected',
    '.bulk_select_checkbox',
    '.tags_inline',
    '.ch_fav',
]);

const messageRowMarkers = Object.freeze([
    '.mes',
    '.mes_text',
    '.mes_block',
    'data-mesid',
    'is_user',
    'is_system',
]);

/** Names that must never appear as public third-party contract entries. */
const internalOnlyNames = Object.freeze([
    '__emberDeskReactCompatibilityBridge',
    'getGlobalCompatibilityBridgeSnapshot',
    'attachGlobalCompatibilityBridge',
    'detachGlobalCompatibilityBridge',
]);

/**
 * Provider-neutral contract entries used by retirement readiness gates.
 * `currentProvider` is descriptive metadata, not a frozen path contract.
 * @type {ReadonlyArray<Readonly<{
 *   id: string,
 *   family: string,
 *   behavior: string,
 *   currentProvider: string,
 *   replacementProvider: string,
 *   proofCommand: string,
 *   deletionReadiness: 'not-ready' | 'proof-pending' | 'ready-when-replacement-proven',
 * }>>}
 */
const compatibilityContractEntries = Object.freeze([
    {
        id: 'event-source-and-types',
        family: 'events',
        behavior: 'eventSource emitter methods and event_types values remain stable for internal event consumers',
        currentProvider: 'app/lib/events.ts',
        replacementProvider: 'compatible emitter and event-name table owned by the React-era workspace shell',
        proofCommand: 'pnpm run test:compat',
        deletionReadiness: 'not-ready',
    },
    {
        id: 'shared-browser-library',
        family: 'aliases',
        behavior: 'shared third-party browser libraries are bundled by the main SPA via app/lib/shared-libs.ts and /react/login/workspace/foundation.js',
        currentProvider: 'app/lib/shared-libs.ts',
        replacementProvider: 'direct npm imports in app/ modules',
        proofCommand: 'pnpm run test:compat',
        deletionReadiness: 'ready-when-replacement-proven',
    },

    {
        id: 'regex-exports-and-placements',
        family: 'regex',
        behavior: 'regex exports and regex_placement numeric values remain stable',
        currentProvider: 'public/scripts/extensions/regex/engine.js',
        replacementProvider: 'compatible regex provider with identical placement values',
        proofCommand: 'pnpm run test:compat',
        deletionReadiness: 'not-ready',
    },
    {
        id: 'character-list-row-identity',
        family: 'selectors',
        behavior: 'character/folder rows preserve the selectors and identity attributes internal consumers rely on',
        currentProvider: 'character list renderer (legacy or React-owned compatible rows)',
        replacementProvider: 'React Character Library as sole row producer with the same selectors',
        proofCommand: 'pnpm run test:compat; pnpm --dir tests run test:unit -- character-list-structure.test.js --runInBand',
        deletionReadiness: 'proof-pending',
    },
    {
        id: 'internal-react-compatibility-bridge',
        family: 'internal-bridge',
        behavior: 'internal React compatibility bridge must not become a public third-party API',
        currentProvider: 'app/compat/global-compatibility-bridge.js (first-party only)',
        replacementProvider: 'no public replacement; bridge remains internal-only',
        proofCommand: 'pnpm --dir tests run test:unit -- global-compatibility-bridge.test.js --runInBand',
        deletionReadiness: 'ready-when-replacement-proven',
    },
]);

/**
 * Full manifest object consumed by compat tests.
 */
export const frontendCompatibilityContract = Object.freeze({
    version: 1,
    families: COMPAT_CONTRACT_FAMILIES,
    entries: compatibilityContractEntries,
    publicShape: Object.freeze({
        scriptExports: requiredScriptExports,
        regexExports: requiredRegexExports,

        regexPlacements: requiredRegexPlacements,
        characterRowSelectors,
        messageRowMarkers,
    }),
    exclusions: Object.freeze({
        publicNames: internalOnlyNames,
        reason: 'Internal React migration diagnostics and Zustand snapshots are not public APIs.',
    }),
    paths: Object.freeze({
        repoRoot,
        publicRoot,
        indexHtmlPath: path.join(publicRoot, 'index.html'),

        eventsPath: path.join(repoRoot, 'app', 'lib', 'events.ts'),
        extensionsPath: path.join(publicRoot, 'scripts', 'feature-settings.js'),

        regexEnginePath: path.join(publicRoot, 'scripts', 'extensions', 'regex', 'engine.js'),
        libJsPath: path.join(repoRoot, 'app', 'lib', 'shared-libs.ts'),
        bridgePath: path.join(repoRoot, 'app', 'compat', 'global-compatibility-bridge.js'),
    }),
});

function getContractEntry(id) {
    return compatibilityContractEntries.find(entry => entry.id === id) ?? null;
}

function formatContractFailure(family, message) {
    return `[compat:${family}] ${message}`;
}

function assertContract(family, condition, message) {
    if (!condition) {
        throw new Error(formatContractFailure(family, message));
    }
}

export function readRepoFile(...segments) {
    return fs.readFileSync(path.join(repoRoot, ...segments), 'utf8');
}

export function assertInternalNamesExcludedFromPublicManifest() {
    for (const name of internalOnlyNames) {
        const publicHits = compatibilityContractEntries.filter(entry => (
            entry.family !== 'internal-bridge'
            && (
                entry.id === name
                || entry.behavior.includes(name)
                || entry.currentProvider.includes(name)
                || entry.replacementProvider.includes(name)
            )
        ));
        assertContract(
            'internal-bridge',
            publicHits.length === 0,
            `internal name "${name}" must not appear in public contract entries`,
        );
    }

    const bridgeEntry = getContractEntry('internal-react-compatibility-bridge');
    assertContract(
        'internal-bridge',
        bridgeEntry?.family === 'internal-bridge',
        'bridge entry must remain family=internal-bridge',
    );
}
