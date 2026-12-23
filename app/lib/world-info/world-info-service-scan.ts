/**
 * Pure helpers for one World Info scan evaluation. Every cancellation and
 * logging hook is supplied by the caller so the service keeps full control
 * of async ordering.
 */

import { DEFAULT_DEPTH, sortFn, world_info_position } from './world-info-state.ts';

const emptyResult = () => ({ worldInfoBefore: '', worldInfoAfter: '', WIDepthEntries: [], outletEntries: {}, allActivatedEntries: new Set() });

function createEntryLogger(entry: any) {
    let headerLogged = false;
    return (...args: any[]) => {
        if (!headerLogged) {
            console.debug(`[WI] Entry ${entry.uid}`, `from '${entry.world}' processing`, entry);
            headerLogged = true;
        }
        console.debug(`[WI] Entry ${entry.uid}`, ...args);
    };
}

/**
 * Decide whether a single entry should activate in the current scan pass.
 * `activatedNow` is mutated by this function; all shell access is injected.
 * Returns true once the entry has been handled (skipped or activated).
 */
export function scanEntry(entry: any, deps: any) {
    const { buffer, context, globalScanData, activatedNow, failedProbabilityChecks, allActivatedEntries, shell } = deps;
    const log = createEntryLogger(entry);
    if (scanEntryIsSkipped({ entry, log, globalScanData, failedProbabilityChecks, allActivatedEntries })) return true;
    if (scanEntryIsFilteredOut({ entry, log, context, shell })) return true;
    if (scanEntryIsImmediatelyActivated({ entry, log, buffer, activatedNow })) return true;
    scanEntryMatchesKeywords({ entry, log, buffer, shell, activatedNow });
    return true;
}

function scanEntryIsSkipped({ entry, log, globalScanData, failedProbabilityChecks, allActivatedEntries }: Record<string, any>) {
    // Already processed, considered and then skipped entries should still be skipped
    if (failedProbabilityChecks.has(entry) || allActivatedEntries.has(`${entry.world}.${entry.uid}`)) {
        return true;
    }
    if (entry.disable == true) {
        log('disabled');
        return true;
    }

    // Check for generation type trigger filter. Retired trigger values
    // are ignored, so an entry that only targeted them matches all types.
    const triggers = Array.isArray(entry.triggers)
        ? entry.triggers.filter((value: any) => value === 'all' || value === 'normal')
        : [];
    if (triggers.length > 0) {
        const isTriggered = triggers.includes('all') || triggers.includes(globalScanData.trigger);
        if (!isTriggered) {
            log(`skipped by generation type trigger filter (${globalScanData.trigger} ∉ ${entry.triggers})`);
            return true;
        }
    }
    return false;
}

function scanEntryIsFilteredOut({ entry, log, context, shell }: Record<string, any>) {
    if (entry.characterFilter && entry.characterFilter?.names?.length > 0) {
        const nameIncluded = entry.characterFilter.names.includes(shell.getCharaFilename());
        const filtered = entry.characterFilter.isExclude ? nameIncluded : !nameIncluded;
        if (filtered) {
            log('filtered out by character');
            return true;
        }
    }

    if (entry.characterFilter && entry.characterFilter?.tags?.length > 0) {
        const tagKey = shell.getTagKeyForEntity(shell.getCurrentShellCharacterId());
        if (tagKey) {
            const tagMapEntry = context.tagMap[tagKey] ?? [];
            if (Array.isArray(tagMapEntry)) {
                // If tag map intersects with the tag exclusion list, skip
                const includesTag = tagMapEntry.some((tag) => entry.characterFilter.tags.includes(tag));
                const filtered = entry.characterFilter.isExclude ? includesTag : !includesTag;
                if (filtered) {
                    log('filtered out by tag');
                    return true;
                }
            }
        }
    }
    return false;
}

function scanEntryIsImmediatelyActivated({ entry, log, buffer, activatedNow }: Record<string, any>) {
    if (entry.decorators.includes('@@activate')) {
        log('activated by @@activate decorator');
        activatedNow.add(entry);
        return true;
    }
    if (entry.decorators.includes('@@dont_activate')) {
        log('suppressed by @@dont_activate decorator');
        return true;
    }
    if (buffer.getExternallyActivated(entry)) {
        log('externally activated');
        activatedNow.add(buffer.getExternallyActivated(entry));
        return true;
    }
    if (entry.constant) {
        log('activated because of constant');
        activatedNow.add(entry);
        return true;
    }
    if (!Array.isArray(entry.key) || !entry.key.length) {
        log('has no keys defined, skipped');
        return true;
    }
    return false;
}

function scanEntryMatchesKeywords({ entry, log, buffer, shell, activatedNow }: Record<string, any>) {
    // Cache the text to scan before the loop, it won't change its content
    const textToScan = buffer.get(entry);
    const primaryKeyMatch = entry.key.find((key: any) => {
        const substituted = shell.substituteParams(key);
        return substituted && buffer.matchKeys(textToScan, substituted.trim(), entry);
    });
    if (!primaryKeyMatch) {
        // Don't write logs for simple no-matches
        return;
    }

    // Secondary keywords (keysecondary/selective/selectiveLogic) are
    // retired: a primary-key match activates the entry directly. The
    // stored fields remain lossless round-trip compatibility data.
    log('activated by primary key match', primaryKeyMatch);
    activatedNow.add(entry);
}

