import type { DatabaseSync } from 'node:sqlite';
import type { Request } from 'express';

import { getCanonicalStorageSlice } from '../canonical-storage-slice-registry.ts';
import { convertWorldInfoToCharacterBook } from './character-card-v2.ts';
import { editCharacterCard } from './character-write-service.ts';
import { listCanonicalCharactersBoundToWorld } from './character-store.ts';
import { getCanonicalWorldInfoBookSnapshot, normalizeCanonicalWorldInfoName } from './world-info-store.ts';
import { commitWorldBookWithProjectionIntent, replayWorldProjection } from '../canonical-world-info-projection.ts';
import { getCanonicalWorldInfoWriteState } from './worldinfo-routes.ts';
import { openCanonicalChatForTextReplace, writeCanonicalChatForTextReplace } from './chats.ts';
import { readCanonicalChatVersionedPayload } from './canonical-chat-read-service.ts';
import type { UserDirectoryList } from '../user-types.ts';
import type { CharacterWriteDependencies } from './character-write-service.ts';
import { buildTextMatcher } from './character-text-replace-service-matcher.ts';
import { errorResult, getBoundWorldName, getInternalName, getRequestHandle, normalizeFieldSelection } from './character-text-replace-service-chat.ts';
import { applyBoundWorldBook, applyCurrentChat, transformCardAndEmbeddedBook, writeCharacterCard } from './character-text-replace-service-areas.ts';
import { CARD_FIELD_IDS, CHAT_FIELD_IDS, WORLD_FIELD_IDS } from './character-text-replace-service-fields.ts';
import type { CardPayload, ChatSession, EmbeddedBook, JsonObject, PreviewVersions, ReplaceResult } from './character-text-replace-service-types.ts';

export type CharacterTextReplaceDependencies = {
    getCanonicalCharacterCardJson?: (handle: string | null, directories: UserDirectoryList, avatar: string) => Promise<string | null>;
    getCharacterWriteDependencies?: () => CharacterWriteDependencies;
    editCharacterCard?: typeof editCharacterCard;
    getWorldInfoWriteState?: typeof getCanonicalWorldInfoWriteState;
    getWorldBookSnapshot?: typeof getCanonicalWorldInfoBookSnapshot;
    commitWorldBookWithProjectionIntent?: typeof commitWorldBookWithProjectionIntent;
    replayWorldProjection?: typeof replayWorldProjection;
    listCanonicalCharactersBoundToWorld?: typeof listCanonicalCharactersBoundToWorld;
    convertWorldInfoToCharacterBook?: typeof convertWorldInfoToCharacterBook;
    getCharacterFeatureFlags?: () => ReturnType<ReturnType<typeof getCanonicalStorageSlice>['getFeatureFlags']>;
    openChatSession?: typeof openCanonicalChatForTextReplace;
    writeChatSession?: typeof writeCanonicalChatForTextReplace;
    readCanonicalChatVersionedPayload?: typeof readCanonicalChatVersionedPayload;
};

type ResolvedDependencies = {
    getCanonicalCharacterCardJson: CharacterTextReplaceDependencies['getCanonicalCharacterCardJson'];
    getCharacterWriteDependencies: CharacterTextReplaceDependencies['getCharacterWriteDependencies'];
    getWorldInfoWriteState: NonNullable<CharacterTextReplaceDependencies['getWorldInfoWriteState']>;
    getWorldBookSnapshot: NonNullable<CharacterTextReplaceDependencies['getWorldBookSnapshot']>;
    commitWorldBookWithProjectionIntent: NonNullable<CharacterTextReplaceDependencies['commitWorldBookWithProjectionIntent']>;
    replayWorldProjection: NonNullable<CharacterTextReplaceDependencies['replayWorldProjection']>;
    listCanonicalCharactersBoundToWorld: NonNullable<CharacterTextReplaceDependencies['listCanonicalCharactersBoundToWorld']>;
    convertWorldInfoToCharacterBook: NonNullable<CharacterTextReplaceDependencies['convertWorldInfoToCharacterBook']>;
    getCharacterFeatureFlags: NonNullable<CharacterTextReplaceDependencies['getCharacterFeatureFlags']>;
    openChatSession: NonNullable<CharacterTextReplaceDependencies['openChatSession']>;
    writeChatSession: NonNullable<CharacterTextReplaceDependencies['writeChatSession']>;
    readCanonicalChatVersionedPayload: NonNullable<CharacterTextReplaceDependencies['readCanonicalChatVersionedPayload']>;
    editCharacterCard: NonNullable<CharacterTextReplaceDependencies['editCharacterCard']>;
};

