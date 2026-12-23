import fs from 'node:fs';
import { isIPv4, isIPv6 } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { color, getConfigValue, stringToBool } from './util.ts';
import { initConfig } from './config-init.ts';
import { defaultConfigPath } from './config-file.ts';
import { CLI_DEFINITIONS, type CliOptionDefinition } from './command-line-definitions.ts';

import type { ServerStartupResult } from './server-startup.ts';

type CliOptionKey = keyof typeof CLI_DEFINITIONS;

function camelToKebab(name: string): string {
    return name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

const CLI_OPTION_LOOKUP = new Map<string, CliOptionKey>();
for (const key of Object.keys(CLI_DEFINITIONS) as CliOptionKey[]) {
    CLI_OPTION_LOOKUP.set(key, key);
    CLI_OPTION_LOOKUP.set(camelToKebab(key), key);
    // yargs separated each capital in legacy flags such as --listen-address-i-pv4.
    CLI_OPTION_LOOKUP.set(key.replace(/[A-Z]/g, '-$&').toLowerCase(), key);
}

function formatCliHelp(): string {
    const lines = [
        'Usage: <your-start-script> [options]',
        'Options that are not provided will be filled with config values.',
        '',
        'Options:',
    ];
    for (const [key, def] of Object.entries(CLI_DEFINITIONS) as [CliOptionKey, CliOptionDefinition][]) {
        if (def.hidden) continue;
        lines.push(`  --${key}  [${def.type}]${def.describe ? `  ${def.describe.replace(/\n/g, '\n    ')}` : ''}`);
    }
    return lines.join('\n');
}

function parseBooleanValue(raw: string): boolean {
    return !['false', '0', 'no', 'off'].includes(raw.toLowerCase());
}

function parseCliTokens(tokens: string[]): Record<string, unknown> {
    const values: Record<string, unknown> = {};
    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        if (token === '--') break;
        if (token === '--help' || token === '-h') {
            console.log(formatCliHelp());
            process.exit(0);
        }
        if (token === '--version') {
            const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
            console.log(pkg.version);
            process.exit(0);
        }
        if (!token.startsWith('--')) continue;

        const eqIdx = token.indexOf('=');
        const rawFlag = eqIdx === -1 ? token.slice(2) : token.slice(2, eqIdx);
        const inlineValue = eqIdx === -1 ? undefined : token.slice(eqIdx + 1);

        const resolvedKey = CLI_OPTION_LOOKUP.get(rawFlag);
        if (!resolvedKey && rawFlag.startsWith('no-')) {
            const key = CLI_OPTION_LOOKUP.get(rawFlag.slice(3));
            if (key && (CLI_DEFINITIONS[key].type === 'boolean' || key === 'enableIPv4' || key === 'enableIPv6')) {
                values[key] = false;
            }
            continue;
        }
        if (!resolvedKey) continue;

        const def: CliOptionDefinition = CLI_DEFINITIONS[resolvedKey];
        if (def.type === 'boolean') {
            if (inlineValue !== undefined) {
                values[resolvedKey] = parseBooleanValue(inlineValue);
            } else if (i + 1 < tokens.length && /^(?:true|false)$/i.test(tokens[i + 1])) {
                values[resolvedKey] = parseBooleanValue(tokens[++i]);
            } else {
                values[resolvedKey] = true;
            }
            continue;
        }

        if (def.type === 'array') {
            const list = Array.isArray(values[resolvedKey]) ? (values[resolvedKey] as string[]) : [];
            if (inlineValue !== undefined) {
                list.push(inlineValue);
            }
            while (i + 1 < tokens.length && !tokens[i + 1].startsWith('-')) {
                list.push(tokens[++i]);
            }
            values[resolvedKey] = list;
            continue;
        }

        let rawValue: string | undefined;
        if (inlineValue !== undefined) {
            rawValue = inlineValue;
        } else if (i + 1 < tokens.length) {
            const nextToken = tokens[i + 1];
            const isConsumable = def.type === 'number'
                ? (!nextToken.startsWith('-') || /^-?\d+(?:\.\d+)?$/.test(nextToken))
                : !nextToken.startsWith('--');
            if (isConsumable) {
                rawValue = tokens[++i];
            }
        }
        if (rawValue === undefined) continue;

        if (def.type === 'number') {
            if (rawValue.trim() === '') {
                values[resolvedKey] = null;
            } else {
                const parsed = Number(rawValue);
                values[resolvedKey] = Number.isNaN(parsed) ? null : parsed;
            }
        } else {
            values[resolvedKey] = rawValue;
        }
    }
    return values;
}


