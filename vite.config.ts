import { defineConfig, normalizePath, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { TanStackRouterVite } from '@tanstack/router-vite-plugin';
import stylex from '@stylexjs/unplugin/vite';
import path from 'node:path';
import { getDevServerConfig } from './vite-dev-server-config.mjs';

export const workspaceEntries = {
    'workspace/foundation': '/app/compat/workspace-foundation.ts',
};

function nativeWorkspaceEntries(): Plugin {
    const devEntries = new Map(Object.entries(workspaceEntries).map(([name, source]) => [`/react/login/${name}.js`, source]));
    const devEntryFiles = new Set(
        Object.values(workspaceEntries).map(source => normalizePath(path.resolve(process.cwd(), `.${source}`))),
    );
    return {
        name: 'native-workspace-entries',
        enforce: 'pre',
        handleHotUpdate({ file, server }) {
            if (devEntryFiles.has(normalizePath(file))) {
                server.ws.send({ type: 'full-reload' });
                return [];
            }
        },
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
                    res.end(`export * from ${target};\n`);
                } catch (error) {
                    next(error);
                }
            });
        },
        resolveId(source) {
            const entry = devEntries.get(source);
            if (entry) return path.resolve(process.cwd(), `.${entry}`);
        },
    };
}

export default defineConfig(({ mode, command }) => {
    let devServer: import('vite').ViteDevServer | undefined;
    const isLoginBuild = mode === 'login';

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
            },
        },

        optimizeDeps: {
            // Showdown only needs this Node fallback when no browser DOM exists.
            exclude: ['happy-dom'],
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
                // Showdown only needs this Node fallback when no browser DOM exists.
                external: ['happy-dom'],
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
