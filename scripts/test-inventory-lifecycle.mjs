export function classifyTestLifecycle(behaviorSource, source, isolation, resources, hasCleanupHook) {
    const lifecycle = {
        beforeAll: /\bbeforeAll\s*\(/.test(behaviorSource),
        afterAll: /\bafterAll\s*\(/.test(behaviorSource),
        beforeEach: /\bbeforeEach\s*\(/.test(behaviorSource),
        afterEach: /\bafterEach\s*\(/.test(behaviorSource),
        close: /\b(?:server|database|db|connection|browser|worker)\.close\s*\(/.test(behaviorSource)
            || /\bclose\s*\(\s*\)/.test(behaviorSource),
        dispose: /\b(?:dispose|destroy|cleanup|reset)\w*\s*\(/i.test(behaviorSource),
        clearTimer: /\b(?:clearTimeout|clearInterval)\s*\(/.test(behaviorSource),
        terminateWorker: /\b(?:terminate|unref)\s*\(/.test(behaviorSource),
        leakCandidates: [],
    };

    const leakCandidates = [];
    if (isolation.globalSingleton && !hasCleanupHook(source)) {
        leakCandidates.push('global-reset-unverified');
    }
    if (resources.db && !lifecycle.close && !lifecycle.dispose) {
        leakCandidates.push('db-close-unverified');
    }
    if (resources.network && /\b(?:createServer|\.listen)\s*\(/.test(behaviorSource) && !lifecycle.close) {
        leakCandidates.push('server-close-unverified');
    }
    if (resources.worker && !lifecycle.terminateWorker && !lifecycle.close && !lifecycle.dispose) {
        leakCandidates.push('worker-close-unverified');
    }
    if (resources.realTime && /\b(?:setTimeout|setInterval)\s*\(/.test(source) && !lifecycle.clearTimer) {
        leakCandidates.push('timer-clear-unverified');
    }
    lifecycle.leakCandidates = leakCandidates;

    return lifecycle;
}
