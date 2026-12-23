import { normalizeWorldInfoEntryPosition } from './world-info-domain.ts';
import { getCharacterBookEntryIds } from '../characters/book-entry-ids.ts';

const WORLD_INFO_LOGIC_AND_ANY = 0;
const WORLD_INFO_POSITION_BEFORE = 0;
const DEFAULT_DEPTH = 4;
const DEFAULT_WEIGHT = 100;
const SYSTEM_ROLE = 0;

function createDefaultWorldInfoEntry() {
    return {
        key: [],
        keysecondary: [],
        comment: '',
        content: '',
        constant: false,
        vectorized: false,
        selective: true,
        selectiveLogic: WORLD_INFO_LOGIC_AND_ANY,
        addMemo: false,
        order: 100,
        position: WORLD_INFO_POSITION_BEFORE,
        disable: false,
        ignoreBudget: false,
        excludeRecursion: false,
        preventRecursion: false,
        matchCharacterDescription: false,
        matchCharacterDepthPrompt: false,
        matchScenario: false,
        matchCreatorNotes: false,
        delayUntilRecursion: 0,
        probability: 100,
        useProbability: true,
        depth: DEFAULT_DEPTH,
        outletName: '',
        group: '',
        groupOverride: false,
        groupWeight: DEFAULT_WEIGHT,
        scanDepth: null,
        caseSensitive: null,
        matchWholeWords: null,
        useGroupScoring: null,
        automationId: '',
        role: SYSTEM_ROLE,
        sticky: null,
        cooldown: null,
        delay: null,
        triggers: [],
    };
}

export function convertAgnaiMemoryBook(inputObj: any) {
    const outputObj: { entries: Record<string, any> } = { entries: {} };

    inputObj.entries.forEach((entry: any, index: any) => {
        outputObj.entries[index] = {
            ...createDefaultWorldInfoEntry(),
            uid: index,
            key: entry.keywords,
            comment: entry.name,
            content: entry.entry,
            selective: false,
            order: entry.weight,
            disable: !entry.enabled,
            addMemo: !!entry.name,
            delayUntilRecursion: false,
            displayIndex: index,
        };
    });

    return outputObj;
}

export function convertRisuLorebook(inputObj: any) {
    const outputObj: { entries: Record<string, any> } = { entries: {} };

    inputObj.data.forEach((entry: any, index: any) => {
        outputObj.entries[index] = {
            ...createDefaultWorldInfoEntry(),
            uid: index,
            key: entry.key.split(',').map((x: any) => x.trim()),
            keysecondary: entry.secondkey ? entry.secondkey.split(',').map((x: any) => x.trim()) : [],
            comment: entry.comment,
            content: entry.content,
            constant: entry.alwaysActive,
            selective: entry.selective,
            order: entry.insertorder,
            addMemo: true,
            delayUntilRecursion: false,
            displayIndex: index,
            probability: entry.activationPercent ?? 100,
            useProbability: entry.activationPercent ?? true,
        };
    });

    return outputObj;
}

export function convertNovelLorebook(inputObj: any) {
    const outputObj: { entries: Record<string, any> } = {
        entries: {},
    };

    inputObj.entries.forEach((entry: any, index: any) => {
        const displayName = entry.displayName;
        const addMemo = displayName !== undefined && displayName.trim() !== '';

        outputObj.entries[index] = {
            ...createDefaultWorldInfoEntry(),
            uid: index,
            key: entry.keys,
            comment: displayName || '',
            content: entry.text,
            selective: false,
            order: entry.contextConfig?.budgetPriority ?? 0,
            disable: !entry.enabled,
            addMemo,
            delayUntilRecursion: false,
            displayIndex: index,
        };
    });

    return outputObj;
}

export function convertCharacterBook(characterBook: any) {
    const result: { entries: Record<string, any>; originalData: any } = { entries: {}, originalData: characterBook };
    const entryIds = getCharacterBookEntryIds(characterBook.entries);
    characterBook.entries.forEach((entry: any, index: any) => {
        const uid = entryIds[index];

        result.entries[uid] = {
            ...createDefaultWorldInfoEntry(),
            uid: uid,
            key: entry.keys,
            keysecondary: entry.secondary_keys || [],
            comment: entry.comment || '',
            content: entry.content,
            constant: entry.constant || false,
            selective: entry.selective || false,
            order: entry.insertion_order,
            position: normalizeWorldInfoEntryPosition(entry.extensions?.position),
            excludeRecursion: entry.extensions?.exclude_recursion ?? false,
            preventRecursion: entry.extensions?.prevent_recursion ?? false,
            delayUntilRecursion: entry.extensions?.delay_until_recursion ?? false,
            disable: !entry.enabled,
            addMemo: !!entry.comment,
            displayIndex: entry.extensions?.display_index ?? index,
            probability: entry.extensions?.probability ?? 100,
            useProbability: entry.extensions?.useProbability ?? true,
            depth: entry.extensions?.depth ?? DEFAULT_DEPTH,
            selectiveLogic: entry.extensions?.selectiveLogic ?? WORLD_INFO_LOGIC_AND_ANY,
            outletName: entry.extensions?.outlet_name ?? '',
            group: entry.extensions?.group ?? '',
            groupOverride: entry.extensions?.group_override ?? false,
            groupWeight: entry.extensions?.group_weight ?? DEFAULT_WEIGHT,
            scanDepth: entry.extensions?.scan_depth ?? null,
            caseSensitive: entry.extensions?.case_sensitive ?? null,
            matchWholeWords: entry.extensions?.match_whole_words ?? null,
            useGroupScoring: entry.extensions?.use_group_scoring ?? null,
            automationId: entry.extensions?.automation_id ?? '',
            role: entry.extensions?.role ?? SYSTEM_ROLE,
            vectorized: entry.extensions?.vectorized ?? false,
            sticky: entry.extensions?.sticky ?? null,
            cooldown: entry.extensions?.cooldown ?? null,
            delay: entry.extensions?.delay ?? null,
            matchCharacterDescription: entry.extensions?.match_character_description ?? false,
            matchCharacterDepthPrompt: entry.extensions?.match_character_depth_prompt ?? false,
            matchScenario: entry.extensions?.match_scenario ?? false,
            matchCreatorNotes: entry.extensions?.match_creator_notes ?? false,
            extensions: entry.extensions ?? {},
            triggers: entry.extensions?.triggers || [],
            ignoreBudget: entry.extensions?.ignore_budget ?? false,
        };
    });

    return result;
}
