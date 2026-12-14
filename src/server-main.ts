// native node modules
import { notice } from './runtime-log.ts';
import path from 'node:path';
import util from 'node:util';
import dns from 'node:dns';
import process from 'node:process';
import http from 'node:http';
import https from 'node:https';
import { characterLibraryChangeObserver } from './character-library-change-observer.ts';

import express from 'express';

// local library imports
import './fetch-patch.ts';
import { serverDirectory } from './server-directory.ts';

import { serverEvents, EVENT_NAMES } from './server-events.ts';
import { loadPlugins } from './plugin-loader.ts';
import { initUserStorage } from './user-storage.ts';
import { ensurePublicDirectoriesExist, getUserDirectoriesList, cleanUploads } from './user-directories.ts';
import { migrateUserData, migratePublicOverrides } from './user-migrations.ts';
import { verifySecuritySettings } from './user-security.ts';

import { getAccessLogPath, migrateAccessLog } from './middleware/accessLogWriter.ts';
import initRequestProxy from './request-proxy.ts';
import initPrivateRequestFilter from './private-request-filter.ts';
import errorHandlerMiddleware from './middleware/errorHandler.ts';
import {
    getVersion,
    color,
    removeColorFormatting,
    getSeparator,
    safeReadFileSync,
    setupLogLevel,
    setWindowTitle,
    getConfigValue,
} from './util.ts';

import { registerBaseMiddleware } from './server-main-middleware.ts';
import { startHeartbeat } from './server-main-heartbeat.ts';
import { registerAuthenticatedMiddleware, registerPageMiddleware } from './server-main-pages.ts';

import { checkForNewContent } from './endpoints/content-manager.ts';
import { ServerStartup, setupPrivateEndpoints } from './server-startup.ts';
import type { ServerStartupResult } from './server-startup.ts';
import type { CommandLineArguments } from './command-line.ts';
import type { Express } from 'express';
import { diskCache } from './endpoints/characters.ts';
import { migrateFlatSecrets } from './endpoints/secrets.ts';
import { createServerStartupProfiler } from './server-startup-profiler.ts';

// Unrestrict console logs display limit
util.inspect.defaultOptions.maxArrayLength = null;
util.inspect.defaultOptions.maxStringLength = null;
util.inspect.defaultOptions.depth = 4;

const cliArgs: CommandLineArguments = globalThis.COMMAND_LINE_ARGS;

if (!cliArgs.enableIPv6 && !cliArgs.enableIPv4) {
    console.error('error: You can\'t disable all internet protocols: at least IPv6 or IPv4 must be enabled.');
    process.exit(1);
}

// Set keep-alive preference for all HTTP/HTTPS requests.
http.globalAgent = new http.Agent({ keepAlive: cliArgs.enableKeepAlive });
https.globalAgent = new https.Agent({ keepAlive: cliArgs.enableKeepAlive });

const app = express();
// The JavaScript profiler documents its return value as `object`, although it
// always returns these methods. Keep its generic measure result at this boundary.
const startupProfiler = createServerStartupProfiler(process.env.EMBERDESK_STARTUP_PROFILE) as {
    mark: (name: string, details?: object) => void;
    measure: <T>(name: string, fn: () => T | PromiseLike<T>) => Promise<Awaited<T>>;
    flush: (extra?: object) => void;
};
/**
 * Phase 2: Register Express middleware and static file routes.
 * @param {import('express').Express} app The Express app
 * @param {import('./command-line.ts').CommandLineArguments} cli The CLI arguments
 */
async function registerMiddleware(app: Express, cli: CommandLineArguments): Promise<void> {
    const publicRoot = path.join(serverDirectory, 'public');
    await registerBaseMiddleware(app, cli);
    registerPageMiddleware(app, cli, publicRoot);
    registerAuthenticatedMiddleware(app, cli);
}

/**
 * Phase 4a: Run migrations, content checks, and plugin loading.
 * Returns cleanup resources as soon as they are available.
 * @returns {Promise<{cleanupPlugins: Function|null, diskCache: object, consoleTitle: string}>}
 */
