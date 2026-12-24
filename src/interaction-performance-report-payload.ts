import { toSafeString } from './object-utils.ts';
type CharacterBook = { name?: unknown; description?: unknown; scan_depth?: unknown; token_budget?: unknown; recursive_scanning?: unknown; entries?: Array<{ uid?: unknown; key?: unknown; content?: unknown; comment?: unknown; order?: unknown; position?: unknown; disable?: unknown; selective?: unknown }> };
type Payload = {
    avatar?: unknown; name?: unknown; fav?: unknown; chat_size?: unknown; date_last_chat?: unknown; data_size?: unknown; tags?: unknown; shallow?: unknown;
    data?: { name?: unknown; character_version?: unknown; creator?: unknown; creator_notes?: unknown; tags?: unknown; extensions?: { fav?: unknown; world?: unknown }; character_book?: CharacterBook };
    deletedAvatar?: unknown; characterCountBefore?: unknown; characterCountAfter?: unknown; renderedCharacterCount?: unknown;
    metrics?: { deleteFlowMs?: unknown; deleteRequestMs?: unknown; preDeleteChatLookupMs?: unknown; characterPrintMs?: unknown; characterPageLoadedLagMs?: unknown };
    query?: unknown; firstListItemClickable?: unknown; busyCleared?: unknown; pageLoaded?: unknown; paginationScrollRestored?: unknown;
    characterName?: unknown; messageCount?: unknown; renderedMessageCount?: unknown; firstMesid?: unknown; lastMesid?: unknown; firstReadableMessageText?: unknown;
    localEchoPresent?: unknown; finalTextPresent?: unknown; stopRestoredUsable?: unknown; loadMoreBeforeMesid?: unknown; loadMoreAfterMesid?: unknown;
};


export function round(value: unknown) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        return null;
    }

    return Math.round(value * 100) / 100;
}

function toComparableCharacterSummary(item: Payload) {
    return {
        avatar: item?.avatar ?? '',
        name: item?.name ?? '',
        fav: Boolean(item?.fav),
        chat_size: Number(item?.chat_size ?? 0),
        date_last_chat: Number(item?.date_last_chat ?? 0),
        data_size: Number(item?.data_size ?? 0),
        tags: Array.isArray(item?.tags) ? [...item.tags] : [],
        shallow: Boolean(item?.shallow),
        data: {
            name: item?.data?.name ?? '',
            character_version: item?.data?.character_version ?? '',
            creator: item?.data?.creator ?? '',
            creator_notes: item?.data?.creator_notes ?? '',
            tags: Array.isArray(item?.data?.tags) ? [...item.data.tags] : [],
            extensions: {
                fav: Boolean(item?.data?.extensions?.fav),
                world: item?.data?.extensions?.world ?? '',
            },
        },
    };
}

function normalizeCharacterListPayload(payload: unknown) {
    if (!Array.isArray(payload)) {
        return null;
    }

    return payload
        .map((item: Payload) => toComparableCharacterSummary(item))
        .sort((left, right) => toSafeString(left.avatar).localeCompare(toSafeString(right.avatar)));
}

function normalizeDeleteRefreshPayload(payload: Payload | null, { includeMetrics = false } = {}) {
    if (!payload || typeof payload !== 'object') {
        return null;
    }

    const normalized: { deletedAvatar: unknown; characterCountBefore: number; characterCountAfter: number; renderedCharacterCount: number; metrics?: Record<string, number | null> } = {
        deletedAvatar: payload.deletedAvatar ?? '',
        characterCountBefore: Number(payload.characterCountBefore ?? 0),
        characterCountAfter: Number(payload.characterCountAfter ?? 0),
        renderedCharacterCount: Number(payload.renderedCharacterCount ?? 0),
    };

    if (includeMetrics) {
        normalized.metrics = {
            deleteFlowMs: round(Number(payload.metrics?.deleteFlowMs ?? 0)),
            deleteRequestMs: round(Number(payload.metrics?.deleteRequestMs ?? 0)),
            preDeleteChatLookupMs: round(Number(payload.metrics?.preDeleteChatLookupMs ?? 0)),
            characterPrintMs: round(Number(payload.metrics?.characterPrintMs ?? 0)),
            characterPageLoadedLagMs: round(Number(payload.metrics?.characterPageLoadedLagMs ?? 0)),
        };
    }

    return normalized;
}

function normalizeCharacterLibraryUxPayload(payload: Payload | null) {
    if (!payload || typeof payload !== 'object') {
        return null;
    }

    return {
        query: payload.query ?? '',
        renderedCharacterCount: Number(payload.renderedCharacterCount ?? 0),
        firstListItemClickable: Boolean(payload.firstListItemClickable),
        busyCleared: Boolean(payload.busyCleared),
        pageLoaded: Boolean(payload.pageLoaded),
        paginationScrollRestored: typeof payload.paginationScrollRestored === 'boolean'
            ? payload.paginationScrollRestored
            : null,
    };
}

function normalizeMainChatPayload(payload: Payload | null) {
    if (!payload || typeof payload !== 'object') {
        return null;
    }

    return {
        characterName: payload.characterName ?? '',
        messageCount: Number(payload.messageCount ?? 0),
        renderedMessageCount: Number(payload.renderedMessageCount ?? 0),
        firstMesid: Number(payload.firstMesid ?? 0),
        lastMesid: Number(payload.lastMesid ?? 0),
        firstReadableMessageText: payload.firstReadableMessageText ?? '',
        localEchoPresent: Boolean(payload.localEchoPresent),
        finalTextPresent: Boolean(payload.finalTextPresent),
        stopRestoredUsable: Boolean(payload.stopRestoredUsable),
        loadMoreBeforeMesid: Number(payload.loadMoreBeforeMesid ?? 0),
        loadMoreAfterMesid: Number(payload.loadMoreAfterMesid ?? 0),
    };
}