export type ParsedArgv = {
    isGlobal: boolean; configPath: string; dataRoot: string | null;
    port: number | null; listen: boolean | null; listenAddressIPv6: string | null; listenAddressIPv4: string | null;
    enableIPv4: boolean | string | null; enableIPv6: boolean | string | null; dnsPreferIPv6: boolean | null; heartbeatInterval: number | null;
    browserLaunchEnabled: boolean | null; browserLaunchHostname: string | null; browserLaunchPort: number | null;
    browserLaunchAvoidLocalhost: boolean | null; enableCorsProxy: boolean | null; disableCsrf: boolean | null;
    ssl: boolean | null; certPath: string | null; keyPath: string | null; keyPassphrase: string | null;
    whitelistMode: boolean | null; basicAuthMode: boolean | null; enableKeepAlive: boolean | null;
    requestProxyEnabled: boolean | null; requestProxyUrl: string | null; requestProxyBypass: string[] | null;
};
export type CommandLineArguments = {
    configPath: string; dataRoot: string; port: number; listen: boolean; listenAddressIPv6: string; listenAddressIPv4: string;
    enableIPv4: boolean | string; enableIPv6: boolean | string; dnsPreferIPv6: boolean; heartbeatInterval: number;
    browserLaunchEnabled: boolean; browserLaunchHostname: string; browserLaunchPort: number; browserLaunchAvoidLocalhost: boolean;
    enableCorsProxy: boolean; disableCsrf: boolean; ssl: boolean; certPath: string; keyPath: string; keyPassphrase: string;
    whitelistMode: boolean; enableKeepAlive: boolean; requestProxyEnabled: boolean;
    requestProxyUrl: string; requestProxyBypass: string[]; getIPv4ListenUrl: () => URL; getIPv6ListenUrl: () => URL;
    getBrowserLaunchHostname: (result: ServerStartupResult) => Promise<string>; getBrowserLaunchUrl: (hostname: string) => URL;
};

/**
 * Phase 1 — Pure argv parsing, no side effects.
 * Reads argv, detects global mode, derives configPath.
 * @param {string[]} args Process startup arguments
 * @returns {ParsedArgv} Raw CLI arguments
 */
export function parseArgv(args: string[]): ParsedArgv {
    const cliArguments = parseCliTokens(args.slice(2));

    const isGlobal = (cliArguments.global as boolean | undefined) ?? false;
    const defaultConfig = CommandLineParser.prototype.getDefaultConfig(isGlobal);

    if (isGlobal && cliArguments.configPath) {
        console.warn(color.yellow('Warning: "--configPath" argument is ignored in global mode'));
    }

    if (isGlobal && cliArguments.dataRoot) {
        console.warn(color.yellow('Warning: "--dataRoot" argument is ignored in global mode'));
    }

    const configPath = isGlobal
        ? defaultConfig.configPath
        : ((cliArguments.configPath as string | undefined) ?? defaultConfig.configPath);

    return {
        isGlobal,
        configPath,
        dataRoot: (cliArguments.dataRoot as string | undefined) ?? null,
        port: (cliArguments.port as number | null | undefined) ?? null,
        listen: (cliArguments.listen as boolean | undefined) ?? null,
        listenAddressIPv6: (cliArguments.listenAddressIPv6 as string | undefined) ?? null,
        listenAddressIPv4: (cliArguments.listenAddressIPv4 as string | undefined) ?? null,
        enableIPv4: (cliArguments.enableIPv4 as boolean | string | undefined) ?? null,
        enableIPv6: (cliArguments.enableIPv6 as boolean | string | undefined) ?? null,
        dnsPreferIPv6: (cliArguments.dnsPreferIPv6 as boolean | undefined) ?? null,
        heartbeatInterval: (cliArguments.heartbeatInterval as number | null | undefined) ?? null,
        browserLaunchEnabled: (cliArguments.browserLaunchEnabled as boolean | undefined) ?? null,
        browserLaunchHostname: (cliArguments.browserLaunchHostname as string | undefined) ?? null,
        browserLaunchPort: (cliArguments.browserLaunchPort as number | null | undefined) ?? null,
        browserLaunchAvoidLocalhost: (cliArguments.browserLaunchAvoidLocalhost as boolean | undefined) ?? null,
        enableCorsProxy: (cliArguments.corsProxy as boolean | undefined) ?? null,
        disableCsrf: (cliArguments.disableCsrf as boolean | undefined) ?? null,
        ssl: (cliArguments.ssl as boolean | undefined) ?? null,
        certPath: (cliArguments.certPath as string | undefined) ?? null,
        keyPath: (cliArguments.keyPath as string | undefined) ?? null,
        keyPassphrase: (cliArguments.keyPassphrase as string | undefined) ?? null,
        whitelistMode: (cliArguments.whitelist as boolean | undefined) ?? null,
        basicAuthMode: (cliArguments.basicAuthMode as boolean | undefined) ?? null,
        enableKeepAlive: (cliArguments.enableKeepAlive as boolean | undefined) ?? null,
        requestProxyEnabled: (cliArguments.requestProxyEnabled as boolean | undefined) ?? null,
        requestProxyUrl: (cliArguments.requestProxyUrl as string | undefined) ?? null,
        requestProxyBypass: (cliArguments.requestProxyBypass as string[] | undefined) ?? null,
    };
}

