export function buildInventoryReportData({
    classifiedFiles,
    fileTimings,
    allTests,
    failures,
    phases,
    jestReport,
    playwrightReport,
    wallMs,
    resourceKeys,
    testLayers,
}) {
    const resourceCounts = Object.fromEntries(resourceKeys.map(key => [
        key,
        classifiedFiles.filter(file => file.metadata.resources[key]).length,
    ]));
    const isolationKeys = ['globalSingleton', 'processEnvironment', 'sharedTempDirectory'];
    const isolationCounts = Object.fromEntries(isolationKeys.map(key => [
        key,
        classifiedFiles.filter(file => file.metadata.isolation[key]).length,
    ]));
    const isolationFiles = Object.fromEntries(isolationKeys.map(key => [
        key,
        classifiedFiles
            .filter(file => file.metadata.isolation[key])
            .map(file => file.relativePath),
    ]));
    const layers = Object.fromEntries(testLayers.map(layer => [
        layer,
        classifiedFiles.filter(file => file.metadata.layer === layer).length,
    ]));
    const lifecycleCandidates = classifiedFiles
        .filter(file => file.metadata.lifecycle.leakCandidates.length > 0)
        .map(file => ({
            file: file.relativePath,
            candidates: file.metadata.lifecycle.leakCandidates,
        }));
    const completedFileEnds = fileTimings
        .map(file => file.ms)
        .filter(Number.isFinite);
    const discoveredE2eFiles = classifiedFiles.filter(file => file.metadata.runner === 'playwright').length;
    const jestFiles = jestReport?.numTotalTestSuites
        ?? classifiedFiles.length - discoveredE2eFiles;
    const executedJestTests = jestReport?.numTotalTests ?? allTests.length;
    const discoveredPlaywrightTests = playwrightReport?.tests ?? 0;
    const discoveredPlaywrightFiles = playwrightReport?.testFiles ?? discoveredE2eFiles;
    const hasRuntimeReport = jestReport !== null || playwrightReport !== null;
    const reportWallMs = Number.isFinite(wallMs)
        ? wallMs
        : Number.isFinite(jestReport?.startTime) && completedFileEnds.length > 0
            ? Math.max(...jestReport.testResults.map(result => result.endTime)) - jestReport.startTime
            : null;

    return {
        generatedAt: new Date().toISOString(),
        summary: {
            testFiles: hasRuntimeReport
                ? jestFiles + discoveredPlaywrightFiles
                : classifiedFiles.length,
            tests: hasRuntimeReport
                ? executedJestTests + discoveredPlaywrightTests
                : allTests.length,
            failures: jestReport?.numFailedTests ?? failures.length,
            failedFiles: jestReport?.numFailedTestSuites ?? fileTimings.filter(file => file.status === 'failed').length,
            passedFiles: jestReport?.numPassedTestSuites ?? fileTimings.filter(file => file.status === 'passed').length,
            wallMs: reportWallMs,
            executedJestFiles: jestFiles,
            executedJestTests,
            discoveredPlaywrightFiles,
            discoveredPlaywrightTests: playwrightReport?.tests ?? null,
            playwrightFailures: playwrightReport?.failures ?? null,
            playwrightExecution: playwrightReport?.executed ?? false,
        },
        layers,
        resources: resourceCounts,
        isolation: isolationCounts,
        isolationFiles,
        phases,
        slowestFiles: [...fileTimings]
            .filter(file => Number.isFinite(file.ms))
            .sort((left, right) => right.ms - left.ms)
            .slice(0, 10),
        slowestTests: [...allTests]
            .filter(test => Number.isFinite(test.ms))
            .sort((left, right) => right.ms - left.ms)
            .slice(0, 10),
        failures,
        lifecycleCandidates,
        files: classifiedFiles.map(file => ({
            file: file.relativePath,
            runner: file.metadata.runner,
            layer: file.metadata.layer,
            resources: file.metadata.resources,
            isolation: file.metadata.isolation,
            lifecycle: file.metadata.lifecycle,
            timing: fileTimings.find(timing => timing.file === file.relativePath),
        })),
    };
}