async function collectCleanupResources() {
    startupProfiler.mark('preSetupTasks:start');
    const version = await getVersion();

    // Print formatted header
    const banner = [`EmberDesk ${version.pkgVersion}`];
    if (version.gitBranch && version.commitDate) {
        const date = new Date(version.commitDate);
        const localDate = date.toLocaleString('en-US', { timeZoneName: 'short' });
        banner.push(`Running '${version.gitBranch}' (${version.gitRevision}) - ${localDate}`);
        if (!version.isLatest && ['staging', 'release'].includes(version.gitBranch)) {
            banner.push('INFO: Currently not on the latest commit.');
            banner.push('      Run \'git pull\' to update. If you have any merge conflicts, run \'git reset --hard\' and \'git pull\' to reset your branch.');
        }
    }
    notice(...banner);

    const directories = await startupProfiler.measure('getUserDirectoriesList', () => getUserDirectoriesList());
    await startupProfiler.measure('checkForNewContent', () => checkForNewContent(directories));
    await startupProfiler.measure('diskCache.verify', () => diskCache.verify(directories));
    await startupProfiler.measure('migrateFlatSecrets', () => Promise.resolve(migrateFlatSecrets(directories)));
    await startupProfiler.measure('cleanUploads', () => Promise.resolve(cleanUploads(directories)));
    await startupProfiler.measure('migrateAccessLog', () => Promise.resolve(migrateAccessLog()));

    const pluginsDirectory = path.join(serverDirectory, 'plugins');
    const cleanupPlugins = await startupProfiler.measure('loadPlugins', () => loadPlugins(app, pluginsDirectory));
    const consoleTitle = process.title;

    return { cleanupPlugins, diskCache, consoleTitle };
}

/**
 * Phase 4b: Initialize request filter and request proxy.
 * Runs after cleanup resources and signal handlers are in place.
 * @returns {Promise<void>}
 */
async function initRemainingServices() {
    const requestFilterOptions = {
        listen: cliArgs.listen,
        enabled: !!getConfigValue('privateAddressWhitelist.enabled', false, 'boolean'),
        privateAddressWhitelist: getConfigValue('privateAddressWhitelist.allowedRanges', ['127.0.0.0/8', '::1/128']),
        logBlocked: !!getConfigValue('privateAddressWhitelist.log.blockedRequests', true, 'boolean'),
        logAllowed: !!getConfigValue('privateAddressWhitelist.log.allowedRequests', false, 'boolean'),
        allowUnresolvedHosts: !!getConfigValue('privateAddressWhitelist.allowUnresolvedHosts', false, 'boolean'),
        enableKeepAlive: cliArgs.enableKeepAlive,
    };
    await startupProfiler.measure('initPrivateRequestFilter', () => Promise.resolve(initPrivateRequestFilter(requestFilterOptions)));

    await startupProfiler.measure('initRequestProxy', () => Promise.resolve(initRequestProxy({ enabled: cliArgs.requestProxyEnabled, url: cliArgs.requestProxyUrl, bypass: cliArgs.requestProxyBypass, enableKeepAlive: cliArgs.enableKeepAlive, privateRequestFilterEnabled: requestFilterOptions.enabled })));

    startupProfiler.mark('preSetupTasks:end');
}

/**
 * Tasks that need to be run after the server starts listening.
 * @param {import('./server-startup.ts').ServerStartupResult} result The result of the server startup
 * @returns {Promise<void>}
 */
async function postSetupTasks(result: ServerStartupResult): Promise<void> {
    const browserLaunchHostname = await cliArgs.getBrowserLaunchHostname(result);
    const browserLaunchUrl = cliArgs.getBrowserLaunchUrl(browserLaunchHostname);
    const browserLaunchApp = String(getConfigValue('browserLaunch.browser', 'default') ?? '');

    if (cliArgs.browserLaunchEnabled) {
        try {
            // Keep this lazy so startup can continue even when browser launching is not available.
            const openModule = await import('open');
            const { default: open, apps } = openModule;

            function getBrowsers() {
                const isAndroid = process.platform === 'android';
                if (isAndroid) {
                    return {};
                }
                return {
                    'firefox': apps.firefox,
                    'chrome': apps.chrome,
                    'edge': apps.edge,
                    'brave': apps.brave,
                };
            }

            const validBrowsers: Record<string, string | readonly string[] | undefined> = getBrowsers();
            const appName = validBrowsers[browserLaunchApp.trim().toLowerCase()];
            const openOptions = appName ? { app: { name: appName } } : {};

            notice(`Launching in a browser: ${browserLaunchApp}...`);
            await open(browserLaunchUrl.toString(), openOptions);
        } catch (error) {
            console.error('Failed to launch the browser. Open the URL manually.', error);
        }
    }

    startHeartbeat(cliArgs, globalThis.DATA_ROOT);

    setWindowTitle('EmberDesk WebServer');

    let logListen = 'EmberDesk is listening on';

    if (result.useIPv6 && !result.v6Failed) {
        logListen += color.green(
            ' IPv6: ' + cliArgs.getIPv6ListenUrl().host,
        );
    }

    if (result.useIPv4 && !result.v4Failed) {
        logListen += color.green(
            ' IPv4: ' + cliArgs.getIPv4ListenUrl().host,
        );
    }

    const goToLog = `Go to: ${color.blue(browserLaunchUrl)} to open EmberDesk`;
    const plainGoToLog = removeColorFormatting(goToLog);

    const lines = [logListen];
    if (cliArgs.listen) {
        lines.push('To limit connections to internal localhost only ([::1] or 127.0.0.1), change the setting in config.jsonc to "listen: false".');
        lines.push(`Check the "access.log" file in the data directory to inspect incoming connections: ${color.green(getAccessLogPath())}`);
    }
    const separator = getSeparator(plainGoToLog.length);
    notice(...lines, separator, goToLog, separator);

    setupLogLevel();
    serverEvents.emit(EVENT_NAMES.SERVER_STARTED, { url: browserLaunchUrl });
    startupProfiler.mark('server:listening', {
        url: browserLaunchUrl.toString(),
    });
    startupProfiler.flush({
        browserLaunchUrl: browserLaunchUrl.toString(),
    });
}