/**
 * Phase 2a — Create config directory and initialize config file.
 * @param {string} configPath Path to the config file
 * @param {boolean} isGlobal Whether global mode is active
 */
export function prepareConfigFilesystem(configPath: string, isGlobal: boolean): string {
    if (isGlobal && !fs.existsSync(path.dirname(configPath))) {
        fs.mkdirSync(path.dirname(configPath), { recursive: true });
    }
    return initConfig(configPath);
}

/**
 * Phase 2b — Create data root directory.
 * @param {string|null} dataRoot Path to the data root directory (null = skip)
 */
export function prepareDataRoot(dataRoot: string | null): void {
    if (!dataRoot) return;
    try {
        if (!fs.existsSync(dataRoot)) {
            fs.mkdirSync(dataRoot, { recursive: true });
        }
    } catch (err) {
        console.warn(color.yellow(`Warning: Failed to create data root directory at ${dataRoot}. Please make sure the path is correct and writable.`), err);
    }
}

type BrowserNetworkStatus = Pick<ServerStartupResult, 'useIPv6' | 'useIPv4'>;

async function getBrowserLaunchHostname (self: CommandLineArguments, { useIPv6, useIPv4 }: BrowserNetworkStatus) {
    if (self.browserLaunchHostname === 'auto') {
        if (useIPv6 && useIPv4) {
            return self.browserLaunchAvoidLocalhost ? '[::1]' : 'localhost';
        }

        if (useIPv6) {
            return '[::1]';
        }

        if (useIPv4) {
            return '127.0.0.1';
        }
    }

    return self.browserLaunchHostname;
}

function getBrowserLaunchUrl (self: CommandLineArguments, hostname: string) {
    const browserLaunchPort = (self.browserLaunchPort >= 0) ? self.browserLaunchPort : self.port;
    return new URL(
        (self.ssl ? 'https://' : 'http://') +
        (hostname) +
        (':') +
        (browserLaunchPort),
    );
}


/**
 * Phase 3 — Resolve final config by merging CLI overrides with config file values.
 * @param {ParsedArgv} argv Raw CLI arguments from parseArgv
 * @param {CommandLineArguments} defaultConfig Default config from getDefaultConfig
 * @returns {CommandLineArguments} Fully resolved config with URL helpers
 */
