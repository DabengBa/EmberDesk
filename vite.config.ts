import { defineConfig, normalizePath, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { TanStackRouterVite } from '@tanstack/router-vite-plugin';
import stylex from '@stylexjs/unplugin/vite';
import path from 'node:path';
import { getDevServerConfig } from './vite-dev-server-config.mjs';

const workspaceEntries = {
    'workspace/action-loader': '/app/compat/workspace-action-loader.js',
    'workspace/notifications': '/app/compat/workspace-notifications.js',
    'workspace/macro-autocomplete-styles': '/app/compat/workspace-macro-autocomplete.js',
    'workspace/world-info-presentation': '/app/compat/world-info-native-presentation.ts',
    'workspace/chat-media-presentation': '/app/compat/workspace-chat-media-presentation.ts',
    'workspace/font-icon-picker-presentation': '/app/compat/font-icon-picker-presentation.ts',

    'workspace/runtime': '/app/compat/workspace-runtime.ts',
    'workspace/generation-compat': '/app/compat/workspace-generation-compat.js',
    'workspace/settings': '/app/compat/workspace-settings.ts',
    'workspace/characters': '/app/compat/workspace-characters.ts',
    'workspace/character-lifecycle': '/app/lib/characters/character-lifecycle-service.js',
    'workspace/chat': '/app/lib/chat/index.js',
    'workspace/chat-ops': '/app/lib/chat/chat-ops-service.js',
    'workspace/chat-render-model': '/app/lib/chat/chat-render-model.js',
    'workspace/chat-state': '/app/stores/chat-store.ts',
    'workspace/main-chat/chat-message-commands': '/app/components/main-chat/chat-message-commands.js',
    'workspace/main-chat/chat-message-reasoning-commands': '/app/components/main-chat/chat-message-reasoning-commands.js',
    'workspace/generation-service': '/app/lib/generation/service.ts',
    'workspace/generation-attempt': '/app/lib/generation/attempt-executor.ts',
    'workspace/prompt-runtime': '/app/compat/workspace-prompt-runtime.ts',
};

function nativeWorkspaceEntries(): Plugin {
    const nativeServicePaths = new Set([
        'app/compat/workspace-action-loader.js',
        'app/compat/workspace-notifications.js',
        'app/compat/workspace-macro-autocomplete.js',

        'app/lib/chat/chat-render-model.js',
        'app/lib/chat/chat-ops-service.js',
        'app/lib/generation/service.ts',
        'app/lib/generation/markdown.js',
        'app/lib/generation/prompt-injections.js',
        'app/lib/generation/response-data.js',
        'app/lib/macros/substitute.js',
        'app/lib/characters/character-lifecycle-service.js',
    ].map(file => normalizePath(path.resolve(process.cwd(), file))));
    const devEntries = new Map(Object.entries(workspaceEntries).map(([name, source]) => [`/react/login/${name}.js`, source]));
    return {
        name: 'native-workspace-entries',
        enforce: 'pre',
        configureServer(server) {
            // Resolve these entries locally before the existing backend asset proxy.
            server.middlewares.use((req, _res, next) => {
                const url = req.url ?? '';
                const pathname = url.split('?')[0];
                const source = devEntries.get(pathname);
                if (source) req.url = source + url.slice(pathname.length);
                next();
            });
        },
        resolveId(source, importer) {
            const entry = devEntries.get(source);
            if (entry) return path.resolve(process.cwd(), `.${entry}`);
            if (source === '/lib.js') return { id: source, external: 'absolute' };
            const prefix = '../../../public/scripts/';
            // The service must use the original browser modules, not bundled copies of their state.
            if (importer && nativeServicePaths.has(normalizePath(importer))) {
                if (source.startsWith('/scripts/')) return { id: source, external: 'absolute' };
                if (source.startsWith(prefix)) return { id: `/scripts/${source.slice(prefix.length)}`, external: 'absolute' };
            }
        },
    };
}

export default defineConfig(({ mode, command }) => {
    let devServer: import('vite').ViteDevServer | undefined;
    const isLibBuild = mode === 'lib';
    const isLoginBuild = mode === 'login';


    if (isLibBuild) {
        // Library mode for /lib.js
        return {
            build: {
                lib: {
                    entry: path.resolve(process.cwd(), 'public/lib.js'),
                    formats: ['es'] as const,
                    fileName: () => 'lib.js',
                },
                outDir: 'dist/lib',
                emptyOutDir: true,
                rollupOptions: {
                    external: [],
                    output: { chunkFileNames: 'highlight-chunks/[name]-[hash].js' },
                },
            },
            resolve: {
                alias: {
                    '@sillytavern': path.resolve(process.cwd(), 'public/scripts'),
                },
            },
        };
    }


    // React application mode
    return {
        base: isLoginBuild && command !== 'serve' ? '/react/login/' : '/',
        publicDir: false,
        appType: 'mpa',

        plugins: [
            nativeWorkspaceEntries(),
            { name: 'dev-page-proxy', configResolved(config) {
                if (config.command !== 'serve') return;
                const host = config.server.host;
                if (host !== undefined && host !== false && !['localhost', '127.0.0.1', '::1'].includes(String(host))) {
                    throw new Error('The Vite development proxy must listen on a loopback address.');
                }
            }, configureServer(server) {
                devServer = server;

            } },
            TanStackRouterVite({
                routesDirectory: path.resolve(process.cwd(), 'app/routes'),
                generatedRouteTree: path.resolve(process.cwd(), 'app/routeTree.gen.ts'),
                autoCodeSplitting: true,
            }),
            react(),
            stylex(),
        ],

        resolve: {
            alias: {
                '@': path.resolve(process.cwd(), 'app'),
                '@sillytavern': path.resolve(process.cwd(), 'public/scripts'),
            },
        },

        server: {
            // Native service imports are fetched through the backend proxy, not transformed by Vite.
            preTransformRequests: false,
            ...getDevServerConfig(process.env, () => devServer),
        },

        build: {
            outDir: 'app/dist',
            emptyOutDir: true,
            rolldownOptions: command === 'build' ? {
                input: {
                    index: path.resolve(process.cwd(), 'index.html'),
                    ...Object.fromEntries(Object.entries(workspaceEntries).map(([name, source]) => [name, path.resolve(process.cwd(), `.${source}`)])),
                },
                preserveEntrySignatures: 'strict',
                output: {
                    entryFileNames: chunk => Object.hasOwn(workspaceEntries, chunk.name)
                        ? '[name].js' : 'assets/[name]-[hash].js',
                },
            } : undefined,
        },
    };
});
