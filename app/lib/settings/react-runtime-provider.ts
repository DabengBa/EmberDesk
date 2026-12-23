import { createSettingsWriteOwner, type SettingsWriteOwner } from '../settings-write-owner.ts';

const RUNTIME_EVENT_KEYS = Object.freeze([
    'CHAT_CHANGED',
    'SETTINGS_UPDATED',
    'GENERATION_STARTED',
    'GENERATION_STOPPED',
    'GENERATION_ENDED',
    'ONLINE_STATUS_CHANGED',
] as const);

// Retained for callers of the old guard factory; policy lives in the typed owner.
export const createRuntimeSettingsConflictGuard = createSettingsWriteOwner;

export type GenerationPhase = 'idle' | 'stopped' | 'finished' | 'streaming';

export interface RuntimeSnapshot {
    readonly chat: {
        readonly id: string | null;
        readonly characterId: string | null;
        readonly title: string;
    };
    readonly generation: {
        readonly phase: GenerationPhase;
    };
    readonly provider: {
        readonly status: string;
    };
}

export interface RuntimeContextLike {
    chatId?: string | number | null;
    characterId?: string | number | null;
    name2?: string | number | null;
    streamingProcessor?: { isStopped?: boolean; isFinished?: boolean } | null;
    providerStatus?: string | number | null;
    chatCompletionSettings?: Record<string, any>;
    powerUserSettings?: Record<string, any>;
    featureSettings?: Record<string, any>;
}

export interface RuntimeEventSource {
    on: (event: string, listener: (...args: any[]) => void) => unknown;
    removeListener: (event: string, listener: (...args: any[]) => void) => unknown;
}

export interface RuntimeCommands {
    settingsWriteOwner?: SettingsWriteOwner;
    submitMessage: (input: any) => any;
    stopGeneration: () => any;
    loadEarlier: (anchorId: any) => any;
    saveSettings: (settings: any, baseline?: any, revision?: number | null, editedPaths?: string[][]) => any;
    connectProvider: (input?: any) => any;
    testProviderConnection: (input?: any) => any;
    hasSettingsConflict?: () => boolean;
    getSettingsConflictRows?: () => any[];
    resolveSettingsConflict?: (choices: any) => any;
    downloadSettingsRecovery?: () => any;
    [key: string]: any;
}

export interface ReactRuntimeProviderOptions {
    getContext: () => RuntimeContextLike;
    eventSource: RuntimeEventSource;
    eventTypes?: Record<string, string>;
    commands: RuntimeCommands;
}

function freezeSnapshot(snapshot: RuntimeSnapshot): RuntimeSnapshot {
    return Object.freeze({
        chat: Object.freeze({ ...snapshot.chat }),
        generation: Object.freeze({ ...snapshot.generation }),
        provider: Object.freeze({ ...snapshot.provider }),
    });
}

function normalizeString(value: unknown): string | null {
    const normalized = typeof value === 'string' || typeof value === 'number'
        ? String(value).trim()
        : '';
    return normalized || null;
}

function getGenerationPhase(context: RuntimeContextLike | null | undefined): GenerationPhase {
    const processor = context?.streamingProcessor;
    if (!processor || typeof processor !== 'object') {
        return 'idle';
    }
    if (processor.isStopped) {
        return 'stopped';
    }
    if (processor.isFinished) {
        return 'finished';
    }
    return 'streaming';
}

function createSnapshot(getContext: () => RuntimeContextLike): RuntimeSnapshot {
    const context = getContext?.() ?? {};
    return freezeSnapshot({
        chat: {
            id: normalizeString(context.chatId),
            characterId: normalizeString(context.characterId),
            title: normalizeString(context.name2) ?? '',
        },
        generation: {
            phase: getGenerationPhase(context),
        },
        provider: {
            status: normalizeString(context.providerStatus) ?? 'no_connection',
        },
    });
}