type FailedFn = (area: keyof ReplaceResult['areas'], reason: string, status?: number, outcomeUnknown?: boolean) => ReplaceResult;

function resolveDependencies(dependencies: CharacterTextReplaceDependencies): ResolvedDependencies {
    return {
        getCanonicalCharacterCardJson: dependencies.getCanonicalCharacterCardJson,
        getCharacterWriteDependencies: dependencies.getCharacterWriteDependencies,
        getWorldInfoWriteState: dependencies.getWorldInfoWriteState ?? getCanonicalWorldInfoWriteState,
        getWorldBookSnapshot: dependencies.getWorldBookSnapshot ?? getCanonicalWorldInfoBookSnapshot,
        commitWorldBookWithProjectionIntent: dependencies.commitWorldBookWithProjectionIntent ?? commitWorldBookWithProjectionIntent,
        replayWorldProjection: dependencies.replayWorldProjection ?? replayWorldProjection,
        listCanonicalCharactersBoundToWorld: dependencies.listCanonicalCharactersBoundToWorld ?? listCanonicalCharactersBoundToWorld,
        convertWorldInfoToCharacterBook: dependencies.convertWorldInfoToCharacterBook ?? convertWorldInfoToCharacterBook,
        getCharacterFeatureFlags: dependencies.getCharacterFeatureFlags ?? (() => getCanonicalStorageSlice('characters').getFeatureFlags()),
        openChatSession: dependencies.openChatSession ?? openCanonicalChatForTextReplace,
        writeChatSession: dependencies.writeChatSession ?? writeCanonicalChatForTextReplace,
        readCanonicalChatVersionedPayload: dependencies.readCanonicalChatVersionedPayload ?? readCanonicalChatVersionedPayload,
        editCharacterCard: dependencies.editCharacterCard ?? editCharacterCard,
    };
}

export function occurrencesOf(matches: { occurrences: number }[]) {
    return matches.reduce((sum, item) => sum + item.occurrences, 0);
}

function createFailure(result: ReplaceResult): FailedFn {
    return (area, reason, status = 500, outcomeUnknown = false) => {
        result.ok = false;
        result.status = status;
        result.reason = reason;
        result.partial = Object.values(result.applied).some(Boolean);
        result.outcomeUnknown = outcomeUnknown;
        result.areas[area].status = outcomeUnknown ? 'unknown' : 'failed';
        return result;
    };
}

export function withCode(error: unknown, code: string) {
    return (error as { code?: unknown } | null)?.code === code;
}

type ReplaceRequestContext = {
    request: Request;
    apply: boolean;
    body: Record<string, unknown>;
    deps: ResolvedDependencies;
    avatarUrl: string;
    internalName: string;
    areas: { card: boolean; worldBook: boolean; chats: 'current' | 'off' };
    cardFields: string[];
    worldFields: string[];
    chatFields: string[];
    excluded: Set<string>;
    chatFileName: string;
    directories: UserDirectoryList;
    matcher: ReturnType<typeof buildTextMatcher> & { ok: true };
    cardJson: string | null;
    cardPayload: CardPayload | null;
    boundWorldName: string;
    normalizedWorldName: string;
    embeddedBook: EmbeddedBook;
    hasEmbeddedBook: boolean;
};

