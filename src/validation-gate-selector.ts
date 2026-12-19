const ADVISORY_NOTE = 'Advisory only: final diff review may add or remove validation based on actual changes.';

type GateSelection = { id: string; command: string; required: boolean; reason: string; sources: string[]; matchedInputs: string[] };
function matchPatterns(patterns: () => RegExp[]) {
    return (input: string) => matchesAny(input, patterns());
}

const RULES: Array<Omit<GateSelection, 'matchedInputs'> & { matches(input: string): boolean }> = [
    {
        id: 'frontend-compatibility',
        required: true,
        command: 'pnpm run test:compat',
        reason: 'Compatibility-critical config, character card, Regex, World Info, message rendering, or composer surface changed.',
        sources: [
            'AGENTS.md',
            '.docs/tech/third-party-extension-compatibility.md',
            '.docs/tech/pnpm-workflow.md',
        ],
        matches: matchPatterns(() => [
                /^app\/lib\/regex\//,
                /^app\/lib\/world-info\//,
                /^app\/lib\/characters\/character-card-/,
                /^app\/lib\/chat\/messages\//,
                /^src\/character-card-parser\.[jt]s$/,
                /^src\/config-(?:init|schema)\.[jt]s$/,
                /^(frontend compatibility|regex|regex extension|protected dom)$/i,
        ]),
    },
    {
        id: 'react-workspace-panels',
        required: true,
        command: 'pnpm --dir tests run test:unit -- react-workspace-panels-helpers.test.js workspace-react-panel-flags.test.js --runInBand',
        reason: 'React workspace panel bridge, host lifecycle, or guarded panel flag surface changed.',
        sources: [
            '.docs/tech/workspace-shell-panel-dock-coordination.md',
            '.docs/tech/pnpm-workflow.md',
            '.docs/tech/third-party-extension-compatibility.md',
        ],
        matches: matchPatterns(() => [
                /^app\/workspace-panels\.tsx$/,
                /^app\/lib\/workspace\/panel-host\.[jt]s$/,
                /^app\/lib\/workspace\/panels-bridge\.[jt]s$/,
                /^app\/lib\/workspace-route-sync\.[jt]s$/,
                /^default\/config\.jsonc$/,
                /^tests\/react-workspace-panels-helpers\.test\.js$/,
                /^tests\/workspace-react-panel-flags\.test\.js$/,
                /^(react workspace panel|react workspace panels|workspace panel host|workspace panel bridge)$/i,
        ]),
    },
    {
        id: 'react-workspace-panel-bundle',
        required: false,
        command: 'pnpm run build:react',
        reason: 'Workspace panel bundle entry or React panel implementation changed.',
        sources: [
            '.docs/tech/pnpm-workflow.md',
            'package.json',
            'tests/playwright.config.js',
        ],
        matches: matchPatterns(() => [
                /^app\/workspace-panels\.tsx$/,
                /^vite\.config\./,
                /^vite-dev-server-config\.mjs$/,
                /^package\.json$/,
                /^tests\/playwright\.config\.js$/,
                /^(workspace-panels bundle|workspace panel bundle|react workspace panel bundle)$/i,
        ]),
    },
    {
        id: 'express-route-order',
        required: true,
        command: 'pnpm --dir tests run test:unit -- express5-route-compatibility.test.js --runInBand',
        reason: 'Express route, middleware order, or route compatibility surface changed.',
        sources: [
            'AGENTS.md',
            '.docs/tech/server-startup-orchestration.md',
        ],
        matches: matchPatterns(() => [
                /^src\/endpoints\//,
                /^src\/middleware\//,
                /^src\/express-route-compat\.[jt]s$/,
                /^src\/server-main(?:-middleware|-pages)?\.[jt]s$/,
                /^(express route|express routes|middleware order|route order)$/i,
        ]),
    },
    {
        id: 'startup-config',
        required: true,
        command: 'pnpm --dir tests run test:unit -- command-line.test.js startup-critical-path.test.js startup-loader.test.js --runInBand',
        reason: 'Startup, config resolution, server boot, or command-line parsing changed.',
        sources: [
            'AGENTS.md',
            '.docs/tech/config-resolution.md',
            '.docs/tech/server-startup-orchestration.md',
        ],
        matches: matchPatterns(() => [
                /^server\.js$/,
                /^src\/command-line\.[jt]s$/,
                /^src\/server-startup\.[jt]s$/,
                /^src\/server-main(?:-middleware|-pages)?\.[jt]s$/,
                /^src\/startup/,
                /^default\/config\.jsonc$/,
                /^(startup|startup\/config|startup config|config resolution|command-line|server boot)$/i,
        ]),
    },
    {
        id: 'user-auth-storage',
        required: true,
        command: 'pnpm --dir tests run test:unit -- user-auth.test.js user-storage.test.js user-directories.test.js user-migrations.test.js --runInBand',
        reason: 'User auth, storage, directory, or migration surface changed.',
        sources: [
            'AGENTS.md',
            '.docs/tech/user-module-split.md',
        ],
        matches: matchPatterns(() => [
                /^src\/user-auth\.ts$/,
                /^src\/user-storage\.[jt]s$/,
                /^src\/user-directories\.[jt]s$/,
                /^src\/user-migrations(?:-user-data)?\.ts$/,
                /^src\/users\.js$/,
                /^src\/user-(?:backup|files|pages|security|session|types)\.ts$/,
                /^(user auth|user storage|user directories|user migrations|auth storage)$/i,
        ]),
    },
    {
        id: 'canonical-storage-rollout',
        required: true,
        command: 'pnpm --dir tests run test:unit -- canonical-storage-slice-registry.test.js canonical-sqlite-cli.test.js canonical-sqlite-operator.test.js canonical-sqlite-rollout-contract.test.js canonical-sqlite-shadow-import.test.js character-read-service.test.js character-write-service.test.js --runInBand',
        reason: 'Canonical SQLite repair tooling, rollout contract, rollback blockers, or DB-first storage authority changed.',
        sources: [
            '.docs/tech/canonical-sqlite-storage-roadmap.md',
        ],
        matches: matchPatterns(() => [
                /^src\/canonical-sqlite(?:-|\.js|\.ts$)/,

                /^src\/canonical-storage-slice-registry\.[jt]s$/,
                /^src\/canonical-sqlite-operator\.[jt]s$/,
                /^src\/storage-feature-flags\.[jt]s$/,
                /^src\/endpoints\/character-read-service\.ts$/,
                /^src\/endpoints\/character-write-service\.ts$/,
                /^src\/endpoints\/character-store\.ts$/,
                /^src\/endpoints\/characters\.[jt]s$/,
                /^scripts\/canonical-sqlite-(?:audit|repair)(?:-[\w-]+)?\.mjs$/,
                /^tests\/canonical-sqlite-(?:cli|operator|rollout-contract|shadow-import|migrations|test)\.test\.js$/,
                /^tests\/canonical-storage-slice-registry\.test\.js$/,
                /^tests\/character-read-service\.test\.js$/,
                /^tests\/character-write-service\.test\.js$/,
                /^\.docs\/tech\/canonical-sqlite-storage-roadmap\.md$/,
                /^(canonical sqlite|canonical storage|repair tooling|repair tool|rollout contract|rollback blocker|projection repair|shadow import|db-first reads|db-first writes)$/i,
        ]),
    },
    {
        id: 'shared-lib',
        required: true,
        command: 'pnpm --dir tests run test:unit -- frontend-shared-library-boundary.test.js --runInBand',
        reason: 'Shared browser library or workspace foundation boundary changed.',
        sources: [
            '.docs/tech/frontend-shared-library-boundary.md',
            '.docs/tech/pnpm-workflow.md',
        ],
        matches: matchPatterns(() => [
                /^app\/lib\/(?:shared-libs|hljs)\.ts$/,
                /^(shared library|shared browser library)$/i,
        ]),
    },
    {
        id: 'semantic-docs',
        required: true,
        command: 'pnpm run docs:check',
        reason: 'Semantic documentation database changed.',
        sources: [
            'AGENTS.md',
            '.docs/db/scripts/doc-compiler.js',
        ],
        matches: matchPatterns(() => [
                /^\.docs\/db\//,
                /^(semantic docs|semantic documentation|docs database)$/i,
        ]),
    },
];

