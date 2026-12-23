import { equalSettingsValues as equal, settingsChanges, settingsValue, setSettingsValue, type SettingsDocumentChange } from './document-changes.ts';
import type { SettingsWriteOwner } from '../settings-write-owner.ts';

// These are resume/version markers, not settings that the user needs to merge.
const resumeMetadata = new Set(['active_character', 'currentVersion', 'main_api']);

export interface SettingsConflictRow {
    id: string;
    path: string[];
    mine: any;
    saved: any;
}

export interface SettingsConflictChoice extends SettingsConflictRow {
    use: 'mine' | 'saved';
}

export interface SaveSettingsOptions {
    strict?: boolean;
}

export interface CanonicalSettingsRecord {
    document: Record<string, any>;
    revision: number;
}

export interface RuntimeSettingsPersistencePorts {
    conflict: SettingsWriteOwner;
    isReady: () => boolean;
    schedule: (loopCounter?: number) => unknown;
    isResponseCustomized: () => boolean;
    restoreResponse: () => unknown;
    version: () => string;
    ensureVersion: () => Promise<unknown>;
    persistedCurrentVersion: () => string | null | undefined;
    accountStorage: () => Record<string, any>;
    activeCharacter: () => any;
    amountGen: () => any;
    maxContext: () => any;
    mainApi: () => any;
    worldInfoSettings: () => any;
    powerUser: () => any;
    featureSettings: () => Record<string, any>;
    tags: () => any;
    tagMap: () => any;
    oaiSettings: () => any;
    background: () => any;
    getRevision: () => number | null;
    setRevision: (revision: number) => unknown;
    setDocument: (document: Record<string, any>) => unknown;
    beginSnapshot: (revision: number | null) => any;
    finishSnapshot: (snapshot: any, revision: number | undefined) => unknown;
    compress: (request: RequestInit) => Promise<RequestInit> | RequestInit;
    headers: () => Record<string, string>;
    post: (request: RequestInit) => Promise<Response>;
    fetchLatest: () => Promise<CanonicalSettingsRecord>;
    applyResolution: (changes: Array<{ path: string[]; value: any }>) => unknown;
    onConflict: (notify: boolean) => unknown;
    onError: () => unknown;
    emitUpdated: () => Promise<unknown> | unknown;
}

interface PersistenceState {
    canonical: CanonicalSettingsRecord | undefined;
    known: Record<string, any> | undefined;
    liveBaseline: Record<string, any> | undefined;
    pending: { changes: SettingsDocumentChange[]; live: Record<string, any> } | undefined;
    rows: SettingsConflictRow[];
}

// Associate a synchronous strict-save invocation with its optimistic rollback.
// The wrapper restores the previous handler immediately, before any await.
let strictSaveFailureHandler: (() => void) | undefined;
export function withStrictSettingsSaveFailureHandler<T>(onFailure: () => void, save: () => T): T {
    const previous = strictSaveFailureHandler;
    strictSaveFailureHandler = onFailure;
    try {
        return save();
    } finally {
        strictSaveFailureHandler = previous;
    }
}

/** Runtime settings payload and guarded persistence over the existing settings owner. */
function buildRuntimeSettingsPayload(ports: RuntimeSettingsPersistencePorts, _state: PersistenceState): Record<string, any> {
    const persistedCurrentVersion = ports.persistedCurrentVersion();
    return {
        accountStorage: ports.accountStorage(),
        currentVersion: persistedCurrentVersion ?? undefined,
        active_character: ports.activeCharacter(),
        amount_gen: ports.amountGen(),
        max_context: ports.maxContext(),
        main_api: ports.mainApi(),
        world_info_settings: ports.worldInfoSettings(),
        power_user: ports.powerUser(),
        feature_settings: ports.featureSettings(),
        tags: ports.tags(),
        tag_map: ports.tagMap(),
        oai_settings: ports.oaiSettings(),
        background: ports.background(),
        ...(ports.getRevision() != null ? { settings_revision: ports.getRevision() } : {}),
    };
}

