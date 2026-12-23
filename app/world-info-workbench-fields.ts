import { translate } from './lib/i18n/index.ts';
import * as stylex from '@stylexjs/stylex';
import type { CompiledStyles } from '@stylexjs/stylex';
import { z } from 'zod';
import { customTokenizer } from './lib/world-info/world-info-keywords.ts';

import type { WorldInfoReactEntrySummary } from './world-info-workbench-types';

export function splitKeywordInput(input: string): string[] {
    const tokens: string[] = [];
    const { term } = customTokenizer({ _type: 'custom_call', term: input }, undefined, (item: any) => tokens.push(item.text));
    return [...tokens, term];
}

export function parseFiniteNumber(value: string): number | undefined {
    if (value.trim() === '') {
        return undefined;
    }

    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
}

export const worldInfoPanelFormSchema = z.object({
    selectedWorldIndex: z.string(),
    searchQuery: z.string(),
    sortValue: z.string(),
});

export const POSITION_OPTIONS = [
    { value: 0, label: translate('World book') },
    { value: 4, label: translate('By depth') },
] as const;

export const MAX_KEYWORD_CHIPS = 4;

/** Split a joined keyword summary back into chip tokens for list display. */
export function keywordChips(entry: WorldInfoReactEntrySummary): string[] {
    if (entry.constant) {
        return [];
    }
    const raw = String(entry.keywordsSummary ?? '').trim();
    if (!raw || raw === 'No keywords') {
        return [];
    }
    return raw.split(',').map(part => part.trim()).filter(Boolean);
}

type StyleArg = null | undefined | boolean | CompiledStyles;

export function buttonClass(...styles: StyleArg[]): string {
    return `menu_button ${stylex.props(...styles).className ?? ''}`;
}

export function iconClass(faIcon: string, ...styles: StyleArg[]): string {
    return `fa-solid ${faIcon} ${stylex.props(...styles).className ?? ''}`;
}
