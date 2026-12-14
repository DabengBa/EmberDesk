/* global structuredClone */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

import storage from 'node-persist';
import { seedCharacters } from './seed-dev-environment-characters.mjs';

import { applyCanonicalPragmas } from '../src/canonical-sqlite.ts';
import { runCanonicalMigrations } from '../src/canonical-sqlite-migrations.ts';
import { DEFAULT_USER, USER_DIRECTORY_TEMPLATE } from '../src/constants.ts';
import { canonicalConfigPath } from '../src/config-file.ts';
import { ensureCanonicalPreset } from '../src/endpoints/presets-store.ts';
import { upsertCanonicalSettingsDocument } from '../src/endpoints/settings-store.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

const options = parseCliOptions(process.argv.slice(2));
const profileName = options.profile ?? 'medium';
const profiles = {
    small: {
        characters: 12,
        worlds: 4,
        chatsPerCharacter: 2,
        messagesPerChat: 18,
    },
    medium: {
        characters: 48,
        worlds: 12,
        chatsPerCharacter: 4,
        messagesPerChat: 36,
    },
    large: {
        characters: 120,
        worlds: 24,
        chatsPerCharacter: 6,
        messagesPerChat: 60,
    },
};

const profile = profiles[profileName];
if (!profile) {
    throw new Error(`Unknown profile "${profileName}". Expected one of: ${Object.keys(profiles).join(', ')}`);
}

const defaultDataRoot = path.join(repoRoot, 'data', 'dev-local');
const dataRoot = path.resolve(repoRoot, options.dataRoot ?? defaultDataRoot);
const configPath = canonicalConfigPath(path.resolve(repoRoot, options.configPath ?? 'config.dev-local.jsonc'));
const seededUserHandle = options.userHandle ?? DEFAULT_USER.handle;
const userRoot = path.join(dataRoot, seededUserHandle);
const defaultSettingsPath = path.join(repoRoot, 'default', 'templates', 'settings-defaults.json');
const defaultSettings = JSON.parse(fs.readFileSync(defaultSettingsPath, 'utf8'));
const USER_KEY_PREFIX = 'user:';

const rng = createRng(Number(options.seed ?? 260512));
const directories = createUserDirectories(userRoot);

await fs.promises.rm(dataRoot, { recursive: true, force: true });
for (const dir of Object.values(directories)) {
    await fs.promises.mkdir(dir, { recursive: true });
}

await seedBootstrapContent();
await seedUserAccount();

const worldNames = await seedWorlds();
const characterRecords = await seedCharacters(worldNames, { profile, directories, slugify, randomSentence, randomParagraphs, randomChatMessage, round, randomKeyword });
await seedSettings(characterRecords[0]?.avatar ?? '');
await writeDevConfig();

const summary = {
    dataRoot,
    configPath,
    profile: profileName,
    counts: {
        characters: profile.characters,
        worlds: profile.worlds,
        chatsPerCharacter: profile.chatsPerCharacter,
    },
    user: options.userHandle ? { handle: options.userHandle } : null,
};

process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);

async function seedSettings(activeCharacterAvatar) {
    const settings = structuredClone(defaultSettings);
    settings.active_character = activeCharacterAvatar;
    settings.power_user = settings.power_user || {};
    // Auto-open the seeded active character so first paint exercises real chat
    // history rather than an empty chat with only the greeting.
    settings.power_user.auto_load_chat = true;
    settings.world_info = settings.world_info || {};
    settings.world_info.globalSelect = [];

    const dbPath = path.join(directories.storage, 'emberdesk.sqlite');
    await fs.promises.mkdir(path.dirname(dbPath), { recursive: true });
    const db = new DatabaseSync(dbPath);
    try {
        applyCanonicalPragmas(db);
        runCanonicalMigrations(db);
        upsertCanonicalSettingsDocument(db, {
            userId: seededUserHandle,
            payload: settings,
            expectedRevision: 0,
        });
        const defaultPreset = JSON.parse(await fs.promises.readFile(path.join(repoRoot, 'default/content/presets/openai/Default.json'), 'utf8'));
        ensureCanonicalPreset(db, { name: 'Default', payload: defaultPreset, source: 'seed' });
    } finally {
        db.close();
    }
}

async function seedBootstrapContent() {
    await copyFile(
        path.join(repoRoot, 'default', 'content', 'user.css'),
        path.join(dataRoot, '_css', 'user.css'),
    );
}

async function seedUserAccount() {
    if (!options.userHandle || !options.userPassword) {
        return;
    }

    const salt = crypto.randomBytes(16).toString('base64');
    await storage.init({
        dir: path.join(dataRoot, '_storage'),
        ttl: false,
        expiredInterval: 0,
    });
    await storage.setItem(`${USER_KEY_PREFIX}${options.userHandle}`, {
        handle: options.userHandle,
        name: options.userName ?? options.userHandle,
        created: Date.now(),
        password: crypto.scryptSync(options.userPassword.normalize(), salt, 64).toString('base64'),
        salt,
        admin: true,
        enabled: true,
    });
}

