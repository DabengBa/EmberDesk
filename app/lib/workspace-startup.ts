import { createSingleFlightTask } from '../../public/scripts/startup-helpers.js';

type StartupTask = () => unknown;

/** Own the ordering; the current runtime supplies its still-unmigrated bindings. */
export async function startWorkspaceRuntime<T>(ports: {
    prepare: () => Promise<T>;
    initialize: (workspace: T) => Promise<unknown>;
    complete: () => Promise<unknown>;
}): Promise<void> {
    const workspace = await ports.prepare();
    await ports.initialize(workspace);
    await ports.complete();
}

export function initializeWorkspaceUi(ports: {
    installPopupRuntime: StartupTask; installContexts: StartupTask; bindNumericInputWheel: StartupTask;
    bindDismissal: StartupTask; initStandaloneMode: StartupTask; patchMarkdownProcessor: StartupTask;
    addDOMPurifyHooks: StartupTask; reloadMarkdownProcessor: StartupTask; applyBrowserFixes: StartupTask;
}) {
    ports.installPopupRuntime();
    ports.installContexts();
    ports.bindNumericInputWheel();
    ports.bindDismissal();
    ports.initStandaloneMode();
    ports.patchMarkdownProcessor();
    ports.addDOMPurifyHooks();
    ports.reloadMarkdownProcessor();
    ports.applyBrowserFixes();
}

