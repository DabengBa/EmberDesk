import { projectCharacterLibraryQueryAgainstDeletedAvatars } from './query-helpers.ts';
import { sharedEventSource, type SharedEventSourceLike } from '../shared-event-source.ts';

export function createCharacterListReconciliation(deps: Record<string, any>, removeCharacters: (avatars: string[]) => any) {
    return async function reconcileAfterDelete({ beforeSnapshot, deletedAvatars, deleteContext }: {
        beforeSnapshot: any;
        deletedAvatars: string[];
        deleteContext: any;
    }): Promise<void> {
        removeCharacters(deletedAvatars);
        const reconcileStartedAt = performance.now();
        const reconciled = await deps.reconcileAfterDelete({ beforeSnapshot, deletedAvatars, deleteContext });
        deps.markMetric('characterDeleteReconcileMs', performance.now() - reconcileStartedAt);
        if (!reconciled) {
            const printStartedAt = performance.now();
            await deps.printCharacters(false, { allowDuringCharacterDelete: true });
            deps.markMetric('characterPrintMs', performance.now() - printStartedAt);
        }
    };
}

/** Owns membership publication and refresh serialization for the workspace list. */
export function createCharacterListPublication(deps: Record<string, any>, pendingDeletedCharacterAvatars: Set<string>) {
    function project(queryCharacters: any[]) {
        const projection = projectCharacterLibraryQueryAgainstDeletedAvatars(queryCharacters, Array.from(pendingDeletedCharacterAvatars));
        pendingDeletedCharacterAvatars.clear();
        for (const avatar of projection.pendingDeletedAvatars) pendingDeletedCharacterAvatars.add(avatar);
        return projection.characters;
    }

    function commit(normalizedCharacters: any[]): void {
        if (typeof deps.replaceCharacters === 'function') {
            deps.replaceCharacters(normalizedCharacters);
            return;
        }
        deps.getCharacters().splice(0, deps.getCharacters().length, ...normalizedCharacters);
    }

    async function publish(snapshot: any[]): Promise<any> {
        const characters = deps.getCharacters();
        const normalizedCharacters = project(snapshot);
        normalizedCharacters.forEach(deps.preserveLoadedCharacterChat);
        if (!deps.hasPayloadChanged(characters, normalizedCharacters)) return;
        const previousAvatar = deps.getActiveAvatar();
        if (previousAvatar && !normalizedCharacters.some(character => character.avatar === previousAvatar)) {
            try {
                await deps.prepareChatTransition();
            } catch {
                return false;
            }
            if (deps.getActiveAvatar() !== previousAvatar) return publish(snapshot);
            await deps.warnMissingActive();
            if (deps.getActiveAvatar() !== previousAvatar) return publish(snapshot);
            try {
                await deps.prepareChatTransition();
            } catch {
                return false;
            }
            if (deps.getActiveAvatar() !== previousAvatar) return publish(snapshot);
            return deps.reload();
        }
        commit(normalizedCharacters);
        if (previousAvatar) {
            const newCharacterId = characters.findIndex((x: any) => x.avatar === previousAvatar);
            if (newCharacterId >= 0) {
                deps.setCharacterId(newCharacterId);
                deps.publishSnapshotEvent();
                await deps.selectCharacterById(newCharacterId, { switchMenu: false });
            }
        } else {
            deps.publishSnapshotEvent();
        }
        await deps.printCharacters(false);
    }

    return publish;
}

export function createCharacterListRealtime(deps: Record<string, any>, refresh: (options?: { reportStatus?: boolean; required?: boolean }) => Promise<any>): () => void {
    let source: SharedEventSourceLike | undefined;
    let dirty = false;
    let running = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let reconnect: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    async function refreshRealtime(): Promise<void> {
        if (running || stopped) return;
        running = true;
        try {
            while (dirty && !stopped) {
                dirty = false;
                const ok = await refresh({ reportStatus: true });
                if (ok === null) { dirty = true; break; }
                if (!ok) {
                    dirty = true;
                    retry = setTimeout(() => { retry = undefined; void refreshRealtime(); }, 2000);
                    break;
                }
            }
        } finally {
            running = false;
            if (dirty && !retry && !stopped && !deps.isRealtimeRefreshBlocked()) void refreshRealtime();
        }
    }

    function invalidate(): void {
        dirty = true;
        if (!retry) void refreshRealtime();
    }

    function connect(): void {
        stopped = false;
        const connection = sharedEventSource('/api/characters/events', deps.getAccount(), ['ready', 'invalidate']);
        source = connection;
        connection.addEventListener('ready', invalidate);
        connection.addEventListener('invalidate', invalidate);
        connection.addEventListener('error', () => {
            if (stopped || source !== connection || connection.readyState !== EventSource.CLOSED || reconnect) return;
            connection.close();
            reconnect = setTimeout(() => {
                reconnect = undefined;
                if (!stopped) connect();
            }, 2000);
        });
    }

    const onBulkIdle = () => {
        if (dirty && !retry && !deps.isRealtimeRefreshBlocked()) void refreshRealtime();
    };
    window.addEventListener('character-library-bulk-idle', onBulkIdle);
    function stop(): void {
        stopped = true;
        source?.close();
        clearTimeout(retry);
        clearTimeout(reconnect);
        retry = undefined;
        reconnect = undefined;
    }
    function resume(): void {
        if (!stopped) return;
        connect();
        invalidate();
    }
    const onPageShow = (event: PageTransitionEvent) => { if (event.persisted) resume(); };
    window.addEventListener('pagehide', stop);
    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('freeze', stop);
    document.addEventListener('resume', resume);
    connect();
    invalidate();
    return () => {
        stop();
        window.removeEventListener('character-library-bulk-idle', onBulkIdle);
        window.removeEventListener('pagehide', stop);
        window.removeEventListener('pageshow', onPageShow);
        document.removeEventListener('freeze', stop);
        document.removeEventListener('resume', resume);
    };
}
