import { translate } from '../i18n/runtime.ts';
import { WORLD_INFO_POSITION } from '../constants.ts';

const DEFAULT_DEPTH = 4;
const DEFAULT_WEIGHT = 100;

const WORLD_INFO_LOGIC = {
    AND_ANY: 0,
    NOT_ALL: 1,
    NOT_ANY: 2,
    AND_ALL: 3,
};

function normalizeWorldInfoEntryPosition(position: any) {
    switch (Number(position)) {
        case WORLD_INFO_POSITION.EMTop:
        case WORLD_INFO_POSITION.EMBottom:
        case WORLD_INFO_POSITION.atDepth:
        case WORLD_INFO_POSITION.outlet:
            return Number(position);
        default:
            return WORLD_INFO_POSITION.before;
    }
}

function getWorldInfoWorkbenchPositionLabel(entry: any) {
    if (!entry || typeof entry !== 'object') {
        return '';
    }

    switch (normalizeWorldInfoEntryPosition(entry.position)) {
        case WORLD_INFO_POSITION.before:
            return translate('World book');
        case WORLD_INFO_POSITION.EMTop: return translate('Example messages top');
        case WORLD_INFO_POSITION.EMBottom: return translate('Example messages bottom');
        case WORLD_INFO_POSITION.atDepth: return translate('At depth ${0}').replace('${0}', String(entry.depth ?? DEFAULT_DEPTH));
        case WORLD_INFO_POSITION.outlet: return entry.outletName
            ? translate('Outlet: ${0}').replace('${0}', String(entry.outletName))
            : translate('Outlet');
        default: return translate('Unknown position');
    }
}

function buildWorldInfoWorkbenchEntrySummary(entry: any) {
    const keys = Array.isArray(entry?.key) ? entry.key.filter(Boolean) : [];
    const title = String(entry?.comment || '').trim() || keys.join(', ') || translate('Entry ${0}').replace('${0}', String(entry?.uid ?? ''));
    const constant = Boolean(entry?.constant);
    return {
        uid: String(entry?.uid ?? ''),
        title,
        disabled: Boolean(entry?.disable),
        constant,
        keywordsSummary: constant ? 'Constant' : (keys.join(', ') || 'No keywords'),
        positionLabel: getWorldInfoWorkbenchPositionLabel(entry),
        order: Number(entry?.order ?? 0),
        hasSecondaryKeys: Array.isArray(entry?.keysecondary) && entry.keysecondary.length > 0,
        probability: Number(entry?.probability ?? 100),
        useProbability: entry?.useProbability !== false,
        group: String(entry?.group || ''),
        sticky: entry?.sticky ?? null,
        cooldown: entry?.cooldown ?? null,
        delay: entry?.delay ?? null,
    };
}

function buildWorldInfoWorkbenchEntryDetail(entry: any) {
    if (!entry || typeof entry !== 'object') {
        return null;
    }

    return {
        uid: String(entry.uid ?? ''),
        comment: String(entry.comment ?? ''),
        content: String(entry.content ?? ''),
        key: Array.isArray(entry.key) ? [...entry.key] : [],
        keysecondary: Array.isArray(entry.keysecondary) ? [...entry.keysecondary] : [],
        constant: Boolean(entry.constant),
        selective: entry.selective !== false,
        selectiveLogic: Number(entry.selectiveLogic ?? WORLD_INFO_LOGIC.AND_ANY),
        disable: Boolean(entry.disable),
        order: Number(entry.order ?? 100),
        position: normalizeWorldInfoEntryPosition(entry.position),
        role: Number(entry.role ?? 0),
        depth: Number(entry.depth ?? DEFAULT_DEPTH),
        probability: Number(entry.probability ?? 100),
        useProbability: entry.useProbability !== false,
        ignoreBudget: Boolean(entry.ignoreBudget),
        excludeRecursion: Boolean(entry.excludeRecursion),
        preventRecursion: Boolean(entry.preventRecursion),
        delayUntilRecursion: Number(entry.delayUntilRecursion ?? 0),
        sticky: entry.sticky ?? null,
        cooldown: entry.cooldown ?? null,
        delay: entry.delay ?? null,
        group: String(entry.group ?? ''),
        groupOverride: Boolean(entry.groupOverride),
        groupWeight: Number(entry.groupWeight ?? DEFAULT_WEIGHT),
        scanDepth: entry.scanDepth ?? null,
        caseSensitive: entry.caseSensitive ?? null,
        matchWholeWords: entry.matchWholeWords ?? null,
        useGroupScoring: entry.useGroupScoring ?? null,
        automationId: String(entry.automationId ?? ''),
        outletName: String(entry.outletName ?? ''),
        matchCharacterDescription: Boolean(entry.matchCharacterDescription),
        matchCharacterDepthPrompt: Boolean(entry.matchCharacterDepthPrompt),
        matchScenario: Boolean(entry.matchScenario),
        matchCreatorNotes: Boolean(entry.matchCreatorNotes),
        characterFilterNames: Array.isArray(entry.characterFilterNames) ? [...entry.characterFilterNames] : [],
        characterFilterTags: Array.isArray(entry.characterFilterTags) ? [...entry.characterFilterTags] : [],
        characterFilterExclude: Boolean(entry.characterFilterExclude),
        triggers: Array.isArray(entry.triggers) ? [...entry.triggers] : [],
        // Compatibility-only: not rendered as a capability in the workbench UI.
        vectorized: Boolean(entry.vectorized),
        positionLabel: getWorldInfoWorkbenchPositionLabel(entry),
    };
}

export {
    normalizeWorldInfoEntryPosition,
    getWorldInfoWorkbenchPositionLabel,
    buildWorldInfoWorkbenchEntrySummary,
    buildWorldInfoWorkbenchEntryDetail,
};
