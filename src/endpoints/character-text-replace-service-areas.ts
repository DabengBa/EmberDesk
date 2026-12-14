import type { DatabaseSync } from 'node:sqlite';

import { getCanonicalStorageSlice } from '../canonical-storage-slice-registry.ts';
import { transformCharacterCard } from './character-text-replace-service-card.ts';
import { refreshImportedWorldBook, transformEmbeddedBook, transformWorldBookEntries } from './character-text-replace-service-book.ts';
import { clonePayload, transformChatMessages } from './character-text-replace-service-chat.ts';
import type { writeCanonicalChatForTextReplace } from './chats.ts';
import type { ChatMessage, WorldBook } from './character-text-replace-service-types.ts';
import { occurrencesOf, withCode } from './character-text-replace-service-run.ts';
import type { ReplaceExecution } from './character-text-replace-service-run.ts';

export function applyBoundWorldBook(execution: ReplaceExecution) {
    const { context, result, failed, worldInfoState, worldSnapshot } = execution;
    const { apply, areas, boundWorldName, normalizedWorldName, worldFields, matcher, excluded, directories, deps } = context;
    let refreshedCharacterBook: unknown = null;
    if (!areas.worldBook || !boundWorldName || !worldInfoState?.ok) {
        return { refreshedCharacterBook };
    }
    // The JS state helper only returns ok after opening a database; its
    // inferred return type does not retain that discriminated union.
    const book = (worldSnapshot?.payload ?? null) as WorldBook | null;
    if (!book) {
        result.areas.worldBook = { status: 'missing', name: boundWorldName, matches: [], occurrences: 0 };
        return { refreshedCharacterBook };
    }
    const bookPayload = clonePayload(book);
    const { changed, matches } = transformWorldBookEntries(bookPayload.entries, worldFields, matcher, excluded);
    result.areas.worldBook = {
        status: changed ? (apply ? 'applied' : 'preview') : 'unchanged',
        name: boundWorldName,
        boundCharacterCount: deps.listCanonicalCharactersBoundToWorld(worldInfoState.db as DatabaseSync, normalizedWorldName).length,
        matches,
        occurrences: occurrencesOf(matches),
    };
    if (changed) {
        result.totals.occurrences += result.areas.worldBook.occurrences;
        result.totals.changedTargets += 1;
    }
    if (apply && changed) {
        refreshImportedWorldBook(bookPayload, matches, normalizedWorldName, deps.convertWorldInfoToCharacterBook);
        // Authority and projection intent commit together; the shared
        // worker then applies the file projection under its own lock.
        let repairKey: string;
        try {
            repairKey = deps.commitWorldBookWithProjectionIntent(worldInfoState.db as DatabaseSync, {
                directories,
                name: normalizedWorldName,
                payload: bookPayload,
                expectedPayload: book,
                mode: getCanonicalStorageSlice('world_info').getProjectionMode(),
                nowMs: Date.now(),
            });
        } catch (error) {
            if (withCode(error, 'WORLD_BOOK_CONFLICT')) return { failure: failed('worldBook', 'world_book_conflict', 409) };
            return { failure: failed('worldBook', 'world_book_write_failed', 500, true) };
        }
        result.applied.worldBook = true;
        try {
            deps.replayWorldProjection(worldInfoState.db as DatabaseSync, { directories, repairKey });
        } catch {
            // Canonical commit already happened — a projection failure
            // stays a durably pending v1 intent, not an un-apply.
            result.areas.worldBook.projectionFailed = true;
            result.areas.worldBook.repairKey = repairKey;
            result.warnings.push({ code: 'world_book_projection_failed', name: normalizedWorldName });
        }
    }
    if (changed) {
        refreshedCharacterBook = bookPayload.originalData
            ?? (bookPayload.entries ? deps.convertWorldInfoToCharacterBook(normalizedWorldName, bookPayload.entries) : null);
    }
    return { refreshedCharacterBook };
}

export function transformCardAndEmbeddedBook(execution: ReplaceExecution, refreshedCharacterBook: unknown) {
    const { context, result } = execution;
    const { apply, areas, cardPayload, cardFields, boundWorldName, hasEmbeddedBook, embeddedBook, worldFields, matcher, excluded } = context;
    let cardChangedByFields = false;
    if (areas.card && cardPayload) {
        const { changed, matches } = transformCharacterCard(cardPayload, cardFields, matcher, excluded);
        cardChangedByFields = changed;
        result.areas.card = {
            status: changed ? (apply ? 'applied' : 'preview') : 'unchanged',
            matches,
            occurrences: occurrencesOf(matches),
        };
        if (changed) {
            result.totals.occurrences += result.areas.card.occurrences;
        }
    }
    let embeddedBookChanged = false;
    if (areas.worldBook && !boundWorldName && hasEmbeddedBook) {
        const embeddedMatches = transformEmbeddedBook(embeddedBook, worldFields, matcher, excluded);
        embeddedBookChanged = embeddedMatches.changed;
        result.areas.worldBook = {
            status: embeddedBookChanged ? (apply ? 'applied' : 'preview') : 'unchanged',
            name: null,
            embedded: true,
            matches: embeddedMatches.matches,
            occurrences: occurrencesOf(embeddedMatches.matches),
        };
        if (embeddedBookChanged) {
            result.totals.occurrences += result.areas.worldBook.occurrences;
        }
    } else if (areas.worldBook && !boundWorldName && !hasEmbeddedBook) {
        result.areas.worldBook = { status: 'unbound', name: null, matches: [], occurrences: 0 };
    }
    // Backfill the embedded snapshot whenever a bound book changed (or the
    // stored copy is simply stale) — even when card fields were not selected.
    const snapshotNeedsRefresh = refreshedCharacterBook != null
        && JSON.stringify(cardPayload?.data?.character_book ?? null) !== JSON.stringify(refreshedCharacterBook);
    if (snapshotNeedsRefresh && cardPayload?.data && typeof cardPayload.data === 'object') {
        cardPayload.data.character_book = refreshedCharacterBook;
    }
    const cardHasChanges = cardChangedByFields || embeddedBookChanged || snapshotNeedsRefresh;
    if (cardHasChanges && cardChangedByFields === false) {
        result.areas.card.status = 'refresh';
        result.areas.card.snapshotRefreshed = !apply && snapshotNeedsRefresh;
    }
    if (cardHasChanges) {
        result.totals.changedTargets += 1;
    }
    return { cardChangedByFields, embeddedBookChanged, snapshotNeedsRefresh, cardHasChanges };
}