async function seedWorlds() {
    const names = [];

    for (let index = 0; index < profile.worlds; index++) {
        const name = `Dev World ${String(index + 1).padStart(2, '0')}`;
        names.push(name);
        const world = {
            entries: {},
            name,
            extensions: {
                source: 'seed-dev-environment',
                theme: pick(['fantasy', 'sci-fi', 'modern', 'post-apoc'], rng),
            },
        };

        const entryCount = 6 + (index % 4);
        for (let entryIndex = 0; entryIndex < entryCount; entryIndex++) {
            const uid = entryIndex;
            world.entries[String(uid)] = {
                uid,
                key: [slugify(name), randomKeyword(), randomKeyword()],
                keysecondary: [],
                comment: `${name} entry ${entryIndex + 1}`,
                content: randomParagraphs(2 + (entryIndex % 3)),
                constant: false,
                selective: true,
                order: 100,
                position: 0,
                disable: false,
                displayIndex: uid,
                addMemo: true,
                group: '',
                groupOverride: false,
                groupWeight: 100,
                sticky: 0,
                cooldown: 0,
                delay: 0,
                probability: 100,
                depth: 4,
                useProbability: true,
                role: null,
                vectorized: false,
                excludeRecursion: false,
                preventRecursion: false,
                delayUntilRecursion: false,
                scanDepth: null,
                caseSensitive: null,
                matchWholeWords: null,
                useGroupScoring: null,
                automationId: '',
                extensions: {},
            };
        }

        await fs.promises.writeFile(
            path.join(directories.worlds, `${sanitizeFileName(name)}.json`),
            `${JSON.stringify(world, null, 4)}\n`,
            'utf8',
        );
    }

    return names;
}

async function writeDevConfig() {
    const config = {
        dataRoot,
        listen: false,
        port: 8000,
        browserLaunch: { enabled: false },
        enableUserAccounts: true,
        whitelistMode: false,
        skipContentCheck: true,
        logging: { minLogLevel: 1 },
    };

    await fs.promises.writeFile(configPath, `${JSON.stringify(config, null, 4)}\n`, 'utf8');
}

function createUserDirectories(root) {
    const directories = {};
    for (const [key, relativePath] of Object.entries(USER_DIRECTORY_TEMPLATE)) {
        directories[key] = path.join(root, relativePath);
    }
    return directories;
}

function randomParagraphs(count) {
    return Array.from({ length: count }, () => randomSentence(28 + Math.floor(rng() * 16))).join('\n\n');
}

/**
 * Multi-paragraph chat body mixing narration, italic action beats, and quoted
 * dialogue so message rendering exercises line breaks and inline markup.
 * @param {number} variantSeed Extra entropy so repeated calls differ
 * @param {number} [maxParagraphs]
 */
function randomChatMessage(variantSeed, maxParagraphs = 3) {
    const paragraphCount = 1 + Math.floor(rng() * maxParagraphs);
    const parts = [];
    for (let index = 0; index < paragraphCount; index++) {
        const roll = rng();
        const wordCount = 14 + Math.floor(rng() * 22) + (variantSeed % 5);
        const sentence = randomSentence(wordCount).slice(0, -1);
        if (roll < 0.18) {
            parts.push(`*${sentence}*`);
        } else if (roll < 0.36) {
            parts.push(`"${sentence}," they said.`);
        } else {
            parts.push(`${sentence}.`);
        }
    }
    return parts.join('\n\n');
}

function randomSentence(wordCount) {
    const words = [];
    for (let index = 0; index < wordCount; index++) {
        words.push(randomKeyword());
    }

    const sentence = words.join(' ');
    return `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}.`;
}

function randomKeyword() {
    const syllables = [
        'al', 'be', 'cor', 'dra', 'el', 'fin', 'gor', 'hal', 'ion', 'jor',
        'kel', 'lor', 'mor', 'nar', 'or', 'pra', 'qua', 'rin', 'sol', 'tor',
        'ur', 'val', 'wen', 'xel', 'yor', 'zen',
    ];
    const partCount = 2 + Math.floor(rng() * 3);
    let result = '';
    for (let index = 0; index < partCount; index++) {
        result += pick(syllables, rng);
    }
    return result;
}

function round(value) {
    return Math.round(value * 100) / 100;
}

function slugify(value) {
    return String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function sanitizeFileName(value) {
    return String(value).replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_');
}


function pick(items, random) {
    return items[Math.floor(random() * items.length)];
}

function createRng(seed) {
    let state = seed >>> 0;
    return () => {
        state = (state * 1664525 + 1013904223) >>> 0;
        return state / 0x100000000;
    };
}

function parseCliOptions(args) {
    const options = {};
    for (let index = 0; index < args.length; index++) {
        const arg = args[index];
        if (arg === '--profile') {
            options.profile = args[++index];
            continue;
        }
        if (arg === '--data-root') {
            options.dataRoot = args[++index];
            continue;
        }
        if (arg === '--config') {
            options.configPath = args[++index];
            continue;
        }
        if (arg === '--seed') {
            options.seed = args[++index];
            continue;
        }
        if (arg === '--user-handle') {
            options.userHandle = args[++index];
            continue;
        }
        if (arg === '--user-password') {
            options.userPassword = args[++index];
            continue;
        }
        if (arg === '--user-name') {
            options.userName = args[++index];
        }
    }
    return options;
}

async function copyFile(source, target) {
    await fs.promises.mkdir(path.dirname(target), { recursive: true });
    await fs.promises.copyFile(source, target);
}
