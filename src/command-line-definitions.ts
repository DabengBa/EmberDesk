export type CliOptionDefinition = {
    type: 'boolean' | 'string' | 'number' | 'array';
    default?: null;
    describe?: string;
    hidden?: boolean;
};

export const CLI_DEFINITIONS = {
    'global': {
        type: 'boolean',
        default: null,
        describe: 'Use global data and config paths instead of the server directory',
    },
    'configPath': {
        type: 'string',
        default: null,
        describe: 'Path to the config file (only for standalone mode)',
    },
    'enableIPv6': {
        type: 'string',
        default: null,
        describe: 'Enables IPv6 protocol',
    },
    'enableIPv4': {
        type: 'string',
        default: null,
        describe: 'Enables IPv4 protocol',
    },
    'port': {
        type: 'number',
        default: null,
        describe: 'Sets the server listening port',
    },
    'dnsPreferIPv6': {
        type: 'boolean',
        default: null,
        describe: 'Prefers IPv6 for DNS\nYou should probably have the enabled if you\'re on an IPv6 only network',
    },
    'browserLaunchEnabled': {
        type: 'boolean',
        default: null,
        describe: 'Automatically launch EmberDesk in the browser',
    },
    'browserLaunchHostname': {
        type: 'string',
        default: null,
        describe: 'Sets the browser launch hostname, best left on \'auto\'.\nUse values like \'localhost\', \'st.example.com\'',
    },
    'browserLaunchPort': {
        type: 'number',
        default: null,
        describe: 'Overrides the port for browser launch with open your browser with this port and ignore what port the server is running on. -1 is use server port',
    },
    'browserLaunchAvoidLocalhost': {
        type: 'boolean',
        default: null,
        describe: 'Avoids using \'localhost\' for browser launch in auto mode.\nUse if you don\'t have \'localhost\' in your hosts file',
    },
    'listen': {
        type: 'boolean',
        default: null,
        describe: 'Whether to listen on all network interfaces',
    },
    'listenAddressIPv6': {
        type: 'string',
        default: null,
        describe: 'Specific IPv6 address to listen to',
    },
    'listenAddressIPv4': {
        type: 'string',
        default: null,
        describe: 'Specific IPv4 address to listen to',
    },
    'corsProxy': {
        type: 'boolean',
        default: null,
        describe: 'Enables CORS proxy',
    },
    'disableCsrf': {
        type: 'boolean',
        default: null,
        describe: 'Disables CSRF protection - NOT RECOMMENDED',
    },
    'ssl': {
        type: 'boolean',
        default: null,
        describe: 'Enables SSL',
    },
    'certPath': {
        type: 'string',
        default: null,
        describe: 'Path to SSL certificate file',
    },
    'keyPath': {
        type: 'string',
        default: null,
        describe: 'Path to SSL private key file',
    },
    'keyPassphrase': {
        type: 'string',
        default: null,
        describe: 'Passphrase for the SSL private key',
    },
    'whitelist': {
        type: 'boolean',
        default: null,
        describe: 'Enables whitelist mode',
    },
    'dataRoot': {
        type: 'string',
        default: null,
        describe: 'Root directory for data storage (only for standalone mode)',
    },
    'basicAuthMode': {
        type: 'boolean',
        default: null,
        hidden: true, // Detect legacy deployments; never silently drop their protection.
    },
    'enableKeepAlive': {
        type: 'boolean',
        default: null,
        describe: 'Enable HTTP/HTTPS keep-alive globally',
    },
    'requestProxyEnabled': {
        type: 'boolean',
        default: null,
        describe: 'Enables a use of proxy for outgoing requests',
    },
    'requestProxyUrl': {
        type: 'string',
        default: null,
        describe: 'Request proxy URL (HTTP or SOCKS protocols)',
    },
    'requestProxyBypass': {
        type: 'array',
        describe: 'Request proxy bypass list (space separated list of hosts)',
    },
    'heartbeatInterval': {
        type: 'number',
        default: null,
        describe: 'Interval in seconds to write a heartbeat file. 0 to disable.',
    },
} as const satisfies Record<string, CliOptionDefinition>;