export type ReplaceExecution = {
    context: ReplaceRequestContext;
    result: ReplaceResult;
    failed: FailedFn;
    worldInfoState: Awaited<ReturnType<typeof getCanonicalWorldInfoWriteState>> | null;
    chatSession: ChatSession | null;
    guarded: boolean;
    chatSnapshot: ReturnType<typeof readCanonicalChatVersionedPayload>;
    worldSnapshot: ReturnType<typeof getCanonicalWorldInfoBookSnapshot> | null;
};

async function prepareReplaceRequest(options: { request: Request; apply: boolean; dependencies: CharacterTextReplaceDependencies }): Promise<ReplaceRequestContext | ReturnType<typeof errorResult>> {
    const { request, apply, dependencies } = options;
    const deps = resolveDependencies(dependencies);
    const body = (request.body ?? {}) as Record<string, unknown>;
    const avatarUrl = String(body.avatar_url ?? '');
    if (!avatarUrl) {
        return errorResult(400, 'missing_avatar_url');
    }
    const matcherResult = buildTextMatcher(body.query as string, body.replacement as string, (body.options ?? {}) as { caseSensitive?: boolean; wholeWord?: boolean; regex?: boolean });
    if (!matcherResult.ok) {
        return errorResult(400, matcherResult.reason);
    }
    const areas = {
        card: body?.areas && typeof body.areas === 'object' ? (body.areas as JsonObject).card === true : false,
        worldBook: body?.areas && typeof body.areas === 'object' ? (body.areas as JsonObject).worldBook === true : false,
        chats: body?.areas && typeof body.areas === 'object' && (body.areas as JsonObject).chats === 'current' ? 'current' as const : 'off' as const,
    };
    if (!areas.card && !areas.worldBook && areas.chats === 'off') {
        return errorResult(400, 'no_areas_selected');
    }
    const cardFields = normalizeFieldSelection(body.cardFields, CARD_FIELD_IDS, CARD_FIELD_IDS);
    const worldFields = normalizeFieldSelection(body.worldFields, WORLD_FIELD_IDS, WORLD_FIELD_IDS);
    const chatFields = normalizeFieldSelection(body.chatFields, CHAT_FIELD_IDS, CHAT_FIELD_IDS);
    const excluded = new Set<string>(Array.isArray(body.excluded) ? body.excluded.map(String) : []);
    const chatFileName = String(body.chatFileName ?? '');
    if (areas.chats === 'current' && !chatFileName) {
        return errorResult(400, 'missing_chat_file_name');
    }
    const directories = request.user.directories;
    const handle = getRequestHandle(request);
    const internalName = getInternalName(avatarUrl);
    // The caller supplies these two dependencies; absent values still fail as before.
    const cardJson = await (deps.getCanonicalCharacterCardJson as NonNullable<typeof deps.getCanonicalCharacterCardJson>)(handle, directories, avatarUrl);
    const cardMissing = cardJson == null;
    if (cardMissing && (areas.card || areas.worldBook)) {
        const flags = deps.getCharacterFeatureFlags();
        return errorResult(flags?.enabled ? 404 : 503, flags?.enabled ? 'character_not_found' : 'canonical_storage_disabled');
    }
    const cardPayload: CardPayload | null = cardJson != null ? JSON.parse(cardJson) : null;
    const boundWorldName = cardPayload ? getBoundWorldName(cardPayload) : '';
    const normalizedWorldName = normalizeCanonicalWorldInfoName(boundWorldName);
    const embeddedBook = cardPayload?.data?.character_book as EmbeddedBook;
    const hasEmbeddedBook = Array.isArray(embeddedBook?.entries) && embeddedBook.entries.length > 0;
    void apply;
    return {
        request,
        apply,
        body,
        deps,
        avatarUrl,
        internalName,
        areas,
        cardFields,
        worldFields,
        chatFields,
        excluded,
        chatFileName,
        directories,
        matcher: matcherResult,
        cardJson,
        cardPayload,
        boundWorldName,
        normalizedWorldName,
        embeddedBook,
        hasEmbeddedBook,
    };
}

