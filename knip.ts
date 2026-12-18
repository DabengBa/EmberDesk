import { workspaceEntries } from './vite.config.ts';

// The browser imports these modules by their emitted URLs, not their source paths.
const workspace = Object.entries(workspaceEntries).map(([name, source]) => [
    `/react/login/${name}.js`, [`.${source}`],
]);

const root = {
    entry: [
        'recover.js', 'doctor.config.js', 'src/healthcheck.ts',
        'app/client.tsx', 'app/lib/emberdesk.theme.ts',
        'public/lib/{cropper.min,polyfill}.js',
        'public/scripts/{a11y,browser-fixes,dynamic-styles,frontend-frame-controller,tag-color-picker}.js',
        'public/scripts/{chat-regenerate,setup-shared}.js',

        'scripts/{canonical-chat-node26-benchmark,canonical-sqlite-audit,canonical-sqlite-repair,character-replace-recovery,offline-backup,seed-dev-environment,validation-gate-selector}.mjs',
        'scripts/interaction-performance-runner-{chat,library}.js',
        'scripts/run-test-inventory.mjs',
    ],
    paths: {
        '/scripts/*': ['./public/scripts/*'],
        ...Object.fromEntries(workspace),
    },
};

export default {
    ignoreIssues: {
        // TanStack Router regenerates the route tree and its exported type map.
        'app/routeTree.gen.ts': ['types'],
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
            },
            paths: {
                '@/*': ['../app/*'],
                './scripts/*': ['../public/scripts/*'],
                '/highlight-helper.js': ['../public/scripts/highlight-code-block.js'],
            },
        },
    },
};