export function resolveConfig(argv: ParsedArgv, defaultConfig: CommandLineArguments): CommandLineArguments {
    const booleanAutoOptions = [true, false, 'auto'];
    const listen = argv.listen ?? getConfigValue('listen', defaultConfig.listen, 'boolean');

    if ((argv.basicAuthMode ?? getConfigValue('basicAuthMode', false, 'boolean'))
        && (listen || (getConfigValue('enableUserAccounts', false, 'boolean') && getConfigValue('perUserBasicAuth', false, 'boolean')))) {
        throw new Error('EmberDesk Basic Auth has been retired. Migrate to password-protected user accounts and, if you require a server-wide authentication layer, configure it at your reverse proxy. Then remove basicAuthMode from the configuration and startup flags.');
    }

    const result: CommandLineArguments = {
        configPath: argv.configPath,
        dataRoot: argv.dataRoot ?? getConfigValue('dataRoot', defaultConfig.dataRoot),
        port: argv.port ?? getConfigValue('port', defaultConfig.port, 'number'),
        listen,
        listenAddressIPv6: argv.listenAddressIPv6 ?? getConfigValue('listenAddress.ipv6', defaultConfig.listenAddressIPv6),
        listenAddressIPv4: argv.listenAddressIPv4 ?? getConfigValue('listenAddress.ipv4', defaultConfig.listenAddressIPv4),
        enableIPv4: stringToBool(argv.enableIPv4) ?? stringToBool(getConfigValue('protocol.ipv4', defaultConfig.enableIPv4)) ?? defaultConfig.enableIPv4,
        enableIPv6: stringToBool(argv.enableIPv6) ?? stringToBool(getConfigValue('protocol.ipv6', defaultConfig.enableIPv6)) ?? defaultConfig.enableIPv6,
        dnsPreferIPv6: argv.dnsPreferIPv6 ?? getConfigValue('dnsPreferIPv6', defaultConfig.dnsPreferIPv6, 'boolean'),
        heartbeatInterval: argv.heartbeatInterval ?? getConfigValue('heartbeatInterval', defaultConfig.heartbeatInterval, 'number'),
        browserLaunchEnabled: argv.browserLaunchEnabled ?? getConfigValue('browserLaunch.enabled', defaultConfig.browserLaunchEnabled, 'boolean'),
        browserLaunchHostname: argv.browserLaunchHostname ?? getConfigValue('browserLaunch.hostname', defaultConfig.browserLaunchHostname),
        browserLaunchPort: argv.browserLaunchPort ?? getConfigValue('browserLaunch.port', defaultConfig.browserLaunchPort, 'number'),
        browserLaunchAvoidLocalhost: argv.browserLaunchAvoidLocalhost ?? getConfigValue('browserLaunch.avoidLocalhost', defaultConfig.browserLaunchAvoidLocalhost, 'boolean'),
        enableCorsProxy: argv.enableCorsProxy ?? getConfigValue('enableCorsProxy', defaultConfig.enableCorsProxy, 'boolean'),
        disableCsrf: argv.disableCsrf ?? getConfigValue('disableCsrfProtection', defaultConfig.disableCsrf, 'boolean'),
        ssl: argv.ssl ?? getConfigValue('ssl.enabled', defaultConfig.ssl, 'boolean'),
        certPath: argv.certPath ?? getConfigValue('ssl.certPath', defaultConfig.certPath),
        keyPath: argv.keyPath ?? getConfigValue('ssl.keyPath', defaultConfig.keyPath),
        keyPassphrase: argv.keyPassphrase ?? getConfigValue('ssl.keyPassphrase', defaultConfig.keyPassphrase),
        whitelistMode: argv.whitelistMode ?? getConfigValue('whitelistMode', defaultConfig.whitelistMode, 'boolean'),
        enableKeepAlive: argv.enableKeepAlive ?? getConfigValue('enableKeepAlive', defaultConfig.enableKeepAlive, 'boolean'),
        requestProxyEnabled: argv.requestProxyEnabled ?? getConfigValue('requestProxy.enabled', defaultConfig.requestProxyEnabled, 'boolean'),
        requestProxyUrl: argv.requestProxyUrl ?? getConfigValue('requestProxy.url', defaultConfig.requestProxyUrl),
        requestProxyBypass: argv.requestProxyBypass ?? getConfigValue('requestProxy.bypass', defaultConfig.requestProxyBypass),
        getIPv4ListenUrl: function () {
            const isValid = isIPv4(this.listenAddressIPv4);
            return new URL(
                (this.ssl ? 'https://' : 'http://') +
                (this.listen ? (isValid ? this.listenAddressIPv4 : '0.0.0.0') : '127.0.0.1') +
                (':' + this.port),
            );
        },
        getIPv6ListenUrl: function () {
            const address = this.listenAddressIPv6;
            const isValid = isIPv6(address) && (!address.includes('%') || /%[a-z0-9]+$/i.test(address));
            return new URL(
                (this.ssl ? 'https://' : 'http://') +
                (this.listen ? (isValid ? this.listenAddressIPv6 : '[::]') : '[::1]') +
                (':' + this.port),
            );
        },
        getBrowserLaunchHostname: function ({ useIPv6, useIPv4 }) { return getBrowserLaunchHostname(this, { useIPv6, useIPv4 }); },
        getBrowserLaunchUrl: function (hostname) { return getBrowserLaunchUrl(this, hostname); },
    };

    if (!booleanAutoOptions.includes(result.enableIPv6)) {
        console.warn(color.red('`protocol: ipv6` option invalid'), '\n use:', booleanAutoOptions, '\n setting to:', defaultConfig.enableIPv6);
        result.enableIPv6 = defaultConfig.enableIPv6;
    }

    if (!booleanAutoOptions.includes(result.enableIPv4)) {
        console.warn(color.red('`protocol: ipv4` option invalid'), '\n use:', booleanAutoOptions, '\n setting to:', defaultConfig.enableIPv4);
        result.enableIPv4 = defaultConfig.enableIPv4;
    }

    return result;
}