/**
 * Registers a not-found error response if a not-found error page exists. Should only be called after all other middlewares have been registered.
 */
function apply404Middleware() {
    const notFoundWebpage = safeReadFileSync(path.join(globalThis.DATA_ROOT, '_errors', 'url-not-found.html')) ?? '';
    app.use((req, res) => {
        res.status(404).send(notFoundWebpage);
    });
}

/**
 * Sets the DNS resolution order based on the command line arguments.
 */
function setDnsResolutionOrder() {
    try {
        if (cliArgs.dnsPreferIPv6) {
            dns.setDefaultResultOrder('ipv6first');
            notice('Preferring IPv6 for DNS resolution');
        } else {
            dns.setDefaultResultOrder('ipv4first');
            notice('Preferring IPv4 for DNS resolution');
        }
    } catch (error) {
        console.warn('Failed to set DNS resolution order.', error);
    }
}

/**
 * Phase 1: Data-layer initialization. No Express dependency.
 * @returns {Promise<void>}
 */
async function initDataPhase() {
    await startupProfiler.measure('initUserStorage', () => initUserStorage(globalThis.DATA_ROOT));
    await startupProfiler.measure('setDnsResolutionOrder', () => Promise.resolve(setDnsResolutionOrder()));
    await startupProfiler.measure('ensurePublicDirectoriesExist', () => ensurePublicDirectoriesExist());
    await startupProfiler.measure('migrateUserData', () => migrateUserData());
    await startupProfiler.measure('migratePublicOverrides', () => migratePublicOverrides());
    await startupProfiler.measure('verifySecuritySettings', () => verifySecuritySettings());
}

/**
 * Creates a one-shot cleanup handler for graceful shutdown.
 * @param {{cleanupPlugins: Function|null, diskCache: object, consoleTitle: string}} resources
 * @returns {() => Promise<void>}
 */
function createCleanupHandler(resources: Awaited<ReturnType<typeof collectCleanupResources>>): () => Promise<void> {
    let isExiting = false;
    return async function exitProcess() {
        if (isExiting) return;
        isExiting = true;
        characterLibraryChangeObserver.dispose();
        if (typeof resources.cleanupPlugins === 'function') {
            await resources.cleanupPlugins();
        }
        resources.diskCache.dispose();
        setWindowTitle(resources.consoleTitle);
        process.exit();
    };
}

async function main() {
    startupProfiler.mark('bootstrap:start');
    await initDataPhase();
    await registerMiddleware(app, cliArgs);
    setupPrivateEndpoints(app);
    const resources = await collectCleanupResources();
    const exitProcess = createCleanupHandler(resources);
    process.on('SIGINT', exitProcess);
    process.on('SIGTERM', exitProcess);
    process.on('uncaughtException', (err) => {
        console.error('Uncaught exception:', err);
        exitProcess();
    });
    await initRemainingServices();
    app.use(errorHandlerMiddleware);
    await startupProfiler.measure('apply404Middleware', () => Promise.resolve(apply404Middleware()));
    const result = await startupProfiler.measure('serverStartup.start', () => new ServerStartup(app, cliArgs).start());
    await postSetupTasks(result);
}

main().catch((error) => {
    startupProfiler.mark('bootstrap:error', {
        message: String(error?.message ?? error),
    });
    startupProfiler.flush({
        error: String(error?.stack ?? error),
    });
    throw error;
});
