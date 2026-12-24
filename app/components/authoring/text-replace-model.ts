import { translate } from '../../lib/i18n/index.ts';
import { toSafeString } from '../../lib/utils/string.ts';

const TEXT_REPLACE_CARD_FIELDS = [
    { id: 'description', labelKey: 'Description' },
    { id: 'scenario', labelKey: 'Scenario' },
    { id: 'firstMes', labelKey: 'First message' },
    { id: 'exampleMessages', labelKey: 'Example messages' },
    { id: 'alternateGreetings', labelKey: 'Alternate greetings' },
    { id: 'systemPrompt', labelKey: 'System prompt' },
    { id: 'postHistoryInstructions', labelKey: 'Post-history instructions' },
    { id: 'depthPrompt', labelKey: 'Depth prompt' },
    { id: 'creatorNotes', labelKey: 'Creator notes' },
    { id: 'creator', labelKey: 'Creator' },
    { id: 'characterVersion', labelKey: 'Character version' },
    { id: 'tags', labelKey: 'Tags' },
] as const;

const TEXT_REPLACE_WORLD_FIELDS = [
    { id: 'content', labelKey: 'Body' },
    { id: 'comment', labelKey: 'Comment' },
    { id: 'keys', labelKey: 'Keywords' },
] as const;

const TEXT_REPLACE_CHAT_FIELDS = [
    { id: 'mes', labelKey: 'Message body' },
    { id: 'reasoning', labelKey: 'Reasoning' },
] as const;

const TEXT_REPLACE_FIELD_LABEL_KEYS: Record<string, string> = Object.fromEntries(
    [...TEXT_REPLACE_CARD_FIELDS, ...TEXT_REPLACE_WORLD_FIELDS, ...TEXT_REPLACE_CHAT_FIELDS].map(field => [field.id, field.labelKey]),
);

export const textReplaceCardFields = TEXT_REPLACE_CARD_FIELDS;
export const textReplaceWorldFields = TEXT_REPLACE_WORLD_FIELDS;
export const textReplaceChatFields = TEXT_REPLACE_CHAT_FIELDS;

interface TextReplaceSample {
    before: string;
    after: string;
    diff?: { prefix: string; removed: string; inserted: string; suffix: string };
}

export interface TextReplaceMatch {
    field?: string;
    label?: string;
    path?: string;
    occurrences?: number;
    samples?: TextReplaceSample[];
    entryUid?: string;
    entryTitle?: string;
    index?: number;
    role?: string;
    name?: string;
}

export interface TextReplaceArea {
    status?: string;
    name?: string | null;
    embedded?: boolean;
    boundCharacterCount?: number;
    occurrences?: number;
    matches?: TextReplaceMatch[];
    reason?: string;
    fileName?: string | null;
}

export type AppliedAreas = { card?: boolean; worldBook?: boolean; chat?: boolean };
export type ReplaceIntent = { sessionId: string; intentId: string };

export interface TextReplaceResult {
    ok?: boolean;
    reason?: string;
    status?: number;
    applied?: AppliedAreas;
    outcomeUnknown?: boolean;
    previewVersions?: Record<string, unknown>;
    _coordination?: ReplaceIntent;
    areas?: { card?: TextReplaceArea; worldBook?: TextReplaceArea; chats?: TextReplaceArea };
    totals?: { occurrences?: number; changedTargets?: number };
    warnings?: { code?: string; name?: string; characters?: number; reason?: string }[];
}

function textReplaceFieldLabel(label: unknown, field: string | undefined): string {
    const key = typeof label === 'string' && label in TEXT_REPLACE_FIELD_LABEL_KEYS ? label : field;
    return key && key in TEXT_REPLACE_FIELD_LABEL_KEYS ? translate(TEXT_REPLACE_FIELD_LABEL_KEYS[key]) : toSafeString(label ?? field ?? '');
}

export function recoveredAreaStatus(status: string | undefined): TextReplaceArea | undefined {
    if (status === 'not_committed') return { status: 'failed' };
    if (status === 'not_attempted') return { status: 'skipped' };
    return undefined;
}

const TEXT_REPLACE_REASON_LABELS: Record<string, string> = {
    generation_in_flight: translate('A reply is being generated. Wait for it to finish or stop it, then apply again.'),
    canonical_world_info_unavailable: translate('World book storage is unavailable'),
    canonical_chat_unavailable: translate('Chat storage is unavailable'),
    canonical_storage_disabled: translate('Character storage is unavailable'),
    character_not_found: translate('The current character card was not found'),
    missing_avatar_url: translate('The character identifier is missing'),
    missing_chat_file_name: translate('No chat is open'),
    invalid_regex: translate('Invalid regular expression'),
    empty_query: translate('The search text cannot be empty'),
    no_areas_selected: translate('Select at least one replacement area'),
    network_error: translate('The request failed. Try again later.'),
    empty_response: translate('The server returned no result'),
    preview_stale: translate('The data changed after preview. Preview again before applying.'),
    replace_intent_unavailable: translate('Could not prepare the replacement. Nothing was replaced.'),
    chat_save_failed: translate('The current chat could not be saved. Nothing was replaced.'),
};

export function describeTextReplaceFailure(result: TextReplaceResult | null | undefined): string {
    const reason = String(result?.reason ?? '');
    if (!reason) return translate('The operation failed');
    if (reason === 'character_save_failed') return translate('The character could not be saved. Your edits are still here.');
    if (reason === 'character_refresh_failed') return translate('The character could not be reloaded. Retry before closing.');
    if (reason === 'chat_refresh_failed') return translate('The chat could not be reloaded. Retry before closing.');
    if (reason === 'world_book_refresh_failed') return translate('The world book could not be reloaded. Retry before closing.');
    if (reason.startsWith('invalid_regex:')) {
        return `${TEXT_REPLACE_REASON_LABELS.invalid_regex}：${reason.slice('invalid_regex:'.length).trim()}`;
    }
    return TEXT_REPLACE_REASON_LABELS[reason] ?? translate('The operation failed (${0})').replace('${0}', reason);
}

export function textReplaceHumanLabel(match: TextReplaceMatch): { label: string; title: string } {
    const fieldLabel = textReplaceFieldLabel(match.label, match.field);
    if (match.index != null) {
        const role = match.role === 'user'
            ? translate('User')
            : match.role === 'system'
                ? translate('System')
                : translate('Character');
        const title = `${translate('Message ${0} (${1})')
            .replace('${0}', String(match.index + 1))
            .replace('${1}', role)}${match.name ? ` · ${match.name}` : ''}`;
        return { label: `#${match.index + 1} · ${match.name || role} · ${match.field === 'mes' ? translate('Body') : fieldLabel}`, title };
    }
    if (match.entryTitle) {
        const title = translate('Entry “${0}”').replace('${0}', match.entryTitle);
        return { label: `${fieldLabel} · ${title}`, title };
    }
    return { label: fieldLabel, title: fieldLabel };
}
