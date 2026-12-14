import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { chromium } from '../tests/node_modules/@playwright/test/index.mjs';
import { createStreamMarker } from './interaction-performance-fixture.mjs';
import { validateInteractionPath } from '../src/interaction-performance-report.ts';
import { markChatStatsDirty, invokeScenarioRequest, invokeDeleteRefreshScenario } from './interaction-performance-runner-requests.mjs';
import { collectVariantWarnings, collectCharacterLibraryWarnings, collectMainChatWarnings, normalizeSample } from './interaction-performance-runner-samples.mjs';

export async function captureScenarioMeasurements({ scenarioName, variant, url, screenshotRoot, measuredRepeats, targetAvatar, profile }) {
    const browser = await chromium.launch({ headless: true });
    const context = await browser.newContext();
    const page = await context.newPage();
    const consoleMessages = [];
    const pageErrors = [];

    attachPageDiagnostics(page, { consoleMessages, pageErrors });

    const samples = [];
    let payloadReference = null;
    let warnings = [];

    if (!targetAvatar) {
        throw new Error(`Scenario ${scenarioName} could not find any characters to measure.`);
    }

    if (isCharacterLibraryScenario(scenarioName) || isMainChatScenario(scenarioName)) {
        await page.goto(toAppUrl(url), { waitUntil: 'load', timeout: 120000 });
        await waitForAppReady(page, targetAvatar);
        await page.waitForTimeout(250);

        const scenarioScript = isCharacterLibraryScenario(scenarioName) ? 'library' : 'chat';
        await page.addScriptTag({
            path: fileURLToPath(new URL(`./interaction-performance-runner-${scenarioScript}.js`, import.meta.url)),
        });
        if (isCharacterLibraryScenario(scenarioName)) {
            for (let index = 0; index < measuredRepeats; index++) {
                const sample = await page.evaluate(name => globalThis.measureLibrary(name), scenarioName);
                warnings = collectCharacterLibraryWarnings(warnings, scenarioName, variant, sample);
                payloadReference = payloadReference ?? sample.payload;
                samples.push(normalizeSample(scenarioName, variant, sample, index + 1, measuredRepeats));
            }
        } else {
            for (let index = 0; index < measuredRepeats; index++) {
                const sample = await page.evaluate(options => globalThis.measureChat(options), {
                    targetScenario: scenarioName, targetAvatar, targetProfile: profile, streamMarker: createStreamMarker(index + 1),
                });
                warnings = collectMainChatWarnings(warnings, scenarioName, variant, sample);
                payloadReference = payloadReference ?? sample.payload;
                samples.push(normalizeSample(scenarioName, variant, sample, index + 1, measuredRepeats));
            }
        }
    } else {
        await page.goto(url, { waitUntil: 'load', timeout: 120000 });
        await page.waitForTimeout(100);
    }

    const csrfToken = isCharacterLibraryScenario(scenarioName) || isMainChatScenario(scenarioName) ? null : await getCsrfToken(page);

    ({ warnings, payloadReference } = await captureRouteScenario({
        page, context, consoleMessages, pageErrors, url, targetAvatar, scenarioName,
        variant, measuredRepeats, samples, warnings, payloadReference, csrfToken,
    }));

    const screenshotPath = path.join(
        screenshotRoot,
        `${scenarioName}-${variant}.png`,
    );
    await page.screenshot({ path: screenshotPath, fullPage: true });

    await context.close();
    await browser.close();

    const finalWarnings = [
        ...warnings,
        ...pageErrors.map(error => `[${scenarioName}] ${variant}: page error: ${error.message}`),
        ...consoleMessages
            .filter(message => message.type === 'error' && !isIgnoredPerformanceConsoleError(message))
            .map(message => {
                const location = message.location ? ` (${message.location})` : '';
                return `[${scenarioName}] ${variant}: console error: ${message.text}${location}`;
            }),
    ];

    return {
        scenarioName,
        variant,
        valid: finalWarnings.length === 0,
        warnings: finalWarnings,
        payloadReference,
        payloadPath: screenshotPath,
        samples,
    };
}

