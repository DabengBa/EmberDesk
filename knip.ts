const root = {
    entry: [
        'recover.js', 'doctor.config.js', 'src/healthcheck.ts',
        'app/client.tsx', 'app/lib/emberdesk.theme.ts',
        'public/lib/{cropper.min,polyfill}.js',

        'scripts/{canonical-chat-node26-benchmark,canonical-sqlite-audit,canonical-sqlite-repair,character-replace-recovery,offline-backup,seed-dev-environment,validation-gate-selector}.mjs',
        'scripts/interaction-performance-runner-{chat,library}.js',
        'scripts/run-test-inventory.mjs',
    ],
};

export default {
    ignoreIssues: {
        // TanStack Router regenerates the route tree and its exported type map.
        'app/routeTree.gen.ts': ['types'],
        // `animation_duration` is a mutable runtime value initialized from `ANIMATION_DURATION_DEFAULT`.
        'app/lib/workspace-motion.ts': ['duplicates'],
    },
    workspaces: {
        '.': root,
        tests: {
            entry: [
                '**/*.{test,e2e,config,probe,runner,case}.{js,cjs,mjs,ts}', 'run-*.mjs',
        '**/*.component.test.{js,jsx,ts,tsx}',
                '*-fixture.jsx', 'helpers/chat-memory-panel-fixture.tsx',
                'helpers/jest-*.cjs', 'helpers/compiled-chat-media-presentation.mjs',
                'fixtures/server-typescript/*.ts',
            ],
            ignoreIssues: {
                // Node and Jest must reject the deliberately invalid extension.
                'fixtures/server-typescript/invalid-extension.ts': ['unresolved'],
                // Browser-served Express fixture route inside the integration runner.
                'highlight-built.integration.runner.mjs': ['unresolved'],
            },
            paths: {
                '@/*': ['../app/*'],
            },
        },
    },
};
