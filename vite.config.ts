import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { TanStackRouterVite } from '@tanstack/router-vite-plugin';
import stylex from '@stylexjs/unplugin/vite';
import path from 'node:path';
import { getDevServerConfig } from './vite-dev-server-config.mjs';

export default defineConfig(({ mode, command }) => {
    let devServer: import('vite').ViteDevServer | undefined;
    const isLoginBuild = mode === 'login';

    // React application mode
    return {
        base: isLoginBuild && command !== 'serve' ? '/react/login/' : '/',
        publicDir: false,
        appType: 'mpa',

        plugins: [
            { name: 'dev-page-proxy', configResolved(config) {
                if (config.command !== 'serve') return;
                const host = config.server.host;
                const normalizedHost = String(host).replace(/^\[|\]$/g, '');
                if (host !== undefined && host !== false && !['localhost', '127.0.0.1', '::1'].includes(normalizedHost)) {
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
            ...getDevServerConfig(process.env, () => devServer),
        },

        build: {
            outDir: 'app/dist',
            emptyOutDir: true,
            rolldownOptions: command === 'build' ? {
                // Showdown only needs this Node fallback when no browser DOM exists.
                external: ['happy-dom'],
                input: path.resolve(process.cwd(), 'index.html'),
            } : undefined,
        },
    };
});