/** Build final prompt buckets from the activated-entry map. */
export function buildWorldInfoPromptBuckets(activatedEntries: any, deps: any) {
    const WIBeforeEntries: any[] = [];
    const WIAfterEntries: any[] = [];
    const WIDepthEntries: any[] = [];

    // Appends from insertion order 999 to 1. Use unshift for this purpose
    [...activatedEntries.values()].sort(sortFn).forEach((entry) => {
        // Coerce raw/string positions at the generation boundary so imported or
        // script-written values can't silently drop. Unknown values fall back
        // to the top of the merged World Info block.
        const positionNumber = Number(entry.position);
        const position = Number.isInteger(positionNumber) ? positionNumber : world_info_position.before;
        const regexDepth = position === world_info_position.atDepth ? (entry.depth ?? DEFAULT_DEPTH) : null;
        const content = deps.getRegexedString(entry.content, deps.regexPlacement.WORLD_INFO, { depth: regexDepth, isMarkdown: false, isPrompt: true });

        if (!content) {
            console.debug(`[WI] Entry ${entry.uid}`, 'skipped adding to prompt due to empty content', entry);
            return;
        }

        switch (position) {
            // Author's-Note, Example-Message and Outlet positions are retired;
            // they fold into the merged World Info block (top entries first,
            // bottom entries last).
            case world_info_position.ANTop:
            case world_info_position.EMTop:
            case world_info_position.outlet:
            case world_info_position.before:
                WIBeforeEntries.unshift(content);
                break;
            case world_info_position.ANBottom:
            case world_info_position.EMBottom:
            case world_info_position.after:
                WIAfterEntries.unshift(content);
                break;
            case world_info_position.atDepth: {
                const existingDepthIndex = WIDepthEntries.findIndex((e) => e.depth === (entry.depth ?? DEFAULT_DEPTH) && e.role === (entry.role ?? deps.extensionPromptRoles.SYSTEM));
                if (existingDepthIndex !== -1) {
                    WIDepthEntries[existingDepthIndex].entries.unshift(content);
                } else {
                    WIDepthEntries.push({
                        depth: entry.depth,
                        entries: [content],
                        role: entry.role ?? deps.extensionPromptRoles.SYSTEM,
                    });
                }
                break;
            }
            default:
                console.warn(`[WI] Entry ${entry.uid} has unknown position ${entry.position}; folding into the merged World Info block.`, entry);
                WIBeforeEntries.unshift(content);
                break;
        }
    });

    return {
        worldInfoBefore: WIBeforeEntries.length ? WIBeforeEntries.join('\n') : '',
        worldInfoAfter: WIAfterEntries.length ? WIAfterEntries.join('\n') : '',
        WIDepthEntries,
    };
}

export { emptyResult };

/**
 * Resolve probability checks for the entries that matched in one pass.
 * `failedProbabilityChecks` and `allActivatedEntries` are mutated in place.
 */
export async function runProbabilityChecks(newEntries: any, allActivatedEntries: any, failedProbabilityChecks: any, deps: any) {
    console.debug('[WI] --- PROBABILITY CHECKS ---');
    if (!newEntries.length) console.debug('[WI] No probability checks to do');

    for (const entry of newEntries) {
        const verifyProbability = () => {
            // If we don't need to roll, it's always true
            if (!entry.useProbability || entry.probability === 100) {
                console.debug(`WI entry ${entry.uid} does not use probability`);
                return true;
            }

            const rollValue = Math.random() * 100;
            if (rollValue <= entry.probability) {
                console.debug(`WI entry ${entry.uid} passed probability check of ${entry.probability}%`);
                return true;
            }

            failedProbabilityChecks.add(entry);
            return false;
        };

        if (!verifyProbability()) {
            console.debug(`WI entry ${entry.uid} failed probability check, removing from activated entries`, entry);
            continue;
        }

        // Substitute macros inline, for both this checking and also future processing
        entry.content = deps.substituteParams(entry.content);
        allActivatedEntries.set(`${entry.world}.${entry.uid}`, entry);
        console.debug(`[WI] Entry ${entry.uid} activation successful, adding to prompt`, entry);
    }
}

/** Log the outcome of one scan pass. */
export function logScanResult(count: any, newEntries: any, successfulNewEntries: any, allActivatedEntries: any) {
    console.debug(`[WI] --- LOOP #${count} RESULT ---`);
    if (!newEntries.length) {
        console.debug('[WI] No new entries activated.');
    } else if (!successfulNewEntries.length) {
        console.debug('[WI] Probability checks failed for all activated entries. No new entries activated.');
    } else {
        console.debug(`[WI] Successfully activated ${successfulNewEntries.length} new entries to prompt. ${allActivatedEntries.size} total entries activated.`, successfulNewEntries);
    }
}

/** Build the WORLDINFO_SCAN_DONE event arguments. */
export function createScanEventArgs({ curScanState, scanState, count, newEntries, successfulNewEntries, allActivatedEntries, sortedEntries }: Record<string, any>) {
    return {
        state: { current: curScanState, next: scanState, loopCount: count },
        new: { all: newEntries, successful: successfulNewEntries },
        activated: { entries: allActivatedEntries },
        sortedEntries,
    };
}
