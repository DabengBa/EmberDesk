import fs from 'node:fs';
import path from 'node:path';
import { write as writeCharacterCardPngData } from '../src/character-card-parser.ts';
import { createAvatarPng } from './seed-dev-environment-avatar.mjs';

export async function seedCharacters(worldNames, { profile, directories, slugify, randomSentence, randomParagraphs, randomChatMessage, round, randomKeyword }) {
    const records = [];

    for (let index = 0; index < profile.characters; index++) {
        const name = `Dev Character ${String(index + 1).padStart(3, '0')}`;
        const avatar = `${slugify(name)}.png`;
        const worldName = worldNames[index % worldNames.length];
        const alternateGreetings = Array.from({ length: 1 + (index % 3) }, (_, greetingIndex) =>
            randomSentence(18 + greetingIndex * 4),
        );

        const chatFileNames = Array.from(
            { length: profile.chatsPerCharacter },
            (_, chatIndex) => `${name} Session ${String(chatIndex + 1).padStart(2, '0')}.jsonl`,
        );
        // Card `data.chat` holds the current chat basename (no .jsonl), which is
        // what opens a real conversation instead of starting an empty one.
        const currentChatName = path.basename(chatFileNames[chatFileNames.length - 1], '.jsonl');

        const characterPayload = {
            spec: 'chara_card_v2',
            spec_version: '2.0',
            // Top-level `chat` holds the current chat basename (no .jsonl); the
            // card reader maps it to character.chat, which opens that session
            // instead of starting an empty chat.
            chat: currentChatName,
            data: {
                name,
                description: randomParagraphs(2 + (index % 3)),
                scenario: randomParagraphs(1 + (index % 2)),
                first_mes: randomChatMessage(index, 2),
                mes_example: `${name}: ${randomSentence(18)}\nUser: ${randomSentence(16)}\n${name}: ${randomSentence(20)}`,
                creator_notes: randomParagraphs(1),
                tags: [`tag-${index % 8}`, `domain-${index % 5}`],
                creator: 'seed-dev-environment',
                character_version: '2.0',
                alternate_greetings: alternateGreetings,
                character_book: createCharacterBook(name, worldName, { slugify, randomParagraphs, randomKeyword }),
                extensions: {
                    talkativeness: round(0.2 + ((index % 7) * 0.11)),
                    fav: index % 9 === 0,
                    world: worldName,
                    depth_prompt: {
                        prompt: randomSentence(18),
                        depth: 2 + (index % 4),
                        role: 0,
                    },
                },
            },
        };

        fs.writeFileSync(
            path.join(directories.characters, avatar),
            writeCharacterCardPngData(createAvatarPng(index), JSON.stringify(characterPayload)),
        );

        const chatFolder = path.join(directories.chats, path.parse(avatar).name);
        await fs.promises.mkdir(chatFolder, { recursive: true });

        const chatFiles = await writeCharacterChats({ profile, index, name, chatFileNames, chatFolder, randomSentence, randomChatMessage });

        records.push({
            name,
            avatar,
            worldName,
            chatFiles,
        });
    }

    return records;
}

async function writeCharacterChats({ profile, index, name, chatFileNames, chatFolder, randomSentence, randomChatMessage }) {
    const chatFiles = [];
    for (let chatIndex = 0; chatIndex < profile.chatsPerCharacter; chatIndex++) {
        const chatName = chatFileNames[chatIndex];
        const chatHeader = {
            chat_metadata: {
                scenario: randomSentence(12),
                system_prompt: randomSentence(14),
                integrity: `seed-${index + 1}-${chatIndex + 1}`,
            },
            user_name: 'unused',
            character_name: 'unused',
        };
        const lines = [JSON.stringify(chatHeader)];

        const startedAt = Date.UTC(2026, 0, 1, 8, 0, 0) + ((index * 10) + chatIndex) * 3600000;
        for (let messageIndex = 0; messageIndex < profile.messagesPerChat; messageIndex++) {
            const isUser = messageIndex % 2 === 0;
            lines.push(JSON.stringify({
                name: isUser ? 'User' : name,
                is_user: isUser,
                is_system: false,
                mes: randomChatMessage(index + chatIndex + messageIndex),
                send_date: new Date(startedAt + messageIndex * 45000).toISOString(),
            }));
        }

        await fs.promises.writeFile(path.join(chatFolder, chatName), `${lines.join('\n')}\n`, 'utf8');
        chatFiles.push(chatName);
    }

    return chatFiles;
}

function createCharacterBook(name, worldName, { slugify, randomParagraphs, randomKeyword }) {
    return {
        name: `${name} Lorebook`,
        description: `${name} embedded lorebook`,
        extensions: {},
        scan_depth: 4,
        token_budget: 512,
        recursive_scanning: false,
        entries: [
            {
                id: 0,
                keys: [slugify(name), slugify(worldName)],
                content: randomParagraphs(2),
                comment: `${name} profile`,
                insertion_order: 0,
                enabled: true,
                selective: false,
                extensions: {},
            },
            {
                id: 1,
                keys: [randomKeyword(), randomKeyword()],
                content: randomParagraphs(2),
                comment: `${worldName} clue`,
                insertion_order: 1,
                enabled: true,
                selective: true,
                extensions: {},
            },
        ],
    };
}