async function openReplaceSessions(context: ReplaceRequestContext) {
    const { request, areas, boundWorldName, normalizedWorldName, internalName, chatFileName, deps } = context;
    let worldInfoState: Awaited<ReturnType<typeof getCanonicalWorldInfoWriteState>> | null = null;
    if (areas.worldBook && boundWorldName) {
        worldInfoState = await deps.getWorldInfoWriteState(request);
        if (!worldInfoState?.ok) {
            return errorResult(503, 'canonical_world_info_unavailable', { detail: worldInfoState?.reason ?? null });
        }
    }
    let chatSession: ChatSession | null = null;
    if (areas.chats === 'current') {
        // The JS helper's JSDoc marks success fields optional even though its
        // successful return supplies all of them.
        chatSession = await deps.openChatSession(request, { ownerId: internalName, chatFileName }) as ChatSession;
        if (!chatSession?.ok) {
            return errorResult(503, 'canonical_chat_unavailable', { detail: chatSession?.reason ?? null });
        }
    }
    void normalizedWorldName;
    return { worldInfoState, chatSession };
}

function createReplaceResult(context: ReplaceRequestContext) {
    const { chatFileName } = context;
    const result: ReplaceResult = {
        ok: true,
        applied: { card: false, worldBook: false, chat: false },
        areas: {
            card: { status: 'skipped', matches: [], occurrences: 0 },
            worldBook: { status: 'skipped', name: context.boundWorldName || null, matches: [], occurrences: 0 },
            chats: { status: 'skipped', fileName: chatFileName || null, matches: [], occurrences: 0 },
        },
        totals: { occurrences: 0, changedTargets: 0 },
        warnings: [],
    };
    return { result, failed: createFailure(result) };
}

function readReplaceSnapshots(context: ReplaceRequestContext, sessions: { worldInfoState: Awaited<ReturnType<typeof getCanonicalWorldInfoWriteState>> | null; chatSession: ChatSession | null }) {
    const { apply, body, deps } = context;
    const worldSnapshot = sessions.worldInfoState?.ok ? deps.getWorldBookSnapshot(sessions.worldInfoState.db as DatabaseSync, context.normalizedWorldName) : null;
    // Guarded applies use the exact snapshots checked here for subsequent
    // transformations, and retain the per-write compare-and-set checks.
    const guarded = apply && body.previewVersions !== undefined;
    const chatSnapshot = (!apply || guarded) && sessions.chatSession?.ok
        ? deps.readCanonicalChatVersionedPayload(sessions.chatSession.db, sessions.chatSession.locator) : null;
    return { worldSnapshot, guarded, chatSnapshot };
}

function createReplaceExecution(context: ReplaceRequestContext, sessions: { worldInfoState: Awaited<ReturnType<typeof getCanonicalWorldInfoWriteState>> | null; chatSession: ChatSession | null }, created: ReturnType<typeof createReplaceResult>) {
    const { apply, body, avatarUrl, areas, chatFileName, cardJson } = context;
    const { result, failed } = created;
    const { worldSnapshot, guarded, chatSnapshot } = readReplaceSnapshots(context, sessions);
    const versions: PreviewVersions = {
        avatar: avatarUrl,
        card: areas.card || areas.worldBook ? cardJson : null,
        worldBook: worldSnapshot?.revision ?? null,
        chat: chatSnapshot?.version ?? null,
        chatFile: areas.chats === 'current' ? chatFileName : null,
    };
    if (!apply || guarded) {
        if (!apply) result.previewVersions = versions;
        if (guarded && (!body.previewVersions || Object.entries(versions).some(([key, value]) => (body.previewVersions as Record<string, unknown>)[key] !== value))) {
            return errorResult(409, 'preview_stale');
        }
    }
    return {
        context,
        result,
        failed,
        worldInfoState: sessions.worldInfoState,
        chatSession: sessions.chatSession,
        guarded,
        chatSnapshot,
        worldSnapshot,
    } satisfies ReplaceExecution | ReturnType<typeof errorResult>;
}

