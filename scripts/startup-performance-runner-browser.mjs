/* global PerformanceObserver, document */

import { chromium } from '../tests/node_modules/@playwright/test/index.mjs';

export async function captureBrowserProfile(targetUrl, targetScreenshotPath) {
    const browser = await chromium.launch({ headless: true });
    const context = await browser.newContext();
    const page = await context.newPage();
    const consoleMessages = [];
    const pageErrors = [];

    page.on('console', message => {
        consoleMessages.push({
            type: message.type(),
            text: message.text(),
        });
    });
    page.on('pageerror', error => {
        pageErrors.push({
            message: error.message,
        });
    });

    await page.addInitScript(() => {
        const longTasks = [];
        globalThis.__emberDeskLongTasks = longTasks;

        if ('PerformanceObserver' in globalThis) {
            try {
                const observer = new PerformanceObserver((list) => {
                    for (const entry of list.getEntries()) {
                        longTasks.push({
                            startTimeMs: entry.startTime,
                            durationMs: entry.duration,
                        });
                    }
                });

                observer.observe({ type: 'longtask', buffered: true });
            } catch {
                // Long task entries may be unavailable in some browser modes.
            }
        }
    });

    await page.goto(targetUrl, { waitUntil: 'load', timeout: 120000 });

    await waitForStartupStages(page, consoleMessages, pageErrors);

    await page.waitForTimeout(250);
    await page.screenshot({ path: targetScreenshotPath, fullPage: true });

    const payload = await readBrowserPerformance(page);

    await context.close();
    await browser.close();

    return {
        consoleMessages,
        pageErrors,
        navigation: payload.navigation,
        resources: payload.resources.map(resource => ({
            ...resource,
            durationMs: round(resource.durationMs),
        })),
        appStages: normalizeAppStages(payload.appStages),
        appMarks: normalizeAppMarks(payload.appMarks),
        longTasks: normalizeLongTasks(payload.longTasks),
        timings: {
            domContentLoadedMs: round(payload.navigation?.domContentLoadedEventEnd ?? null),
            loadEventEndMs: round(payload.navigation?.loadEventEnd ?? null),
            appReadyMs: round(payload.appReadyAtMs ?? null),
        },
    };
}

function normalizeAppStages(stages) {
    return Array.isArray(stages) ? stages.map(stage => ({
        name: stage.name,
        startTimeMs: normalizeRelativeTime(stage.startTimeMs),
        endTimeMs: normalizeRelativeTime(stage.endTimeMs),
        durationMs: round(stage.durationMs),
        error: stage.error ?? null,
    })) : [];
}

function normalizeAppMarks(marks) {
    return Array.isArray(marks) ? marks.map(mark => ({
        name: mark.name,
        timeMs: normalizeRelativeTime(mark.timeMs),
    })) : [];
}

function normalizeLongTasks(tasks) {
    return Array.isArray(tasks) ? tasks.map(task => ({
        startTimeMs: round(task.startTimeMs),
        durationMs: round(task.durationMs),
    })) : [];
}

function normalizeRelativeTime(value) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        return null;
    }

    return round(value);
}

async function waitForStartupStages(page, consoleMessages, pageErrors) {
    try {
        await page.waitForFunction(() => {
            const profile = globalThis.__emberDeskStartup;
            return profile && typeof profile.appReadyAtMs === 'number';
        }, undefined, { timeout: 120000 });
    } catch (error) {
        const debugState = await page.evaluate(() => ({
            startup: globalThis.__emberDeskStartup ?? null,
            readyState: document.readyState,
            title: document.title,
        }));
        throw new Error([
            `Timed out waiting for APP_READY: ${error.message}`,
            `Console messages: ${JSON.stringify(consoleMessages, null, 2)}`,
            `Page errors: ${JSON.stringify(pageErrors, null, 2)}`,
            `Debug state: ${JSON.stringify(debugState, null, 2)}`,
        ].join('\n'));
    }

    const expectedDeferredStages = await page.evaluate(() => {
        const stageNames = ['deferred.getClientVersion'];
        const extensionsButton = document.getElementById('extensions_details');
        if (extensionsButton && !extensionsButton.classList.contains('disabled')) {
            stageNames.push('deferred.loadExtensionSettings');
        }

        return stageNames;
    });

    try {
        await page.waitForFunction((stageNames) => {
            const stages = globalThis.__emberDeskStartup?.stages ?? [];
            const completedStages = new Set(stages.map(stage => stage.name));
            return stageNames.every(stageName => completedStages.has(stageName));
        }, expectedDeferredStages, { timeout: 10000 });
    } catch {
        // Keep the APP_READY result even if deferred work is still running.
    }
}

async function readBrowserPerformance(page) {
    return await page.evaluate(() => {
        const navigationEntry = performance.getEntriesByType('navigation')[0];
        const resourceEntries = performance.getEntriesByType('resource');
        const profile = globalThis.__emberDeskStartup ?? { stages: [], marks: [] };
        const longTasks = globalThis.__emberDeskLongTasks ?? [];

        const navigation = navigationEntry ? {
            domContentLoadedEventEnd: navigationEntry.domContentLoadedEventEnd,
            loadEventEnd: navigationEntry.loadEventEnd,
            responseStart: navigationEntry.responseStart,
            responseEnd: navigationEntry.responseEnd,
            domInteractive: navigationEntry.domInteractive,
            transferSize: navigationEntry.transferSize,
            encodedBodySize: navigationEntry.encodedBodySize,
            decodedBodySize: navigationEntry.decodedBodySize,
        } : null;

        return {
            navigation,
            resources: resourceEntries.map(entry => ({
                name: entry.name,
                type: entry.initiatorType,
                durationMs: entry.duration,
                transferSize: 'transferSize' in entry ? entry.transferSize : 0,
                encodedBodySize: 'encodedBodySize' in entry ? entry.encodedBodySize : 0,
                decodedBodySize: 'decodedBodySize' in entry ? entry.decodedBodySize : 0,
            })),
            appStages: profile.stages,
            appMarks: profile.marks,
            appReadyAtMs: profile.appReadyAtMs,
            longTasks,
        };
    });
}

export function round(value) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        return null;
    }

    return Math.round(value * 100) / 100;
}
