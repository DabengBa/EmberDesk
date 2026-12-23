import { createWorkspaceStartupProfile, getWorkspaceStartupProfile, roundStartupTime } from './workspace-startup-profile.ts';
import { deleteCharacter, openWorkspaceShellCharacterLibrary } from './characters/character-lifecycle-service.ts';
import { getPastCharacterChats } from './chat/chat-ops-service.ts';
import { printCharacters, resetCharacterLibraryPanelForPerf, measureCharacterSearchForPerf } from './characters/library-runtime.ts';

interface EmberDeskPerfTrace {
    metrics: Record<string, number>;
}

interface EmberDeskPerfGlobal {
    deleteCharacter: typeof deleteCharacter;
    getPastCharacterChats: typeof getPastCharacterChats;
    measureCharacterSearchForPerf: typeof measureCharacterSearchForPerf;
    openCharacterLibraryForPerf: typeof openWorkspaceShellCharacterLibrary;
    resetCharacterLibraryPanelForPerf: typeof resetCharacterLibraryPanelForPerf;
    printCharacters: typeof printCharacters;
    interactionTrace?: EmberDeskPerfTrace | null;
}

declare global {
    var __emberDeskPerf: EmberDeskPerfGlobal | undefined;
}

export function installWorkspacePerfHooks(): void {
    if (globalThis.location?.pathname === '/' && globalThis.location?.search.includes('emberdesk_perf_hooks=1')) {
        globalThis.__emberDeskPerf = {
            deleteCharacter,
            getPastCharacterChats,
            measureCharacterSearchForPerf,
            openCharacterLibraryForPerf: openWorkspaceShellCharacterLibrary,
            resetCharacterLibraryPanelForPerf,
            printCharacters,
        };
    }
}

function getPerfInteractionTrace(): EmberDeskPerfTrace | null {
    return globalThis.__emberDeskPerf?.interactionTrace ?? null;
}

function markPerfInteractionMetric(name: string, value: unknown): void {
    const trace = getPerfInteractionTrace();
    if (!trace || typeof value !== 'number' || !Number.isFinite(value)) {
        return;
    }

    trace.metrics[name] = Math.round(value * 100) / 100;
}

const startupProfile = getWorkspaceStartupProfile();

const { markStartup, measureStartupStage } = createWorkspaceStartupProfile(startupProfile);

export function markWorkspaceDomainStartup(): void {
    startupProfile.scriptModuleStartMs = roundStartupTime(performance.now());
    markStartup('script:module-start');
}

export {
    markPerfInteractionMetric,
    measureStartupStage,
};