/**
 * Runs preview or apply for the character-card text replace feature.
 *
 * Apply order is deliberate: world book first (bound books are shared and the
 * card's embedded snapshot must be refreshed from the NEW book), then the card
 * itself (field writes + snapshot backfill), then the current chat session.
 * `editCharacterCard` is used instead of direct SQL so canonical commit, PNG
 * projection, ledger, and repair bookkeeping all run through the existing path.
 *
 * @typedef {object} CharacterTextReplaceDependencies
 * @property {(handle: string | null, directories: import('../user-types.ts').UserDirectoryList, avatar: string) => Promise<string | null>} [getCanonicalCharacterCardJson]
 * @property {() => import('./character-write-service.ts').CharacterWriteDependencies} [getCharacterWriteDependencies]
 * @property {typeof editCharacterCard} [editCharacterCard]
 * @property {typeof getCanonicalWorldInfoWriteState} [getWorldInfoWriteState]
 * @property {typeof getCanonicalWorldInfoBookSnapshot} [getWorldBookSnapshot]
 * @property {typeof commitWorldBookWithProjectionIntent} [commitWorldBookWithProjectionIntent]
 * @property {typeof replayWorldProjection} [replayWorldProjection]
 * @property {typeof listCanonicalCharactersBoundToWorld} [listCanonicalCharactersBoundToWorld]
 * @property {typeof convertWorldInfoToCharacterBook} [convertWorldInfoToCharacterBook]
 * @property {() => ReturnType<ReturnType<typeof getCanonicalStorageSlice>['getFeatureFlags']>} [getCharacterFeatureFlags]
 * @property {typeof openCanonicalChatForTextReplace} [openChatSession]
 * @property {typeof writeCanonicalChatForTextReplace} [writeChatSession]
 * @property {typeof readCanonicalChatVersionedPayload} [readCanonicalChatVersionedPayload]
 *
 * @param {object} options
 * @param {import('express').Request} options.request
 * @param {boolean} options.apply
 * @param {CharacterTextReplaceDependencies} [options.dependencies] Injected for tests
 * @returns {Promise<object>} Structured result; `ok:false` carries `status`/`reason`
 */
export async function runCharacterTextReplace({ request, apply = false, dependencies = {} }: { request: Request; apply?: boolean; dependencies?: CharacterTextReplaceDependencies }): Promise<ReplaceResult | ReturnType<typeof errorResult>> {
    const prepared = await prepareReplaceRequest({ request, apply, dependencies });
    if (!('matcher' in prepared)) {
        return prepared;
    }
    const sessions = await openReplaceSessions(prepared);
    if (!('chatSession' in sessions)) {
        return sessions;
    }
    let currentArea: keyof ReplaceResult['areas'] = 'worldBook';
    const created = createReplaceResult(prepared);
    const { result, failed } = created;
    try {
        const execution = createReplaceExecution(prepared, sessions, created);
        if (!('failed' in execution)) {
            return execution;
        }
        const bound = applyBoundWorldBook(execution);
        if ('failure' in bound && bound.failure) return bound.failure;
        currentArea = 'card';
        const cardState = transformCardAndEmbeddedBook(execution, bound.refreshedCharacterBook);
        const cardFailure = await writeCharacterCard(execution, cardState);
        if (cardFailure) return cardFailure;
        currentArea = 'chats';
        const chatFailure = applyCurrentChat(execution);
        if (chatFailure) return chatFailure;
        if ((result.areas.worldBook.boundCharacterCount as number) > 1) {
            result.warnings.push({
                code: 'shared_world_book',
                name: prepared.boundWorldName,
                characters: result.areas.worldBook.boundCharacterCount,
            });
        }
        return result;
    } catch (error) {
        console.error('Text replace failed after partial progress:', error);
        return failed(currentArea, 'text_replace_failed');
    }
}
