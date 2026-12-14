import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { applyCanonicalPragmas } from '../src/canonical-sqlite.ts';
import { runCanonicalMigrations } from '../src/canonical-sqlite-migrations.ts';
import { DEFAULT_USER } from '../src/constants.ts';
import { upsertCanonicalSettingsDocument } from '../src/endpoints/settings-store.ts';
import { ensureCanonicalPreset } from '../src/endpoints/presets-store.ts';
import { write as writeCharacterCardPngData } from '../src/character-card-parser.ts';
import { createCharacterCard, createChatMessages } from './interaction-performance-fixture.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export async function seedBaselineDataset({ baselineRoot, datasetProfile, defaultAvatarBuffer, defaultPort }) {
    const userRoot = path.join(baselineRoot, DEFAULT_USER.handle);
    const configPath = path.join(baselineRoot, 'config.jsonc');
    await fs.promises.mkdir(userRoot, { recursive: true });
    await writeConfig(configPath, baselineRoot, defaultPort);
    await seedSettings(baselineRoot);

    const charactersRoot = path.join(userRoot, 'characters');
    const chatsRoot = path.join(userRoot, 'chats');
    await fs.promises.mkdir(charactersRoot, { recursive: true });
    await fs.promises.mkdir(chatsRoot, { recursive: true });

    for (let index = 0; index < datasetProfile.characters; index++) {
        const baseName = `perf-character-${String(index + 1).padStart(4, '0')}`;
        const avatar = `${baseName}.png`;
        const payload = JSON.stringify(createCharacterCard(index));

        fs.writeFileSync(path.join(charactersRoot, avatar), writeCharacterCardPngData(defaultAvatarBuffer, payload));

        const characterChatRoot = path.join(chatsRoot, baseName);
        await fs.promises.mkdir(characterChatRoot, { recursive: true });

        for (let chatIndex = 0; chatIndex < datasetProfile.chatFilesPerCharacter; chatIndex++) {
            const chatName = `Session ${chatIndex + 1}.jsonl`;
            const messageCount = index === 4 && chatIndex === 0
                ? datasetProfile.mainChatMessagesPerFile
                : datasetProfile.chatMessagesPerFile;
            const messages = createChatMessages(index, chatIndex, messageCount);
            fs.writeFileSync(
                path.join(characterChatRoot, chatName),
                messages.map(message => JSON.stringify(message)).join('\n'),
                'utf8',
            );
        }
    }
}

export function chooseTargetAvatar(variantRoot) {
    const charactersRoot = path.join(variantRoot, DEFAULT_USER.handle, 'characters');
    const avatars = fs.readdirSync(charactersRoot)
        .filter(file => file.endsWith('.png'))
        .sort((left, right) => left.localeCompare(right));

    return avatars[Math.min(avatars.length - 1, 4)] ?? avatars[0] ?? null;
}



async function writeConfig(configPath, dataRoot, port) {
    const config = {
        dataRoot,
        listen: false,
        port,
        browserLaunch: { enabled: false },
        whitelistMode: false,
        enableUserAccounts: false,
        extensions: { enabled: false, autoUpdate: false },
        skipContentCheck: true,
        logging: { minLogLevel: 0 },
    };

    fs.writeFileSync(configPath, `${JSON.stringify(config, null, 4)}\n`, 'utf8');
}

async function seedSettings(dataRoot) {
    const sourcePath = path.join(repoRoot, 'default', 'templates', 'settings-defaults.json');
    const dbPath = path.join(dataRoot, DEFAULT_USER.handle, 'storage', 'emberdesk.sqlite');
    const settings = JSON.parse(await fs.promises.readFile(sourcePath, 'utf8'));

    await fs.promises.mkdir(path.dirname(dbPath), { recursive: true });
    const db = new DatabaseSync(dbPath);
    try {
        applyCanonicalPragmas(db);
        runCanonicalMigrations(db);
        upsertCanonicalSettingsDocument(db, {
            userId: DEFAULT_USER.handle,
            payload: settings,
            expectedRevision: 0,
        });
        const defaultPreset = JSON.parse(await fs.promises.readFile(path.join(repoRoot, 'default/content/presets/openai/Default.json'), 'utf8'));
        ensureCanonicalPreset(db, { name: 'Default', payload: defaultPreset, source: 'seed' });
    } finally {
        db.close();
    }
}

export function startServer({ configPath, dataRoot, port, env }) {
    return spawn(process.execPath, [
        'server.js',
        '--configPath', configPath,
        '--dataRoot', dataRoot,
        '--port', String(port),
        '--browserLaunchEnabled', 'false',
        '--listen', 'false',
    ], {
        cwd: repoRoot,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
    });
}

export async function waitForServerReady(server, targetUrl) {
    const startedAt = performance.now();
    let stdout = '';
    let stderr = '';

    server.stdout.setEncoding('utf8');
    server.stderr.setEncoding('utf8');
    server.stdout.on('data', chunk => {
        stdout += chunk;
    });
    server.stderr.on('data', chunk => {
        stderr += chunk;
    });

    while (performance.now() - startedAt < 120000) {
        if (server.exitCode !== null) {
            throw new Error(`Server exited early.\nSTDOUT:\n${stdout}\nSTDERR:\n${stderr}`);
        }

        try {
            const response = await fetch(targetUrl, { method: 'GET' });
            if (response.ok) {
                return;
            }
        } catch {
            // Retry until timeout.
        }

        await delay(250);
    }

    throw new Error(`Timed out waiting for server.\nSTDOUT:\n${stdout}\nSTDERR:\n${stderr}`);
}

export async function stopServer(server) {
    if (!server || server.exitCode !== null) {
        return;
    }

    if (os.platform() === 'win32') {
        server.kill();
    } else {
        server.kill('SIGTERM');
    }

    const exitedCleanly = await new Promise(resolve => {
        server.once('exit', resolve);
        setTimeout(() => resolve(false), 5000);
    });

    if (exitedCleanly !== false || server.exitCode !== null) {
        return;
    }

    server.kill('SIGKILL');
    await new Promise(resolve => {
        server.once('exit', resolve);
        setTimeout(resolve, 2000);
    });
}

export async function cloneDirectory(source, target) {
    await fs.promises.rm(target, { recursive: true, force: true });
    await fs.promises.mkdir(path.dirname(target), { recursive: true });
    await fs.promises.cp(source, target, {
        recursive: true,
        preserveTimestamps: true,
    });
}

function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}