export async function fixViewport(
    delay: (ms: number) => Promise<unknown>,
    browser: Pick<Navigator, 'userAgent'> = navigator,
    page: Pick<Document, 'body'> = document,
) {
    // Firefox on iOS can retain the login viewport position.
    if (!/\bFxiOS\//.test(browser.userAgent)) return;
    page.body.style.position = 'absolute';
    await delay(1);
    page.body.style.position = '';
}

export function initStandaloneMode(
    browser: Pick<Window, 'matchMedia'> = window,
    page: Pick<Document, 'body'> = document,
) {
    const isPwaMode = browser.matchMedia('(display-mode: standalone)').matches;
    if (isPwaMode) {
        page.body?.classList.add('PWA');
    }
}

type PreparationPorts = {
    measure: (stage: string, task: StartupTask) => Promise<unknown>;
    initLocales: StartupTask; commitPanels: StartupTask;
    bindCharacterCardDrop: () => void; initCharacterSearch: () => void; bindMessageEditAutofit: () => void;
    initMessageActions: () => void; bindCharacterControls: () => void; bindAvatarPreview: () => void;
    bindChatActions: () => void; bindHistoryDrop: () => void;
    on: (event: string, handler: (...args: any[]) => void) => void;
    events: { chatChanged: string; chatRenamed: string; chatLoaded: string; messageReceived: string; moreMessagesLoaded: string; userMessageRendered: string };
    currentAvatar: () => string | null; setDraft: (context: { avatarId: string | null; chatId: string }) => void;
    renameDraft: (oldName: string, newName: string, avatarId: string | null) => void;
    syncSession: (replace: boolean) => void; syncChrome: () => void; mountChat: () => void;
    registerBeforeUnload: (handler: () => void) => void; cancelTts: () => void; stopStreaming: () => void;
};

export async function prepareWorkspaceRuntime(ports: PreparationPorts): Promise<void> {
    await ports.measure('initLocales', ports.initLocales);
    await ports.measure('workspacePanels', ports.commitPanels);
    ports.bindCharacterCardDrop();
    ports.initCharacterSearch();
    ports.bindMessageEditAutofit();
    ports.initMessageActions();
    ports.bindCharacterControls();
    ports.bindAvatarPreview();
    ports.bindChatActions();
    ports.bindHistoryDrop();
    // Draft restore must precede subsequent CHAT_CHANGED subscribers.
    ports.on(ports.events.chatChanged, chatId => {
        ports.setDraft({ avatarId: ports.currentAvatar(), chatId });
        ports.syncSession(false);
        ports.syncChrome();
        ports.mountChat();
    });
    ports.on(ports.events.chatRenamed, ({ avatarId, oldFileName, newFileName }) => {
        ports.renameDraft(oldFileName, newFileName, avatarId ?? null);
        ports.syncSession(true);
    });
    const refreshChat = () => { ports.syncChrome(); ports.mountChat(); };
    ports.on(ports.events.chatLoaded, refreshChat);
    ports.on(ports.events.messageReceived, refreshChat);
    ports.on(ports.events.moreMessagesLoaded, refreshChat);
    ports.on(ports.events.userMessageRendered, refreshChat);
    ports.registerBeforeUnload(() => { ports.cancelTts(); ports.stopStreaming(); });
}

type DeferredStartupPorts = {
    fetchVersion: () => Promise<{ agent: string; pkgVersion: string }>;
    setClientVersion: (version: string) => void;
    measure: (stage: string, task: () => Promise<void>) => Promise<unknown>;
    initCoreFeatures: () => Promise<void>;
    notifyCoreFailure: () => Promise<void> | void;
    logError: (message: string, error: unknown) => void;
    requestIdle: (callback: () => void) => void;
    ensureWorldInfo?: () => Promise<unknown>;
};

export function createDeferredWorkspaceStartup(ports: DeferredStartupPorts) {
    let currentVersion = '0.0.0';
    let coreTask: ReturnType<typeof createSingleFlightTask> | null = null;
    const versionTask = createSingleFlightTask(() => ports.measure('deferred.getClientVersion', async () => {
        try {
            const data = await ports.fetchVersion();
            ports.setClientVersion(data.agent);
            currentVersion = data.pkgVersion;
        } catch (error) {
            ports.logError("Couldn't get client version", error);
        }
    }));

    return {
        version: () => currentVersion,
        ensureVersion: () => versionTask.ensure(),
        configure() {
            coreTask = createSingleFlightTask(async () => {
                try {
                    await versionTask.ensure();
                    await ports.measure('deferred.coreFeatureInit', async () => { await ports.initCoreFeatures(); });
                } catch (error) {
                    await ports.notifyCoreFailure();
                    throw error;
                }
            });
        },
        start() {
            void versionTask.ensure().catch((error: unknown) => ports.logError('Deferred client version startup failed.', error));
            if (coreTask) {
                void coreTask.ensure().catch((error: unknown) => ports.logError('Deferred core feature startup failed.', error));
            }
            if (ports.ensureWorldInfo) {
                ports.requestIdle(() => { ports.ensureWorldInfo?.().catch(() => {}); });
            }
        },
    };
}

type WorkspaceStartup = {
    measure: (stage: string, task: StartupTask) => Promise<unknown>;
    mark: (stage: string) => void;
    loadCsrfToken: StartupTask;
    initializeUi: StartupTask;
    initSecrets: StartupTask;
    readSecretState: StartupTask;
    registerCoreModules: StartupTask;
    initPresetManager: StartupTask;
    initSystemMessages: StartupTask;
    loadSettings: StartupTask;
    bindPostSettingsUi: StartupTask;
    loadCharacters: StartupTask;
    initTokenizers: StartupTask;
    hydrateFeatureModules: StartupTask;
    lateFeatureInit: StartupTask;
    emitAppInitialized: StartupTask;
    fixViewport: StartupTask;
};

export async function initializeWorkspace(tasks: WorkspaceStartup) {
    const { measure, mark } = tasks;
    mark('bootstrapWorkspace:start');
    await measure('csrfToken', tasks.loadCsrfToken);
    await measure('bootstrapUi', tasks.initializeUi);
    await measure('initSecrets', tasks.initSecrets);
    await measure('readSecretState', tasks.readSecretState);
    await measure('registerCoreModules', tasks.registerCoreModules);
    await measure('initPresetManager', tasks.initPresetManager);
    await measure('initSystemMessages', tasks.initSystemMessages);
    await tasks.loadSettings();
    await measure('bindPostSettingsUi', tasks.bindPostSettingsUi);
    await measure('getCharacters', tasks.loadCharacters);
    await measure('initTokenizers', tasks.initTokenizers);
    await measure('hydrateFeatureModules', tasks.hydrateFeatureModules);
    await measure('lateFeatureInit', tasks.lateFeatureInit);
    await measure('emitAppInitialized', tasks.emitAppInitialized);
    mark('app:initialized');
    await measure('fixViewport', tasks.fixViewport);
}

type WorkspaceReadyPorts = {
    registerBeforeUnload: (handler: (event: BeforeUnloadEvent) => void) => void;
    shouldWarnBeforeUnload: () => boolean;
    reveal: () => void;
    measure: (stage: string, task: StartupTask) => Promise<unknown>;
    emitAppReady: StartupTask;
    startRealtime: () => void;
    hydrateRoute: () => Promise<unknown>;
    recordReadyTime: () => void;
    mark: (stage: string) => void;
    defer?: (callback: () => void) => void;
    startDeferred: () => void;
};

export async function completeWorkspaceStartup(ports: WorkspaceReadyPorts) {
    ports.registerBeforeUnload(event => {
        if (ports.shouldWarnBeforeUnload()) {
            event.preventDefault();
            event.returnValue = true;
        }
    });
    ports.reveal();
    await ports.measure('emitAppReady', ports.emitAppReady);
    ports.startRealtime();
    await ports.hydrateRoute();
    ports.recordReadyTime();
    ports.mark('app:ready');
    if (ports.defer) ports.defer(ports.startDeferred);
    else queueMicrotask(ports.startDeferred);
}