function normalizeCharacterGetPayload(payload: Payload | null) {
    if (!payload || typeof payload !== 'object') {
        return null;
    }

    return {
        avatar: payload.avatar ?? '',
        name: payload.name ?? '',
        fav: Boolean(payload.fav),
        chat_size: Number(payload.chat_size ?? 0),
        date_last_chat: Number(payload.date_last_chat ?? 0),
        data_size: Number(payload.data_size ?? 0),
        tags: Array.isArray(payload.tags) ? [...payload.tags] : [],
        data: {
            name: payload?.data?.name ?? '',
            character_version: payload?.data?.character_version ?? '',
            creator: payload?.data?.creator ?? '',
            creator_notes: payload?.data?.creator_notes ?? '',
            tags: Array.isArray(payload?.data?.tags) ? [...payload.data.tags] : [],
            extensions: {
                fav: Boolean(payload?.data?.extensions?.fav),
                world: payload?.data?.extensions?.world ?? '',
            },
            character_book: normalizeCharacterBook(payload?.data?.character_book),
        },
    };
}

function normalizeCharacterBook(book: CharacterBook | null | undefined) {
    if (!book || typeof book !== 'object') {
        return null;
    }

    return {
        name: book.name ?? '',
        description: book.description ?? '',
        scan_depth: Number(book.scan_depth ?? 0),
        token_budget: Number(book.token_budget ?? 0),
        recursive_scanning: Boolean(book.recursive_scanning),
        entries: Array.isArray(book.entries)
            ? book.entries.map(entry => ({
                uid: Number(entry?.uid ?? 0),
                key: entry?.key ?? '',
                content: entry?.content ?? '',
                comment: entry?.comment ?? '',
                order: Number(entry?.order ?? 0),
                position: Number(entry?.position ?? 0),
                disable: Boolean(entry?.disable),
                selective: Boolean(entry?.selective),
            }))
            : [],
    };
}

export function compareScenarioPayloads(scenarioName: string, sqliteOnPayload: Payload | Payload[] | null, sqliteOffPayload: Payload | Payload[] | null) {
    let normalizedOn;
    let normalizedOff;

    if (scenarioName.startsWith('characters_all')) {
        normalizedOn = normalizeCharacterListPayload(sqliteOnPayload);
        normalizedOff = normalizeCharacterListPayload(sqliteOffPayload);
    } else if (scenarioName.startsWith('character_delete_refresh')) {
        normalizedOn = normalizeDeleteRefreshPayload(sqliteOnPayload as Payload | null);
        normalizedOff = normalizeDeleteRefreshPayload(sqliteOffPayload as Payload | null);
    } else if (scenarioName.startsWith('characters_get')) {
        normalizedOn = normalizeCharacterGetPayload(sqliteOnPayload as Payload | null);
        normalizedOff = normalizeCharacterGetPayload(sqliteOffPayload as Payload | null);
    } else if (scenarioName.startsWith('character_library_')) {
        normalizedOn = normalizeCharacterLibraryUxPayload(sqliteOnPayload as Payload | null);
        normalizedOff = normalizeCharacterLibraryUxPayload(sqliteOffPayload as Payload | null);
    } else if (scenarioName.startsWith('main_chat_')) {
        normalizedOn = normalizeMainChatPayload(sqliteOnPayload as Payload | null);
        normalizedOff = normalizeMainChatPayload(sqliteOffPayload as Payload | null);
    } else {
        normalizedOn = sqliteOnPayload ?? null;
        normalizedOff = sqliteOffPayload ?? null;
    }

    const matches = JSON.stringify(normalizedOn) === JSON.stringify(normalizedOff);

    return {
        matches,
        normalizedOn,
        normalizedOff,
    };
}

export function summarizeScenarioPayload(scenarioName: string, payload: Payload | Payload[] | null) {
    if (scenarioName.startsWith('characters_all')) {
        const normalizedList = normalizeCharacterListPayload(payload) ?? [];
        const avatars = normalizedList.map(item => item.avatar);
        return {
            rowCount: normalizedList.length,
            firstAvatar: avatars[0] ?? null,
            lastAvatar: avatars[avatars.length - 1] ?? null,
            sampleAvatars: avatars.slice(0, 3),
        };
    }

    if (scenarioName.startsWith('characters_get')) {
        const normalizedItem = normalizeCharacterGetPayload(payload as Payload | null);
        return normalizedItem ? {
            avatar: normalizedItem.avatar,
            name: normalizedItem.name,
            chat_size: normalizedItem.chat_size,
            date_last_chat: normalizedItem.date_last_chat,
            hasCharacterBook: Boolean(normalizedItem.data.character_book),
        } : null;
    }

    if (scenarioName.startsWith('character_delete_refresh')) {
        return normalizeDeleteRefreshPayload(payload as Payload | null, { includeMetrics: true });
    }

    if (scenarioName.startsWith('character_library_')) {
        return normalizeCharacterLibraryUxPayload(payload as Payload | null);
    }

    if (scenarioName.startsWith('main_chat_')) {
        return normalizeMainChatPayload(payload as Payload | null);
    }

    return null;
}
