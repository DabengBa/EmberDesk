import { DatabaseSync } from 'node:sqlite';
import { runCanonicalMigrations } from '../src/canonical-sqlite-migrations.ts';
import { readRubyPreference, saveRubyPreference, readRuby, saveRuby, rubyTarget, publishRuby, rubyBooksForChat } from '../src/ruby-store.ts';
import { writeCanonicalChatPayload } from '../src/endpoints/canonical-chat-write-service.ts';
import { getCanonicalWorldInfoBook, upsertCanonicalWorldInfoBook } from '../src/endpoints/world-info-store.ts';

test('character Ruby preference persists independently for each character', () => {
    const db = new DatabaseSync(':memory:');
    try {
        runCanonicalMigrations(db, { strict: true });
        expect(readRubyPreference(db, 'a.png')).toBeNull();
        saveRubyPreference(db, 'a.png', true);
        saveRubyPreference(db, 'b.png', false);
        expect(readRubyPreference(db, 'a.png')).toBe(true);
        expect(readRubyPreference(db, 'b.png')).toBe(false);
        saveRubyPreference(db, 'a.png', false);
        expect(readRubyPreference(db, 'a.png')).toBe(false);
    } finally {
        db.close();
    }
});

test('publication isolates the book, preserves edits and restores a valid version on rewind', () => {
    const db = new DatabaseSync(':memory:');
    const locator = { ownerType: 'character', ownerId: 'mira.png', sourcePath: 'Mira/main.jsonl' };
    const header = { chat_metadata: { world_info: 'Shared' } };
    const chat = [header, { is_user: true, mes: 'hello' }, { is_user: false, mes: 'first' }];
    const write = (target, payload) => writeCanonicalChatPayload({ db, locator: target, payload, projection: 'off', projectJsonl: () => {} });
    try {
        runCanonicalMigrations(db, { strict: true });
        upsertCanonicalWorldInfoBook(db, { name: 'Shared', payload: { name: 'Shared', entries: { 5: { uid: 5, comment: 'news', content: 'seed' }, 0: { uid: 0, comment: 'unrelated', content: 'keep' } } } });
        write(locator, chat);
        saveRuby(db, locator, { enabled: true });
        const publish = (turn, content, target = rubyTarget(db, locator, 'news')) => publishRuby(db, locator, { key: '["p","t"]', outputKey: 'news', turn, target, entry: { comment: 'news', content, constant: true } });
        expect(publish(1, 'old')).toBe(true);
        const book = readRuby(db, locator).book;
        expect(book).not.toBe('Shared');
        expect(getCanonicalWorldInfoBook(db, book).name).toBe(book);
        expect(readRuby(db, locator).results[0].uid).toBe(5);
        const manual = getCanonicalWorldInfoBook(db, book);
        manual.entries[5].disable = true;
        upsertCanonicalWorldInfoBook(db, { name: book, payload: manual });
        expect(getCanonicalWorldInfoBook(db, 'Shared').entries).toHaveProperty('0');
        const newer = [...chat, { is_user: true, mes: 'later' }, { is_user: false, mes: 'second' }];
        write(locator, newer);
        expect(publish(2, 'new')).toBe(true);
        const sorted = getCanonicalWorldInfoBook(db, book);
        expect(sorted.entries[5].disable).toBe(true);
        sorted.entries[5].order = 777;
        upsertCanonicalWorldInfoBook(db, { name: book, payload: sorted });
        expect(readRuby(db, locator).results[0].content).toBe('new');
        expect(rubyBooksForChat(db, locator, chat, []).find(b => b.name === book).entries.some(e => e.content === 'old')).toBe(true);
        const branch = { ...locator, sourcePath: 'Mira/branch.jsonl' };
        write(branch, [{ chat_metadata: { main_chat: 'main', world_info: 'Shared' } }, ...chat.slice(1)]);
        expect(readRuby(db, branch).results[0]).toMatchObject({ turn: 1, content: 'old' });
        expect(readRuby(db, branch).control).toMatchObject({ pending: [], running: null });
        expect(readRuby(db, branch).book).not.toBe(book);
        expect(readRuby(db, locator).results[0].content).toBe('new');
        saveRuby(db, locator, { enabled: true, start: 2, history: [{ turn: 2 }], pending: [{ turn: 2 }], running: null });
        write(locator, chat);
        expect(readRuby(db, locator).control).toMatchObject({ start: 1, pending: [], history: [] });
        expect(readRuby(db, locator).results[0]).toMatchObject({ turn: 1, content: 'old' });
        const stale = rubyTarget(db, locator, 'news');
        const edited = getCanonicalWorldInfoBook(db, book);
        edited.entries[readRuby(db, locator).results[0].uid].content = 'human';
        upsertCanonicalWorldInfoBook(db, { name: book, payload: edited });
        expect(publish(1, 'overwrite', stale)).toBe(false);
        expect(readRuby(db, locator).results[0].content).toBe('human');
        edited.entries[readRuby(db, locator).results[0].uid].comment = 'renamed';
        upsertCanonicalWorldInfoBook(db, { name: book, payload: edited });
        const renamed = rubyTarget(db, locator, 'news');
        edited.entries[readRuby(db, locator).results[0].uid].content = 'new edit';
        upsertCanonicalWorldInfoBook(db, { name: book, payload: edited });
        expect(publish(1, 'overwrite', renamed)).toBe(false);
        expect(publish(1, 'overwrite')).toBe(false);
        const rebound = [{ chat_metadata: { world_info: 'Another' } }, ...chat.slice(1)];
        write(locator, rebound);
        expect(rubyBooksForChat(db, locator, rebound, [{ name: 'Another', scope: 'chat', entries: [] }])[0].name).toBe('Another');
    } finally { db.close(); }
});
