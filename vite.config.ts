import { defineConfig, normalizePath, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { TanStackRouterVite } from '@tanstack/router-vite-plugin';
import stylex from '@stylexjs/unplugin/vite';
import path from 'node:path';
import { getDevServerConfig } from './vite-dev-server-config.mjs';

export const workspaceEntries = {
    'workspace/action-loader': '/app/compat/workspace-action-loader.js',
    'workspace/notifications': '/app/compat/workspace-notifications.js',
    'workspace/macro-autocomplete-styles': '/app/compat/workspace-macro-autocomplete.js',
    'workspace/world-info-presentation': '/app/compat/world-info-native-presentation.ts',
    'workspace/chat-media-presentation': '/app/compat/workspace-chat-media-presentation.ts',
    'workspace/font-icon-picker-presentation': '/app/compat/font-icon-picker-presentation.ts',

    'workspace/drawer-domain': '/app/lib/workspace-drawer-domain.ts',
    'workspace/drawer-state': '/app/lib/workspace-drawer-state.ts',
    'workspace/route-bridge': '/app/lib/workspace-route-bridge.ts',
    'workspace/startup-profile': '/app/lib/workspace-startup-profile.js',
    'workspace/realtime': '/app/lib/workspace-realtime-coordinator.js',
    'workspace/world-info-panel': '/app/compat/world-info-panel-props.ts',
    'workspace/dialogue': '/app/compat/workspace-dialogue.ts',
    'workspace/character-authoring-panel': '/app/compat/character-authoring-panel-props.ts',
    'workspace/character-library-panel': '/app/compat/character-library-panel-props.ts',
    'workspace/main-chat': '/app/compat/workspace-main-chat.ts',
    'workspace/auxiliary-panels': '/app/compat/auxiliary-panels.ts',
    'workspace/startup-native': '/app/compat/workspace-startup-native.ts',
    'workspace/motion': '/app/lib/workspace-motion.ts',
    'workspace/popup-panels': '/app/compat/workspace-popup-panels.ts',
    'workspace/generation-compat': '/app/compat/workspace-generation-compat.js',
    'workspace/settings': '/app/compat/workspace-settings.ts',
    'workspace/characters': '/app/compat/workspace-characters.ts',
    'workspace/character-lifecycle': '/app/lib/characters/character-lifecycle-service.js',
    'workspace/chat': '/app/lib/chat/index.js',
    'workspace/chat-ops': '/app/lib/chat/chat-ops-service.js',
    'workspace/chat-render-model': '/app/lib/chat/chat-render-model.js',
    'workspace/chat-state': '/app/stores/chat-store.ts',
    'workspace/options-menu-state': '/app/components/options-menu/options-menu-state.ts',
    'workspace/main-chat/chat-message-commands': '/app/components/main-chat/chat-message-commands.js',
    'workspace/main-chat/chat-message-reasoning-commands': '/app/components/main-chat/chat-message-reasoning-commands.js',
    'workspace/generation-service': '/app/lib/generation/service.ts',
    'workspace/generation-attempt': '/app/lib/generation/attempt-executor.ts',
    'workspace/prompt-runtime': '/app/compat/workspace-prompt-runtime.ts',
    'workspace/settings-runtime': '/app/lib/settings/runtime.js',
    'workspace/world-info-owner': '/app/lib/characters/world-info-runtime.js',
    'workspace/character-library-runtime': '/app/lib/characters/library-runtime.js',
    'workspace/character-authoring-runtime': '/app/lib/characters/authoring-runtime.js',
    'workspace/character-lifecycle-ports': '/app/lib/characters/lifecycle-ports.js',
    'workspace/chat-session-runtime': '/app/lib/chat/session-runtime.js',
    'workspace/chat-history-runtime': '/app/lib/chat/history-runtime.js',
    'workspace/main-chat-runtime': '/app/components/main-chat/main-chat-runtime.js',
    'workspace/generation-runtime': '/app/lib/generation/runtime.js',
    'workspace/connectivity-runtime': '/app/lib/workspace-connectivity-runtime.js',
    'workspace/perf-hooks': '/app/lib/workspace-perf-hooks.js',
    'workspace/route-owners': '/app/lib/workspace-route-owners.js',
    'workspace/toast-lifecycle': '/app/lib/workspace-toast-lifecycle.js',
};

function resolveNativeServicePaths() {
    return new Set([
        'app/compat/workspace-startup-native.ts',
        'app/compat/workspace-prompt-runtime.ts',
        'app/compat/workspace-action-loader.js',
        'app/compat/workspace-notifications.js',
        'app/compat/workspace-macro-autocomplete.js',

        'app/lib/chat/chat-render-model.js',
        'app/components/main-chat/main-chat-runtime-message-commands.js',
        'app/components/main-chat/main-chat-runtime-message-shell-context.js',
        'app/components/main-chat/main-chat-runtime-message-ui.js',
        'app/components/main-chat/main-chat-runtime-projection.js',
        'app/components/main-chat/main-chat-runtime-view-commands.js',
        'app/lib/characters/authoring-bridge.js',
        'app/lib/characters/authoring-react-commands.js',
        'app/lib/characters/authoring-selection.js',
        'app/lib/characters/character-lifecycle-authoring.js',
        'app/lib/characters/character-lifecycle-commands.js',
        'app/lib/characters/character-lifecycle-context.js',
        'app/lib/characters/character-lifecycle-deletion.js',
        'app/lib/characters/character-lifecycle-files.js',
        'app/lib/characters/character-lifecycle-legacy-write.js',
        'app/lib/characters/character-lifecycle-navigation.js',
        'app/lib/characters/character-lifecycle-rename.js',
        'app/lib/characters/character-lifecycle-world-popup.js',
        'app/lib/generation/runtime-shell-ports.js',
        'app/lib/generation/runtime-workspace-bridge.js',
        'app/lib/generation/runtime-workspace-events.js',
        'app/lib/generation/runtime-workspace-preparation-bridge.js',
        'app/lib/chat/chat-ops-greeting.js',
        'app/lib/chat/chat-ops-history.js',
        'app/lib/chat/chat-ops-lifecycle.js',
        'app/lib/chat/chat-ops-rename.js',
        'app/lib/chat/chat-ops-service.js',
        'app/lib/chat/chat-ops-session.js',
        'app/lib/chat/chat-ops-shell.js',
        'app/lib/chat/chat-ops-writes.js',
        'app/lib/chat/chat-reloaded-messages.js',
        'app/lib/chat/history-ops.js',

        'app/lib/chat/session-runtime-shell-state.js',
        'app/lib/generation/service.ts',
        'app/lib/generation/service-shell.ts',
        'app/lib/generation/service-prepare.ts',
        'app/lib/generation/service-assemble.ts',
        'app/lib/generation/service-dispatch.ts',
        'app/lib/generation/markdown.js',
        'app/lib/generation/prompt-injections.js',
        'app/lib/generation/response-data.js',
        'app/lib/macros/substitute.js',
        'app/lib/characters/character-lifecycle-service.js',
        'app/lib/settings/runtime.js',
        'app/lib/characters/world-info-runtime.js',
        'app/lib/characters/library-runtime.js',
        'app/lib/characters/authoring-runtime.js',
        'app/lib/characters/lifecycle-ports.js',
        'app/lib/chat/session-runtime.js',
        'app/lib/chat/history-runtime.js',
        'app/components/main-chat/main-chat-runtime.js',
        'app/components/main-chat/main-chat-runtime-bridge-state.js',
        'app/components/main-chat/main-chat-runtime-bridge-commands.js',
        'app/lib/generation/runtime.js',
        'app/lib/generation/runtime-preparation.js',
        'app/lib/generation/runtime-shell-context.js',
        'app/lib/workspace-connectivity-runtime.js',
        'app/lib/workspace-perf-hooks.js',
        'app/lib/workspace-route-owners.js',
        'app/lib/workspace-toast-lifecycle.js',
    ].map(file => normalizePath(path.resolve(process.cwd(), file))));
}

function nativeWorkspaceEntries(): Plugin {
    const nativeServicePaths = resolveNativeServicePaths();
    const devEntries = new Map(Object.entries(workspaceEntries).map(([name, source]) => [`/react/login/${name}.js`, source]));
    return {
        name: 'native-workspace-entries',
        enforce: 'pre',
        configureServer(server) {
            // Re-export the canonical module so relative imports and browser entry URLs share state.
            server.middlewares.use(async (req, res, next) => {
                const pathname = (req.url ?? '').split('?')[0];
                const source = devEntries.get(pathname);
                if (!source) return next();
                try {
                    // Match Vite's versioned static imports after HMR as well as on a cold start.
                    const module = await server.environments.client.moduleGraph.getModuleByUrl(source);
                    const timestamp = module?.lastHMRTimestamp;
                    const target = JSON.stringify(timestamp ? `${source}?t=${timestamp}` : source);
                    res.setHeader('Content-Type', 'text/javascript');
                    res.setHeader('Cache-Control', 'no-cache');
                    const defaultExport = pathname === '/react/login/workspace/notifications.js' ? `export { default } from ${target};\n` : '';
                    res.end(`export * from ${target};\n${defaultExport}`);
                } catch (error) {
                    next(error);
                }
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
                    // Showdown only needs this Node fallback when no browser DOM exists.
                    external: ['happy-dom'],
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
