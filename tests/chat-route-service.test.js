import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, jest, test } from '@jest/globals';

import {
    createTextMatcher,
    getPreviewMessage,
    readRecentChatPayload,
    searchChatPayload,
} from '../src/endpoints/chat-route-service.ts';

const tempRoots = [];

function makeDirectories(prefix = 'emberdesk-chat-route-service-') {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    const directories = {
        root,
        characters: path.join(root, 'characters'),
        chats: path.join(root, 'chats'),
        groupChats: path.join(root, 'group chats'),
        groups: path.join(root, 'groups'),
    };
    for (const directory of Object.values(directories)) {
        fs.mkdirSync(directory, { recursive: true });
    }
    tempRoots.push(root);
    return directories;
}

function writeFile(filePath, contents = '') {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, contents, 'utf8');
}

function createDependencies(overrides = {}) {
    return {
        fs,
        path,
        getChatInfo: jest.fn(async (filePath, additionalData = {}, withMetadata = false, matcher = null) => {
            const fileId = path.basename(filePath, '.jsonl');
            const text = fs.readFileSync(filePath, 'utf8');
            const lines = text ? text.trim().split('\n') : [];
            const messages = lines.slice(1).map(line => JSON.parse(line).mes ?? '');
            const matched = typeof matcher === 'function' ? matcher(messages) : true;

            return {
                file_id: fileId,
                file_name: `${fileId}.jsonl`,
                file_size: `${text.length} B`,
                chat_items: Math.max(lines.length - 1, 0),
                mes: messages.at(-1) ?? '[The chat is empty]',
                last_mes: fileId,
                match: matched,
                ...(withMetadata ? { chat_metadata: { title: fileId } } : {}),
                ...additionalData,
            };
        }),
        warn: jest.fn(),
        ...overrides,
    };
}

afterEach(() => {
    for (const root of tempRoots.splice(0)) {
        fs.rmSync(root, { recursive: true, force: true });
    }
    jest.restoreAllMocks();
});

describe('chat route service', () => {
    test('builds preview messages from empty and long chat text', () => {
        const suffix = 'x'.repeat(400);
        const longMessage = `prefix-${suffix}`;

        expect(getPreviewMessage()).toBe('');
        expect(getPreviewMessage('')).toBe('');
        expect(getPreviewMessage('short message')).toBe('short message');
        expect(getPreviewMessage(`<section style="${'x'.repeat(430)} > y"><h4>交接备注</h4><p>下一站：岸上档案室</p></section>`)).toBe('交接备注 下一站：岸上档案室');
        expect(getPreviewMessage('2 < 3 and 5 > 4')).toBe('2 < 3 and 5 > 4');
        expect(getPreviewMessage(longMessage)).toBe(`...${suffix}`);
    });

    test('matches all query fragments across message text while empty queries match all text', () => {
        expect(createTextMatcher('hello engine')(['Hello Ada', 'analytical engine'])).toBe(true);
        expect(createTextMatcher('hello missing')(['Hello Ada', 'analytical engine'])).toBe(false);
        expect(createTextMatcher('session 01')(['Dev Character 001 Session 04'])).toBe(false);
        expect(createTextMatcher('session 01')(['Dev Character 001 Session 01'])).toBe(true);
        expect(createTextMatcher('')(['anything'])).toBe(true);
        expect(createTextMatcher('   ')([])).toBe(true);
    });

    test('searches character chat files by message fragments and file name fallback', async () => {
        const directories = makeDirectories();
        const adaChats = path.join(directories.chats, 'Ada');
        writeFile(path.join(adaChats, 'logic-session.jsonl'), '{"chat_metadata":{}}\n{"mes":"hello analytical engine"}');
        writeFile(path.join(adaChats, 'empty-match.jsonl'), '');

        const result = await searchChatPayload({
            directories,
            query: 'logic',
            avatarUrl: 'Ada.png',
            dependencies: createDependencies(),
        });

        expect(result).toEqual([
            {
                file_name: 'logic-session',
                file_size: '54 B',
                message_count: 1,
                last_mes: 'logic-session',
                preview_message: 'hello analytical engine',
            },
        ]);
    });

    test('ignores group chat search after group chat retirement', async () => {
        const directories = makeDirectories();
        writeFile(path.join(directories.groups, 'target.json'), JSON.stringify({
            id: 'group-1',
            chats: ['shared'],
        }));
        writeFile(path.join(directories.groupChats, 'shared.jsonl'), '{"chat_metadata":{}}\n{"mes":"shared group memory"}');
        writeFile(path.join(directories.chats, 'root.jsonl'), '{"chat_metadata":{}}\n{"mes":"root chat must not leak into group search"}');

        const dependencies = createDependencies();
        const result = await searchChatPayload({
            directories,
            query: 'memory',
            groupId: 'group-1',
            dependencies,
        });

        expect(result).toEqual([]);
        expect(dependencies.getChatInfo).not.toHaveBeenCalled();
    });

    test('returns no character search results when the character chat directory is missing', async () => {
        const directories = makeDirectories();
        const dependencies = createDependencies();

        const result = await searchChatPayload({
            directories,
            query: 'anything',
            avatarUrl: 'Missing.png',
            dependencies,
        });

        expect(result).toEqual([]);
        expect(dependencies.getChatInfo).not.toHaveBeenCalled();
    });

    test('returns recent character and root chats with pinned chats first and metadata preserved', async () => {
        const directories = makeDirectories();
        writeFile(path.join(directories.characters, 'Ada.png'), 'png');
        writeFile(path.join(directories.chats, 'Ada', 'ada-old.jsonl'), '{"chat_metadata":{}}\n{"mes":"ada old"}');
        writeFile(path.join(directories.groupChats, 'group-chat.jsonl'), '{"chat_metadata":{}}\n{"mes":"group recent"}');
        writeFile(path.join(directories.groups, 'group.json'), JSON.stringify({
            id: 'group-1',
            chats: ['group-chat'],
        }));
        writeFile(path.join(directories.chats, 'root.jsonl'), '{"chat_metadata":{}}\n{"mes":"root recent"}');

        const oldDate = new Date('2026-01-01T00:00:00Z');
        const middleDate = new Date('2026-01-02T00:00:00Z');
        const newDate = new Date('2026-01-03T00:00:00Z');
        fs.utimesSync(path.join(directories.chats, 'Ada', 'ada-old.jsonl'), oldDate, oldDate);
        fs.utimesSync(path.join(directories.groupChats, 'group-chat.jsonl'), middleDate, middleDate);
        fs.utimesSync(path.join(directories.chats, 'root.jsonl'), newDate, newDate);

        const dependencies = createDependencies();
        const result = await readRecentChatPayload({
            directories,
            pinned: [{ file_name: 'ada-old.jsonl', avatar: 'Ada.png' }],
            max: 2,
            metadata: true,
            dependencies,
        });

        expect(result.map(chat => chat.file_name)).toEqual(['ada-old.jsonl', 'root.jsonl']);
        expect(result[0]).toMatchObject({ avatar: 'Ada.png', chat_metadata: { title: 'ada-old' } });
        expect(result.some(chat => chat.group === 'group-1')).toBe(false);
        expect(dependencies.getChatInfo).toHaveBeenCalledWith(expect.stringContaining('ada-old.jsonl'), { avatar: 'Ada.png' }, true);
    });
});