async function captureRouteScenario({
    page, context, consoleMessages, pageErrors, url, targetAvatar, scenarioName,
    variant, measuredRepeats, samples, warnings, payloadReference, csrfToken,
}) {
    if (isMainChatScenario(scenarioName)) {
        // Main-chat browser scenarios are handled on the app page above.
    } else if (scenarioName === 'characters_all_first_build') {
        const sample = await invokeScenarioRequest(page, csrfToken, scenarioName, targetAvatar);
        const pathCheck = validateInteractionPath(scenarioName, variant, sample.path);
        warnings = collectVariantWarnings(warnings, pathCheck, sample);
        payloadReference = sample.payload;
        samples.push(normalizeSample(scenarioName, variant, sample, 1, 1));
    } else if (scenarioName === 'characters_all_warm_repeat' || scenarioName === 'characters_get_warm_repeat') {
        await invokeScenarioRequest(page, csrfToken, scenarioName, targetAvatar);
        for (let index = 0; index < measuredRepeats; index++) {
            const sample = await invokeScenarioRequest(page, csrfToken, scenarioName, targetAvatar);
            const pathCheck = validateInteractionPath(scenarioName, variant, sample.path);
            warnings = collectVariantWarnings(warnings, pathCheck, sample);
            payloadReference = payloadReference ?? sample.payload;
            samples.push(normalizeSample(scenarioName, variant, sample, index + 1, measuredRepeats));
        }
    } else if (scenarioName === 'characters_all_after_chat_dirty') {
        await invokeScenarioRequest(page, csrfToken, 'characters_all_warm_repeat', targetAvatar);
        await markChatStatsDirty(page, csrfToken, targetAvatar);
        const sample = await invokeScenarioRequest(page, csrfToken, scenarioName, targetAvatar);
        const pathCheck = validateInteractionPath(scenarioName, variant, sample.path);
        warnings = collectVariantWarnings(warnings, pathCheck, sample);
        payloadReference = sample.payload;
        samples.push(normalizeSample(scenarioName, variant, sample, 1, 1));
    } else if (scenarioName === 'character_delete_refresh_ui') {
        const appPage = await context.newPage();
        attachPageDiagnostics(appPage, { consoleMessages, pageErrors });
        await appPage.goto(url.replace('/perf-harness.html', '/?emberdesk_perf_hooks=1'), { waitUntil: 'load', timeout: 120000 });
        await waitForAppReady(appPage, targetAvatar);
        await appPage.waitForTimeout(250);

        const sample = await invokeDeleteRefreshScenario(appPage, targetAvatar);
        payloadReference = sample.payload;
        samples.push(normalizeSample(scenarioName, variant, sample, 1, 1));

        await appPage.close();
    } else {
        if (!isCharacterLibraryScenario(scenarioName)) {
            throw new Error(`Unsupported scenario: ${scenarioName}`);
        }
    }

    return { warnings, payloadReference };
}

function attachPageDiagnostics(page, { consoleMessages, pageErrors }) {
    page.on('console', message => {
        const location = message.location();
        consoleMessages.push({
            type: message.type(),
            text: message.text(),
            location: location?.url ? `${location.url}:${location.lineNumber}:${location.columnNumber}` : null,
        });
    });
    page.on('pageerror', error => {
        pageErrors.push({
            message: error.message,
        });
    });
}

function isIgnoredPerformanceConsoleError(message) {
    const location = message.location ?? '';
    const text = message.text ?? '';
    const isSeedPersonaThumbnail404 = text.includes('Failed to load resource')
        && location.includes('/thumbnail?type=persona&file=user-default.png');
    const isTokenizerCountProbeFailure = text.includes('Failed to load resource')
        && location.includes('/api/tokenizers/openai/count?model=');

    return isSeedPersonaThumbnail404 || isTokenizerCountProbeFailure;
}

function isCharacterLibraryScenario(scenarioName) {
    return scenarioName.startsWith('character_library_');
}

function isMainChatScenario(scenarioName) {
    return scenarioName.startsWith('main_chat_');
}

function toAppUrl(harnessUrl) {
    return harnessUrl.replace('/perf-harness.html', '/?emberdesk_perf_hooks=1');
}

async function waitForAppReady(page, targetAvatar) {
    await page.waitForFunction(
        () => globalThis.__emberDeskStartup?.marks?.some(mark => mark?.name === 'app:ready'),
        undefined,
        { timeout: 120000 },
    );
    await page.waitForFunction(
        async avatar => (await import('/scripts/st-context.js')).getContext().characters.some(item => item?.avatar === avatar),
        targetAvatar,
        { timeout: 120000 },
    );
}

async function getCsrfToken(page) {
    return await page.evaluate(async () => {
        const response = await fetch('/csrf-token', { credentials: 'same-origin' });
        const data = await response.json();
        return data.token;
    });
}