function snapshot(ports: RuntimeSettingsPersistencePorts, state: PersistenceState): Record<string, any> {
    const live = buildRuntimeSettingsPayload(ports, state);
    delete live.settings_revision;
    return JSON.parse(JSON.stringify(live));
}

function publish(ports: RuntimeSettingsPersistencePorts, state: PersistenceState, document: Record<string, any>, revision: number): void {
    state.canonical = { document: structuredClone(document), revision };
    ports.setDocument(document);
    if (revision != null) ports.setRevision(Math.max(ports.getRevision() ?? 0, revision));
}

/**
 * Advance state.canonical baseline from a verified remote settings update without
 * overwriting `state.known` or `state.liveBaseline`, so disjoint edits save without
 * 409 while true same-field conflicts remain detectable.
 */
function syncRemoteCanonical(ports: RuntimeSettingsPersistencePorts, state: PersistenceState, document: Record<string, any>, revision: number): boolean {
    if (!state.canonical || !Number.isSafeInteger(revision) || revision <= state.canonical.revision || ports.conflict.hasConflict()) {
        return false;
    }
    // Mirror only the regex global switch; other feature settings stay local-owned.
    const liveSettings = ports.featureSettings();
    const previousSettings = settingsValue(state.canonical.document, ['feature_settings', 'regex_global_disabled']);
    const nextSettings = settingsValue(document, ['feature_settings', 'regex_global_disabled']);
    if (liveSettings && !equal(liveSettings.regex_global_disabled, nextSettings)) {
        const current = liveSettings.regex_global_disabled;
        // Only reflect the remote value when this tab has no unsaved edit.
        if (equal(current, previousSettings)) {
            if (nextSettings === undefined) delete liveSettings.regex_global_disabled;
            else liveSettings.regex_global_disabled = structuredClone(nextSettings);
        }
    }
    publish(ports, state, document, revision);
    return true;
}

function initialize(ports: RuntimeSettingsPersistencePorts, state: PersistenceState, document: Record<string, any>, revision: number): void {
    state.canonical = { document: structuredClone(document), revision };
    state.known = structuredClone(document);
    state.liveBaseline = snapshot(ports, state);
    // AccountStorage can migrate local keys during startup and queue a save.
    state.liveBaseline.accountStorage = structuredClone(document.accountStorage ?? {});
}

function publishForm(
    ports: RuntimeSettingsPersistencePorts,
    state: PersistenceState,
    document: Record<string, any>,
    revision: number | null | undefined,
    editedPaths: string[][] | undefined,
    apply: (canApply: (path: string[]) => boolean) => void,
): void {
    const before = snapshot(ports, state);
    const edited = editedPaths && new Set(editedPaths.map(path => JSON.stringify(path)));
    apply(path => !edited || edited.has(JSON.stringify(path)));
    if (!state.known || !Number.isSafeInteger(revision)) return;
    const saved = { ...document };
    delete saved.settings_revision;
    publish(ports, state, saved, revision as number);
    for (const { path, value } of settingsChanges(before, snapshot(ports, state))) {
        setSettingsValue(state.liveBaseline!, path, value);
        setSettingsValue(state.known, path, settingsValue(saved, path));
    }
    for (const path of editedPaths ?? []) setSettingsValue(state.known, path, settingsValue(saved, path));
}