export async function writeCharacterCard(execution: ReplaceExecution, cardState: ReturnType<typeof transformCardAndEmbeddedBook>) {
    const { context, result, failed } = execution;
    const { request, apply, cardPayload, avatarUrl, internalName, cardJson, boundWorldName, deps } = context;
    const { cardChangedByFields, embeddedBookChanged, snapshotNeedsRefresh, cardHasChanges } = cardState;
    if (!apply || !cardHasChanges || !cardPayload) {
        return null;
    }
    let writeResult;
    try {
        writeResult = await deps.editCharacterCard({
            request,
            avatarUrl,
            targetFile: internalName,
            characterData: JSON.stringify(cardPayload),
            expectedCardJson: cardJson as string,
            dependencies: (deps.getCharacterWriteDependencies as NonNullable<typeof deps.getCharacterWriteDependencies>)(),
        });
    } catch (error) {
        if (withCode(error, 'CHARACTER_CARD_CONFLICT')) return failed('card', 'card_conflict', 409);
        return failed('card', 'card_write_failed', 500, true);
    }
    if (writeResult?.ok || writeResult?.authorityCommitted === true) {
        result.applied.card = true;
        if (cardChangedByFields) {
            result.areas.card.status = 'applied';
        }
        if (snapshotNeedsRefresh) {
            result.areas.card.snapshotRefreshed = true;
        }
        if (embeddedBookChanged) {
            result.applied.worldBook = true;
        }
        if (!writeResult.ok) {
            result.areas.card.projectionFailed = true;
            result.warnings.push({ code: 'card_projection_failed', repairKey: (writeResult as { repairKey?: unknown }).repairKey ?? null });
        }
        return null;
    }
    result.areas.card.status = 'failed';
    result.areas.card.reason = (writeResult as { reason?: string } | null)?.reason ?? 'write_failed';
    result.warnings.push({ code: 'card_write_failed', reason: result.areas.card.reason });
    if (embeddedBookChanged) {
        result.areas.worldBook.status = 'failed';
        result.areas.worldBook.reason = result.areas.card.reason;
    }
    if (result.applied.worldBook && snapshotNeedsRefresh) {
        result.warnings.push({ code: 'world_book_snapshot_not_confirmed', name: boundWorldName });
    }
    return failed('card', 'card_write_failed', result.areas.card.reason === 'conflict' ? 409 : 500);
}

export function applyCurrentChat(execution: ReplaceExecution) {
    const { context, result, failed, chatSession, chatSnapshot, guarded } = execution;
    const { request, apply, areas, chatFields, matcher, excluded, chatFileName, avatarUrl, deps } = context;
    if (areas.chats !== 'current' || !chatSession?.ok) {
        return null;
    }
    const snapshot = !apply || guarded ? chatSnapshot : deps.readCanonicalChatVersionedPayload(chatSession.db, chatSession.locator);
    if (snapshot == null) {
        result.areas.chats = { status: 'missing', fileName: chatFileName, matches: [], occurrences: 0 };
        result.warnings.push({ code: 'chat_session_missing', fileName: chatFileName });
        if (apply) return failed('chats', 'chat_session_missing', 409);
        return null;
    }
    const chatPayload = clonePayload(snapshot.payload) as ChatMessage[];
    const { changed, matches } = transformChatMessages(chatPayload, chatFields, matcher, excluded);
    result.areas.chats = {
        status: changed ? (apply ? 'applied' : 'preview') : 'unchanged',
        fileName: chatFileName,
        matches,
        occurrences: occurrencesOf(matches),
    };
    if (changed) {
        result.totals.occurrences += result.areas.chats.occurrences;
        result.totals.changedTargets += 1;
    }
    if (!apply || !changed) {
        return null;
    }
    let writeResult;
    try {
        // The JS helper accepts version, although its JSDoc omits it.
        writeResult = deps.writeChatSession(request, {
            db: chatSession.db,
            locator: chatSession.locator,
            filePath: chatSession.filePath,
            cardName: chatSession.cardName,
            avatarUrl,
            payload: chatPayload,
            version: snapshot.version,
        } as Parameters<typeof writeCanonicalChatForTextReplace>[1] & { version: string | null });
    } catch {
        return failed('chats', 'chat_write_failed', 500, true);
    }
    if (writeResult?.ok || writeResult?.authorityCommitted === true) {
        result.applied.chat = true;
        if (!writeResult.ok) {
            result.areas.chats.projectionFailed = true;
            result.warnings.push({ code: 'chat_projection_failed', repairKey: writeResult.repairKey ?? null });
        }
        return null;
    }
    result.areas.chats.status = 'failed';
    result.areas.chats.reason = writeResult?.reason ?? 'write_failed';
    result.warnings.push({ code: 'chat_write_failed', reason: result.areas.chats.reason, repairKey: writeResult?.repairKey ?? null });
    return failed('chats', 'chat_write_failed', result.areas.chats.reason === 'conflict' ? 409 : 500);
}
