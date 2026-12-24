import type { Request } from 'express';

import { replaceInString } from './character-text-replace-service-matcher.ts';
import { CHAT_FIELD_DEFS } from './character-text-replace-service-fields.ts';
import type { CardPayload, ChatMessage, JsonObject, Match, Matcher } from './character-text-replace-service-types.ts';
import { toSafeString } from '../object-utils.ts';

type ChatFieldContext = {
    message: ChatMessage;
    index: number;
    role: string;
    field: string;
    matcher: Matcher;
    excluded: Set<string>;
    matches: Match[];
};

function replaceChatField(context: ChatFieldContext) {
    const { message, index, role, field, matcher, excluded, matches } = context;
    const def = CHAT_FIELD_DEFS[field];
    if (!def) {
        return false;
    }
    const path = field === 'mes' ? ['mes'] : ['extra', 'reasoning'];
    const fieldPath = `chats[${index}].${path.join('.')}`;
    if (excluded.has(fieldPath)) {
        return false;
    }
    const current = field === 'mes' ? message.mes : message.extra?.reasoning;
    const result = replaceInString(current, matcher);
    if (!result.occurrences) {
        return false;
    }
    if (field === 'mes') {
        message.mes = result.value;
    } else if (message.extra && typeof message.extra === 'object') {
        message.extra.reasoning = result.value;
    } else {
        return false;
    }
    matches.push({
        field,
        label: def.label,
        path: fieldPath,
        index: index - 1,
        role,
        name: toSafeString(message.name ?? ''),
        occurrences: result.occurrences,
        samples: result.samples,
    });
    return true;
}

/**
 * Applies the matcher to a canonical chat payload (header + message objects).
 * Only `mes` and `extra.reasoning` are eligible; the header line, `name`,
 * `is_*` flags, and `send_date` stay untouched. Mutates the payload.
 * @returns {{ changed: boolean, matches: object[] }}
 */
export function transformChatMessages(chatPayload: ChatMessage[], chatFields: string[], matcher: Matcher, excluded = new Set<string>()): { changed: boolean; matches: Match[] } {
    const matches: Match[] = [];
    let changed = false;

    for (let index = 1; index < chatPayload.length; index++) {
        const message = chatPayload[index];
        if (!message || typeof message !== 'object') {
            continue;
        }
        const role = message.is_user ? 'user' : message.is_system ? 'system' : 'assistant';
        for (const field of chatFields) {
            if (replaceChatField({ message, index, role, field, matcher, excluded, matches })) {
                changed = true;
            }
        }
    }

    return { changed, matches };
}

export function normalizeFieldSelection(requested: unknown, allowed: readonly string[], fallback: readonly string[]) {
    if (!Array.isArray(requested)) {
        return [...fallback];
    }
    const allowedSet = new Set(allowed);
    return requested.filter(field => allowedSet.has(field));
}

export function clonePayload<T>(value: T): T {
    return structuredClone(value);
}

export function getBoundWorldName(cardPayload: CardPayload) {
    return toSafeString(cardPayload?.data?.extensions?.world ?? cardPayload?.world ?? '').trim();
}

export function getInternalName(avatarFilename: string) {
    return String(avatarFilename ?? '').replace(/\.png$/i, '');
}

export function getRequestHandle(request: Request) {
    return request.user?.profile?.handle ?? (request.user as typeof request.user & { handle?: string })?.handle ?? 'default-user';
}

export function errorResult(status: number, reason: string, extras: JsonObject = {}) {
    return { ok: false, status, reason, ...extras };
}