async function writeChanges(
    ports: RuntimeSettingsPersistencePorts,
    state: PersistenceState,
    changes: SettingsDocumentChange[],
    live: Record<string, any>,
    choices?: SettingsConflictChoice[],
): Promise<boolean> {
    const sortSnapshot = ports.beginSnapshot(state.canonical!.revision);
    let savedRevision: number | undefined;
    try {
        if (changes.length === 0 && !choices) {
            savedRevision = state.canonical!.revision;
            return false;
        }
        let fresh = Boolean(choices);
        if (fresh) state.canonical = await ports.fetchLatest();
        for (let attempt = 0; attempt < 3; attempt++) {
            if (choices) {
                live = snapshot(ports, state);
                changes = getPendingChanges(ports, state, live);
            }
            const latest = state.canonical!;
            const merged = structuredClone(latest.document);
            const conflicts: SettingsConflictRow[] = [];
            let needsChoice = false;
            const accepted = changes.map(({ id, path, value: mine }) => {
                const saved = settingsValue(latest.document, path);
                let value = mine;
                if (!resumeMetadata.has(path[0]) && !equal(saved, mine) && !equal(saved, settingsValue(state.known, path))) {
                    conflicts.push({ id, path, mine, saved });
                    const choice = choices?.find(choice => choice.id === id && equal(choice.mine, mine) && equal(choice.saved, saved));
                    if (!choice) needsChoice = true;
                    else if (choice.use === 'saved') value = saved;
                }
                setSettingsValue(merged, path, value);
                return { path, value };
            });
            if (needsChoice) {
                state.pending = { changes, live };
                state.rows = conflicts;
                const notify = !ports.conflict.hasConflict();
                ports.conflict.markConflict();
                ports.onConflict(notify);
                if (choices) return false;
                throw new Error('Failed to save settings: revision conflict');
            }
            let revision = latest.revision;
            if (!equal(merged, latest.document)) {
                const payload = { ...merged, ...(revision != null ? { settings_revision: revision } : {}) };
                const request = await ports.compress({ method: 'POST', headers: ports.headers(), body: JSON.stringify(payload), cache: 'no-cache' });
                const response = await ports.post(request);
                if (response.status === 409) {
                    state.canonical = await ports.fetchLatest();
                    fresh = true;
                    continue;
                }
                if (!response.ok) throw new Error(`Failed to save settings: ${response.statusText}`);
                const result = await response.json();
                if (result?.result !== 'ok' || !Number.isSafeInteger(result.settings_revision) || result.settings_revision <= 0) {
                    throw new Error('Settings save response did not confirm its revision');
                }
                revision = result.settings_revision;
            } else if (!fresh) {
                state.canonical = await ports.fetchLatest();
                fresh = true;
                continue;
            }
            savedRevision = revision;
            publish(ports, state, merged, revision);
            if (choices) {
                const current = snapshot(ports, state);
                const update = accepted.filter(({ path, value }) => equal(settingsValue(current, path), settingsValue(live, path))
                    && !equal(value, settingsValue(current, path)));
                ports.applyResolution(update);
                const applied = snapshot(ports, state);
                for (const { path } of update) setSettingsValue(live, path, settingsValue(applied, path));
            }
            for (const { path, value } of accepted) {
                setSettingsValue(state.known!, path, value);
                setSettingsValue(state.liveBaseline!, path, settingsValue(live, path));
            }
            if (choices) {
                state.pending = undefined;
                state.rows = [];
                ports.conflict.clearConflict();
                ports.onConflict(false);
            }
            return true;
        }
        throw new Error('Failed to save settings: revision conflict; try again');
    } finally {
        ports.finishSnapshot(sortSnapshot, savedRevision);
    }
}

async function saveSettingsCore(
    ports: RuntimeSettingsPersistencePorts,
    state: PersistenceState,
    loopCounter = 0,
    options?: SaveSettingsOptions,
): Promise<boolean | undefined> {
    const strict = options?.strict === true;
    if (ports.conflict.hasConflict()) {
        if (strict) ports.conflict.assertWritable();
        return;
    }
    if (!ports.isReady()) {
        console.warn('Settings not ready, scheduling another save');
        ports.schedule();
        if (strict) throw new Error('Settings save is queued: settings not ready');
        return;
    }
    const MAX_RETRIES = 3;
    if (ports.isResponseCustomized()) {
        if (loopCounter < MAX_RETRIES) {
            console.warn('Response length is currently being overridden, scheduling another save');
            ports.schedule(++loopCounter);
            if (strict) throw new Error('Settings save is queued: response length is overridden');
            return;
        }
        console.error('Response length is currently being overridden, but the save loop has reached the maximum number of retries');
        ports.restoreResponse();
    }
    if (ports.version() === '0.0.0') {
        try { await ports.ensureVersion(); } catch (error) { console.warn('Saving settings before client version resolved.', error); }
    }
    try {
        const live = snapshot(ports, state);
        return await writeChanges(ports, state, settingsChanges(state.liveBaseline!, live), live);
    } catch (error) {
        if (!ports.conflict.hasConflict()) {
            console.error('Error saving settings:', error);
            ports.onError();
        }
        if (strict) throw error;
    }
}

