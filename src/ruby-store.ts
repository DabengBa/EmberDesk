import type { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import path from 'node:path';
import type { CanonicalChatLocator } from './endpoints/canonical-chat-read-service.ts';
import { readCanonicalChatPayload } from './endpoints/canonical-chat-read-service.ts';
import { getCanonicalChatSession } from './endpoints/canonical-chat-store.ts';
import { getCanonicalWorldInfoBook, upsertCanonicalWorldInfoBookInTransaction } from './endpoints/world-info-store.ts';
import type { ServerPromptSnapshot } from './server-prompt/snapshot.ts';
import { rubyTurns } from './ruby-engine.ts';
import { toSafeString } from './object-utils.ts';

type View = Record<string, unknown>;
const obj = (v: unknown): View => v && typeof v === 'object' && !Array.isArray(v) ? v as View : {};
const parse = (v: unknown): View => obj(JSON.parse(String(v)));
const sessionId = (db: DatabaseSync, locator: CanonicalChatLocator) => getCanonicalChatSession(db, locator)?.id ?? null;
const entries = (book: unknown) => obj(obj(book).entries);
const bookData = (db: DatabaseSync, name: string): View => obj(getCanonicalWorldInfoBook(db, name));

// The canonical chat is the source. Compare once per edit, not once per published version.
function commonTurns(before: readonly object[], after: readonly object[]) {
    let turn = 0;
    for (let i = 1; i < Math.min(before.length, after.length); i++) {
        const a = obj(before[i]);
        const b = obj(after[i]);
        if (['name', 'mes', 'content', 'maintext', 'text', 'body', 'message', 'is_user', 'is_system'].some(key => a[key] !== b[key])) break;
        turn += rubyTurns([{}, a]).length;
    }
    return turn;
}

function rewind(control: View, turn: number) {
    const history = Array.isArray(control.history) ? control.history.filter(item => Number(obj(item).turn) <= turn) : [];
    return { ...control, history, start: Math.min(Number(control.start ?? 0), turn), pending: [], running: null };
}

type Version = { id: number; result_key: string; output_key: string; uid: number; turn: number; entry_json: string };
function versions(db: DatabaseSync, id: string): Version[] {
    return db.prepare('SELECT id,result_key,output_key,uid,turn,entry_json FROM ruby_result_versions WHERE chat_id = ? ORDER BY id').all(id) as Version[];
}
function latest(rows: Version[], turn = Infinity): Version[] {
    const byKey = new Map<string, Version>();
    for (const row of rows) if (row.turn <= turn) byKey.set(row.result_key, row);
    return [...byKey.values()];
}

export function readRuby(db: DatabaseSync, locator: CanonicalChatLocator) {
    const id = sessionId(db, locator);
    if (!id) return null;
    const state = db.prepare('SELECT control_json,book FROM ruby_chat_state WHERE chat_id = ?').get(id);
    if (!state) return null;
    const book = String(state.book);
    const currentEntries = entries(bookData(db, book));
    return { control: parse(state.control_json), book, results: latest(versions(db, id)).map(row => {
        const entry = obj(currentEntries[String(row.uid)]);
        return { key: row.result_key, uid: row.uid, name: toSafeString(entry.comment ?? row.output_key), turn: row.turn, content: toSafeString(entry.content ?? '') };
    }) };
}

export function saveRuby(db: DatabaseSync, locator: CanonicalChatLocator, control: object): void {
    const id = sessionId(db, locator);
    if (!id) throw new Error('missing_canonical_chat_session');
    db.prepare(`INSERT INTO ruby_chat_state(chat_id,control_json) VALUES (?,?)
        ON CONFLICT(chat_id) DO UPDATE SET control_json=excluded.control_json`).run(id, JSON.stringify(control));
}

function matches(value: unknown, key: string) {
    const entry = obj(value);
    return entry.comment === key || (Array.isArray(entry.key) && entry.key[0] === key);
}

function restore(all: View, row: Version, prior?: Version) {
    const current = obj(all[String(row.uid)]);
    if (prior?.id === row.id || current.content !== parse(row.entry_json).content) return false;
    if (prior) all[String(row.uid)] = { ...current, content: parse(prior.entry_json).content };
    else delete all[String(row.uid)];
    return true;
}

export function rubyTarget(db: DatabaseSync, locator: CanonicalChatLocator, outputKey: string): string {
    const state = readRuby(db, locator);
    const chat = readCanonicalChatPayload(db, locator);
    const name = state?.book || toSafeString(obj(obj(chat?.[0]).chat_metadata).world_info ?? '');
    const rows = entries(bookData(db, name));
    const id = sessionId(db, locator);
    const owned = id ? latest(versions(db, id)).filter(row => row.output_key === outputKey).map(row => row.uid) : [];
    return JSON.stringify([name, Object.entries(rows).filter(([uid, value]) => owned.includes(Number(uid)) || matches(value, outputKey))]);
}

export function publishRuby(db: DatabaseSync, locator: CanonicalChatLocator, input: { key: string; outputKey: string; turn: number; entry: Record<string, unknown>; target: string }): boolean {
    const id = sessionId(db, locator);
    const chat = id && readCanonicalChatPayload(db, locator);
    const state = readRuby(db, locator);
    if (!id || !chat || !state || rubyTarget(db, locator, input.outputKey) !== input.target) return false;
    let name = state.book;
    let book: View;
    if (!name) {
        name = `Ruby-${crypto.randomUUID()}`;
        const header = obj(chat[0]);
        const original = toSafeString(obj(header.chat_metadata).world_info ?? '');
        book = structuredClone(bookData(db, original));
    } else book = structuredClone(bookData(db, name));
    const all = entries(book);
    book.name = name;
    const owned = latest(versions(db, id));
    const old = owned.find(row => row.result_key === input.key);
    const targets = Object.keys(all).filter(uid => matches(all[uid], input.outputKey));
    if (targets.length > 1) return false;
    const uid = old?.uid ?? (targets.length ? Number(targets[0]) : Math.max(-1, ...Object.keys(all).map(Number).filter(Number.isFinite)) + 1);
    if (!Number.isSafeInteger(uid) || owned.some(row => row.uid === uid && row !== old)) return false;
    const existing = obj(all[String(uid)]);
    if (old && (!matches(existing, input.outputKey) || existing.content !== parse(old.entry_json).content)) return false;
    const entry = old ? { ...existing, content: input.entry.content, uid } : { ...existing, ...input.entry, uid };
    all[String(uid)] = entry;
    book.entries = all;
    upsertCanonicalWorldInfoBookInTransaction(db, { name, payload: book });
    db.prepare('UPDATE ruby_chat_state SET book=? WHERE chat_id=?').run(name, id);
    db.prepare('INSERT INTO ruby_result_versions(chat_id,result_key,output_key,uid,turn,entry_json) VALUES (?,?,?,?,?,?)')
        .run(id, input.key, input.outputKey, uid, input.turn, JSON.stringify(entry));
    return true;
}

export function rubyBooksForChat(db: DatabaseSync, locator: CanonicalChatLocator, chat: readonly object[], books: ServerPromptSnapshot['books']): ServerPromptSnapshot['books'] {
    const id = sessionId(db, locator);
    const state = readRuby(db, locator);
    if (!id || !state?.book) return books;
    const rows = versions(db, id);
    const valid = latest(rows, rubyTurns(chat).length);
    const book = bookData(db, state.book);
    const all = { ...entries(book) };
    const current = latest(rows);
    for (const row of current) {
        restore(all, row, valid.find(item => item.result_key === row.result_key));
    }
    const original = toSafeString(obj(obj(chat[0]).chat_metadata).world_info ?? '');
    return [...books.filter(item => item.name !== state.book && !(item.scope === 'chat' && item.name === original)),
        { name: state.book, scope: 'chat', entries: Object.values(all).map(obj) }];
}

/** Called in the chat write transaction after successful persistence. */
export function reconcileRubyChat(db: DatabaseSync, locator: CanonicalChatLocator, chat: readonly object[], previous: readonly object[] | null): void {
    const id = sessionId(db, locator);
    if (!id) return;
    const state = readRuby(db, locator);
    if (!state && !previous) {
        const parent = toSafeString(obj(obj(chat[0]).chat_metadata).main_chat ?? '');
        if (parent) {
            const source = { ...locator, sourcePath: path.join(path.dirname(locator.sourcePath), parent.endsWith('.jsonl') ? parent : `${parent}.jsonl`) };
            const sourceId = sessionId(db, source);
            const parentState = readRuby(db, source);
            if (sourceId && parentState) {
                const turn = commonTurns(readCanonicalChatPayload(db, source) ?? [], chat);
                saveRuby(db, locator, rewind(parentState.control, turn));
                const newBook = parentState.book ? `Ruby-${crypto.randomUUID()}` : '';
                if (newBook) upsertCanonicalWorldInfoBookInTransaction(db, { name: newBook, payload: { ...bookData(db, parentState.book), name: newBook } });
                db.prepare('UPDATE ruby_chat_state SET book=? WHERE chat_id=?').run(newBook, id);
                const insert = db.prepare('INSERT INTO ruby_result_versions(chat_id,result_key,output_key,uid,turn,entry_json) VALUES (?,?,?,?,?,?)');
                for (const row of versions(db, sourceId)) if (row.turn <= turn) insert.run(id, row.result_key, row.output_key, row.uid, row.turn, row.entry_json);
                if (newBook) {
                    const all = entries(bookData(db, newBook));
                    const valid = latest(versions(db, id));
                    for (const row of latest(versions(db, sourceId))) {
                        const keep = valid.find(v => v.result_key === row.result_key);
                        restore(all, row, keep);
                    }
                    const book = bookData(db, newBook); book.entries = all;
                    upsertCanonicalWorldInfoBookInTransaction(db, { name: newBook, payload: book });
                }
            }
        }
    }
    if (!state || !previous) return;
    const binding = (rows: readonly object[]) => obj(obj(rows[0]).chat_metadata).world_info ?? '';
    if (binding(previous) !== binding(chat) && binding(chat) !== state.book) {
        db.prepare('DELETE FROM ruby_result_versions WHERE chat_id=?').run(id);
        db.prepare("UPDATE ruby_chat_state SET book='' WHERE chat_id=?").run(id);
        saveRuby(db, locator, { ...rewind(state.control, 0), start: rubyTurns(chat).length });
        return;
    }
    const turn = commonTurns(previous, chat);
    if (turn === rubyTurns(previous).length && previous.length <= chat.length) return;
    saveRuby(db, locator, rewind(state.control, turn));
    if (!state.book) return;
    const rows = versions(db, id);
    const valid = latest(rows, turn);
    const book = bookData(db, state.book);
    const all = entries(book);
    let changed = false;
    for (const row of latest(rows)) {
        const prior = valid.find(item => item.result_key === row.result_key);
        if (restore(all, row, prior)) changed = true;
    }
    db.prepare('DELETE FROM ruby_result_versions WHERE chat_id=? AND turn>?').run(id, turn);
    if (changed) { book.entries = all; upsertCanonicalWorldInfoBookInTransaction(db, { name: state.book, payload: book }); }
}

export function readRubyPreference(db: DatabaseSync, ownerId: string): boolean | null {
    const row = db.prepare('SELECT enabled FROM ruby_preferences WHERE owner_id = ?').get(ownerId);
    return row ? Number(row.enabled) === 1 : null;
}

export function saveRubyPreference(db: DatabaseSync, ownerId: string, enabled: boolean): void {
    db.prepare(`INSERT INTO ruby_preferences (owner_id, enabled) VALUES (?, ?)
        ON CONFLICT(owner_id) DO UPDATE SET enabled = excluded.enabled`).run(ownerId, enabled ? 1 : 0);
}