/**
 * Returns the platform-standard application data directory (matching `env-paths` with `suffix: ''`).
 */
export function getAppDataDir(name: string): string {
    const homedir = os.homedir();
    if (process.platform === 'darwin') {
        return path.join(homedir, 'Library', 'Application Support', name);
    }
    if (process.platform === 'win32') {
        const localAppData = process.env.LOCALAPPDATA || path.join(homedir, 'AppData', 'Local');
        return path.join(localAppData, name, 'Data');
    }
    return path.join(process.env.XDG_DATA_HOME || path.join(homedir, '.local', 'share'), name);
}

/**
 * Provides a command line arguments parser.
 */
export class CommandLineParser {
    /**
     * Gets the default configuration values.
     * @param {boolean} isGlobal If the configuration is global or not
     * @returns {CommandLineArguments} Default configuration values
     */
    getDefaultConfig(isGlobal: boolean): CommandLineArguments {
        const appDataDir = getAppDataDir('EmberDesk');
        const configPath = isGlobal ? path.join(appDataDir, 'config.jsonc') : defaultConfigPath();
        const dataPath = isGlobal ? path.join(appDataDir, 'data') : './data';
        return Object.freeze({
            configPath: configPath,
            dataRoot: dataPath,
            port: 8000,
            listen: false,
            listenAddressIPv6: '[::]',
            listenAddressIPv4: '0.0.0.0',
            enableIPv4: true,
            enableIPv6: false,
            dnsPreferIPv6: false,
            heartbeatInterval: 0,
            browserLaunchEnabled: false,
            browserLaunchHostname: 'auto',
            browserLaunchPort: -1,
            browserLaunchAvoidLocalhost: false,
            enableCorsProxy: false,
            disableCsrf: false,
            ssl: false,
            certPath: 'certs/cert.pem',
            keyPath: 'certs/privkey.pem',
            keyPassphrase: '',
            whitelistMode: true,
            enableKeepAlive: false,
            requestProxyEnabled: false,
            requestProxyUrl: '',
            requestProxyBypass: [],
            getIPv4ListenUrl: function () {
                throw new Error('getIPv4ListenUrl is not implemented');
            },
            getIPv6ListenUrl: function () {
                throw new Error('getIPv6ListenUrl is not implemented');
            },
            getBrowserLaunchHostname: async function () {
                throw new Error('getBrowserLaunchHostname is not implemented');
            },
            getBrowserLaunchUrl: function () {
                throw new Error('getBrowserLaunchUrl is not implemented');
            },
        });
    }

    /**
     * Parses command line arguments.
     * Arguments that are not provided will be filled with config values.
     * @param {string[]} args Process startup arguments.
     * @returns {CommandLineArguments} Parsed command line arguments.
     */
    parse(args: string[]): CommandLineArguments {
        const argv = parseArgv(args);
        const defaultConfig = this.getDefaultConfig(argv.isGlobal);
        const configPath = prepareConfigFilesystem(argv.configPath, argv.isGlobal);
        const resolvedDataRoot = argv.isGlobal
            ? defaultConfig.dataRoot
            : (argv.dataRoot ?? getConfigValue('dataRoot', defaultConfig.dataRoot));
        prepareDataRoot(resolvedDataRoot);
        return resolveConfig({ ...argv, configPath, dataRoot: resolvedDataRoot }, defaultConfig);
    }
}
