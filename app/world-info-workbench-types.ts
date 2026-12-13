import type { WorldInfoSelectorRuntime } from './components/panels/world-info-selector-types';

export interface WorldInfoReactWorldOption {
    value: string;
    label: string;
    selected?: boolean;
}

export interface WorldInfoReactSortOption {
    value: string;
    label: string;
    hidden?: boolean;
}

export interface WorldInfoReactEntrySummary {
    uid: string;
    title: string;
    disabled?: boolean;
    constant?: boolean;
    keywordsSummary?: string;
    positionLabel?: string;
    order?: number;
    hasSecondaryKeys?: boolean;
    probability?: number;
    useProbability?: boolean;
    group?: string;
    sticky?: number | null;
    cooldown?: number | null;
    delay?: number | null;
}

export interface WorldInfoWorkbenchEntryDetail {
    uid: string;
    comment: string;
    content: string;
    key: string[];
    keysecondary: string[];
    constant: boolean;
    selective: boolean;
    selectiveLogic: number;
    disable: boolean;
    order: number;
    position: number;
    role: number;
    depth: number;
    probability: number;
    useProbability: boolean;
    ignoreBudget: boolean;
    excludeRecursion: boolean;
    preventRecursion: boolean;
    delayUntilRecursion: number;
    sticky: number | null;
    cooldown: number | null;
    delay: number | null;
    group: string;
    groupOverride: boolean;
    groupWeight: number;
    scanDepth: number | null;
    caseSensitive: boolean | null;
    matchWholeWords: boolean | null;
    useGroupScoring: boolean | null;
    automationId: string;
    outletName: string;
    matchCharacterDescription: boolean;
    matchCharacterDepthPrompt: boolean;
    matchScenario: boolean;
    matchCreatorNotes: boolean;
    characterFilterNames: string[];
    characterFilterTags: string[];
    characterFilterExclude: boolean;
    triggers: string[];
    vectorized?: boolean;
    positionLabel?: string;
}

export interface WorldInfoWorkspacePanelState {
    selectorRuntime?: WorldInfoSelectorRuntime;
    globalSelectorPresent?: boolean;
    editorSelectorPresent?: boolean;
    selectorsSeparated?: boolean;
    importMenuPresent?: boolean;
    importBusy?: boolean;
    dropTargetPresent?: boolean;
    worldNames?: WorldInfoReactWorldOption[];
    selectedWorldName?: string;
    selectedWorldIndex?: string;
    entryCount?: number;
    entrySummaries?: WorldInfoReactEntrySummary[];
    searchQuery?: string;
    sortValue?: string;
    sortOptions?: WorldInfoReactSortOption[];
    canCreateEntry?: boolean;
    exportMenuPresent?: boolean;
    createWorldMenuPresent?: boolean;
    refreshMenuPresent?: boolean;
    renameMenuPresent?: boolean;
    duplicateMenuPresent?: boolean;
    deleteMenuPresent?: boolean;
    globalActiveNames?: string[];
    globalActiveCount?: number;
    scanDepth?: number | null;
    selectedEntryUid?: string;
    selectedEntry?: WorldInfoWorkbenchEntryDetail | null;
    hasEditorWorld?: boolean;
}

export type WorkspacePanelStatus = 'idle' | 'loading' | 'empty' | 'success' | 'error';