/**
 * @param {string[]} inputs
 */
export function selectValidationGates(inputs: string[]) {
    const normalizedInputs = [...new Set((inputs ?? [])
        .map(input => String(input ?? '').trim())
        .filter(Boolean)
        .map(normalizePathLikeInput))];
    const selected = [];

    for (const rule of RULES) {
        const matchedInputs = normalizedInputs.filter(input => rule.matches(input));
        if (matchedInputs.length === 0) {
            continue;
        }

        selected.push({
            id: rule.id,
            command: rule.command,
            required: rule.required,
            reason: rule.reason,
            sources: rule.sources,
            matchedInputs,
        });
    }

    return {
        advisoryOnly: true,
        inputs: normalizedInputs,
        commands: dedupeCommands(selected),
        notes: [ADVISORY_NOTE],
    };
}

/**
 * @param {ReturnType<typeof selectValidationGates>} selection
 */
export function formatValidationGateSelection(selection: ReturnType<typeof selectValidationGates>) {
    const notes = selection?.notes ?? [ADVISORY_NOTE];
    const lines = [
        'Validation Gate Selector (advisory-only)',
        '',
    ];

    if (!selection?.commands?.length) {
        lines.push('- No focused gates matched. Use final diff review to choose validation.');
    } else {
        for (const command of selection.commands) {
            lines.push([
                `- [${command.required ? 'required' : 'optional'}] ${command.command}`,
                `  reason: ${command.reason}`,
                `  sources: ${command.sources.join(', ')}`,
                `  matched: ${command.matchedInputs.join(', ')}`,
            ].join('\n'));
        }
    }

    lines.push('', ...notes.map(note => `Note: ${note}`));
    return `${lines.join('\n')}\n`;
}

/**
 * @param {string} input
 */
function normalizePathLikeInput(input: string) {
    return input.replaceAll('\\', '/').replace(/^\.\//, '');
}

/**
 * @param {string} input
 * @param {RegExp[]} patterns
 */
function matchesAny(input: string, patterns: RegExp[]) {
    return patterns.some(pattern => pattern.test(input));
}

/**
 * @param {Array<{
 *   id: string,
 *   command: string,
 *   required: boolean,
 *   reason: string,
 *   sources: string[],
 *   matchedInputs: string[],
 * }>} selected
 */
function dedupeCommands(selected: GateSelection[]) {
    const byCommand = new Map<string, GateSelection>();

    for (const command of selected) {
        const existing = byCommand.get(command.command);
        if (!existing) {
            byCommand.set(command.command, {
                ...command,
                sources: [...command.sources],
                matchedInputs: [...command.matchedInputs],
            });
            continue;
        }

        existing.required ||= command.required;
        existing.sources = [...new Set([...existing.sources, ...command.sources])];
        existing.matchedInputs = [...new Set([...existing.matchedInputs, ...command.matchedInputs])];
    }

    return [...byCommand.values()];
}
