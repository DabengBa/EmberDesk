import { createWorkspaceStartupProfile, getWorkspaceStartupProfile, roundStartupTime } from '/react/login/workspace/startup-profile.js';
import { deleteCharacter, openWorkspaceShellCharacterLibrary } from './characters/character-lifecycle-service.js';
import { getPastCharacterChats } from './chat/chat-ops-service.js';
import { printCharacters, resetCharacterLibraryPanelForPerf, measureCharacterSearchForPerf } from './characters/library-runtime.js';

export function installWorkspacePerfHooks() {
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

function getPerfInteractionTrace() {
    return globalThis.__emberDeskPerf?.interactionTrace ?? null;
}

function markPerfInteractionMetric(name, value) {
    const trace = getPerfInteractionTrace();
    if (!trace || typeof value !== 'number' || !Number.isFinite(value)) {
        return;
    }

    trace.metrics[name] = Math.round(value * 100) / 100;
}

const startupProfile = getWorkspaceStartupProfile();

const { markStartup, measureStartupStage } = createWorkspaceStartupProfile(startupProfile);

export function markWorkspaceDomainStartup() {
    startupProfile.scriptModuleStartMs = roundStartupTime(performance.now());
    markStartup('script:module-start');
}

export {
    markPerfInteractionMetric,
    measureStartupStage,
};