async function emitUpdated(ports: RuntimeSettingsPersistencePorts, _state: PersistenceState): Promise<void> {
    try {
        await ports.emitUpdated();
    } catch (error) {
        console.error('Error saving settings:', error);
        if (!ports.conflict.hasConflict()) ports.onError();
    }
}

async function saveSettings(
    ports: RuntimeSettingsPersistencePorts,
    state: PersistenceState,
    loopCounter = 0,
    options?: SaveSettingsOptions,
): Promise<void> {
    const onFailure = options?.strict === true ? strictSaveFailureHandler : undefined;
    const operation = ports.conflict.runWrite(() => saveSettingsCore(ports, state, loopCounter, options).catch(error => {
        if (onFailure) {
            const before = state.pending && snapshot(ports, state);
            onFailure();
            if (before) for (const { path, value } of settingsChanges(before, snapshot(ports, state))) {
                if (equal(settingsValue(state.pending!.live, path), settingsValue(before, path))) {
                    setSettingsValue(state.pending!.live, path, value);
                }
            }
        }
        throw error;
    }));
    // Do not hold the write queue while notifying subscribers: a subscriber
    // may itself await a settings save. Failed writes must not poison it.
    if (await operation) await emitUpdated(ports, state);
}

function getPendingChanges(
    _ports: RuntimeSettingsPersistencePorts,
    state: PersistenceState,
    live: Record<string, any>,
): SettingsDocumentChange[] {
    const changes = new Map(state.pending!.changes.map(change => [change.id, change]));
    for (const change of settingsChanges(state.pending!.live, live)) {
        if (equal(settingsValue(state.liveBaseline, change.path), change.value)) changes.delete(change.id);
        else changes.set(change.id, change);
    }
    return [...changes.values()];
}

async function resolveConflict(
    ports: RuntimeSettingsPersistencePorts,
    state: PersistenceState,
    choices: SettingsConflictChoice[],
): Promise<void> {
    if (await ports.conflict.runWrite(async () => {
        if (!state.pending) return false;
        const live = snapshot(ports, state);
        return writeChanges(ports, state, getPendingChanges(ports, state, live), live, choices);
    })) await emitUpdated(ports, state);
}

function recoveryDocument(ports: RuntimeSettingsPersistencePorts, state: PersistenceState): Record<string, any> {
    const live = snapshot(ports, state);
    if (state.pending) for (const { path, value } of getPendingChanges(ports, state, live)) setSettingsValue(live, path, value);
    return live;
}

export function createRuntimeSettingsPersistence(ports: RuntimeSettingsPersistencePorts) {
    const state: PersistenceState = { canonical: undefined, known: undefined, liveBaseline: undefined, pending: undefined, rows: [] };
    return {
        buildRuntimeSettingsPayload: () => buildRuntimeSettingsPayload(ports, state),
        initialize: (document: Record<string, any>, revision: number) => initialize(ports, state, document, revision),
        publishForm: (
            document: Record<string, any>,
            revision: number | null | undefined,
            editedPaths: string[][] | undefined,
            apply: (canApply: (path: string[]) => boolean) => void,
        ) => publishForm(ports, state, document, revision, editedPaths, apply),
        syncRemoteCanonical: (document: Record<string, any>, revision: number) => syncRemoteCanonical(ports, state, document, revision),
        saveSettings: (loopCounter = 0, options?: SaveSettingsOptions) => saveSettings(ports, state, loopCounter, options),
        resolveConflict: (choices: SettingsConflictChoice[]) => resolveConflict(ports, state, choices),
        recoveryDocument: () => recoveryDocument(ports, state),
        conflictRows: () => state.rows,
    };
}