function snapshotsMatch(left: RuntimeSnapshot, right: RuntimeSnapshot): boolean {
    return left.chat.id === right.chat.id
        && left.chat.characterId === right.chat.characterId
        && left.chat.title === right.chat.title
        && left.generation.phase === right.generation.phase
        && left.provider.status === right.provider.status;
}

function createNamedEventSubscription(
    eventSource: RuntimeEventSource,
    eventTypes: Record<string, string> | undefined,
    listener: () => void,
): () => void {
    const eventNames = RUNTIME_EVENT_KEYS
        .map(key => eventTypes?.[key])
        .filter((name): name is string => typeof name === 'string' && name.length > 0);

    for (const eventName of eventNames) {
        eventSource.on(eventName, listener);
    }

    return () => {
        for (const eventName of eventNames) {
            eventSource.removeListener(eventName, listener);
        }
    };
}

export function createReactRuntimeProvider({
    getContext,
    eventSource,
    eventTypes,
    commands,
}: ReactRuntimeProviderOptions) {
    if (typeof getContext !== 'function') {
        throw new TypeError('React runtime provider requires getContext');
    }
    if (!eventSource || typeof eventSource.on !== 'function' || typeof eventSource.removeListener !== 'function') {
        throw new TypeError('React runtime provider requires a named event source');
    }
    if (!commands || typeof commands !== 'object') {
        throw new TypeError('React runtime provider requires named commands');
    }

    const commandNames = ['submitMessage', 'stopGeneration', 'loadEarlier', 'saveSettings', 'connectProvider', 'testProviderConnection'] as const;
    for (const commandName of commandNames) {
        if (typeof commands[commandName] !== 'function') {
            throw new TypeError(`React runtime provider requires command ${commandName}`);
        }
    }

    let snapshot: RuntimeSnapshot | null = null;
    const refreshSnapshot = (): RuntimeSnapshot => {
        const nextSnapshot = createSnapshot(getContext);
        if (!snapshot || !snapshotsMatch(snapshot, nextSnapshot)) {
            snapshot = nextSnapshot;
        }
        return snapshot;
    };

    return {
        getSettingsWriteOwner() {
            return commands.settingsWriteOwner;
        },
        getSnapshot() {
            return refreshSnapshot();
        },
        getChatCompletionSettings() {
            return structuredClone(getContext().chatCompletionSettings ?? {});
        },
        getSettingsSnapshot() {
            const context = getContext();
            return structuredClone({
                oai_settings: context.chatCompletionSettings ?? {},
                power_user: context.powerUserSettings ?? {},
                feature_settings: context.featureSettings ?? {},
            });
        },
        hasSettingsConflict() {
            return commands.hasSettingsConflict?.() ?? false;
        },
        getSettingsConflictRows() {
            return commands.getSettingsConflictRows?.() ?? [];
        },
        resolveSettingsConflict(choices: any) {
            return Promise.resolve(commands.resolveSettingsConflict?.(choices));
        },
        downloadSettingsRecovery() {
            return commands.downloadSettingsRecovery?.();
        },
        subscribe(listener: () => void) {
            if (typeof listener !== 'function') {
                throw new TypeError('React runtime subscriber must be a function');
            }
            return createNamedEventSubscription(eventSource, eventTypes, () => {
                refreshSnapshot();
                listener();
            });
        },
        commands: Object.freeze({
            submitMessage: (input: any) => Promise.resolve(commands.submitMessage(input)),
            stopGeneration: () => commands.stopGeneration(),
            loadEarlier: (anchorId: any) => Promise.resolve(commands.loadEarlier(anchorId)),
            saveSettings: (settings: any, baseline?: any, revision?: number | null, editedPaths?: string[][]) => Promise.resolve(
                baseline === undefined && revision === undefined && editedPaths === undefined
                    ? commands.saveSettings(settings)
                    : commands.saveSettings(settings, baseline, revision, editedPaths),
            ),
            connectProvider: (input?: any) => Promise.resolve(commands.connectProvider(input)),
            testProviderConnection: (input?: any) => Promise.resolve(commands.testProviderConnection(input)),
        }),
    };
}
