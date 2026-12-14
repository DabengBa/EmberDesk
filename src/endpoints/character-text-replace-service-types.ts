import type { DatabaseSync } from 'node:sqlite';

import type { replaceInString } from './character-text-replace-service-matcher.ts';
import type { CanonicalChatLocator } from './canonical-chat-read-service.ts';

export type Matcher = { pattern: RegExp; replacer: string };
export type Match = { field: string; label: string; path: string; occurrences: number; samples: ReturnType<typeof replaceInString>['samples']; entryUid?: string; entryTitle?: string; index?: number; role?: string; name?: string };
export type FieldDefinition = { label: string; paths: string[][]; array?: boolean; dedupe?: boolean };
export type BookFieldDefinition = { label: string; fields: string[]; array: boolean };
// Views of existing unchecked persisted JSON; these do not validate input.
export type JsonObject = Record<string, unknown>;
export type CardPayload = JsonObject & { data?: JsonObject & { extensions?: JsonObject; character_book?: unknown }; world?: unknown };
export type EmbeddedBook = JsonObject & { entries?: JsonObject[] };
export type WorldBook = { entries: Record<string, JsonObject>; originalData?: EmbeddedBook };
export type ChatMessage = JsonObject & { extra?: JsonObject };
export type ChatSession = { ok: boolean; reason?: string; db: DatabaseSync; locator: CanonicalChatLocator; filePath: string; cardName: string };

export type AreaResult = { status: string; matches: Match[]; occurrences: number; name?: string | null; fileName?: string | null; boundCharacterCount?: number; embedded?: boolean; projectionFailed?: boolean; repairKey?: string; snapshotRefreshed?: boolean; reason?: string };
export type PreviewVersions = { avatar: string; card: string | null; worldBook: number | null; chat: string | null; chatFile: string | null };
export type ReplaceResult = { ok: boolean; status?: number; reason?: string; partial?: boolean; outcomeUnknown?: boolean; previewVersions?: PreviewVersions; applied: { card: boolean; worldBook: boolean; chat: boolean }; areas: { card: AreaResult; worldBook: AreaResult; chats: AreaResult }; totals: { occurrences: number; changedTargets: number }; warnings: JsonObject[] };
