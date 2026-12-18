import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function parseSetCookieHeader(rawHeader, domain) {
    const parts = rawHeader.split(';').map(part => part.trim()).filter(Boolean);
    if (parts.length === 0) return null;
    const eqIndex = parts[0].indexOf('=');
    if (eqIndex <= 0) return null;

    const name = parts[0].slice(0, eqIndex).trim();
    const value = parts[0].slice(eqIndex + 1).trim();
    const cookie = {
        name,
        value,
        domain,
        path: '/',
        expires: -1,
        httpOnly: false,
        secure: false,
        sameSite: 'Lax',
    };

    for (const attr of parts.slice(1)) {
        const [rawKey, ...rest] = attr.split('=');
        const key = rawKey.trim().toLowerCase();
        const attrValue = rest.join('=').trim();
        if (key === 'path' && attrValue) cookie.path = attrValue;
        else if (key === 'httponly') cookie.httpOnly = true;
        else if (key === 'secure') cookie.secure = true;
        else if (key === 'samesite') {
            const normalized = attrValue.toLowerCase();
            if (normalized === 'strict') cookie.sameSite = 'Strict';
            else if (normalized === 'none') cookie.sameSite = 'None';
            else cookie.sameSite = 'Lax';
        } else if (key === 'expires' && attrValue) {
            const parsed = Date.parse(attrValue);
            if (Number.isFinite(parsed)) cookie.expires = Math.floor(parsed / 1000);
        }
    }
    return cookie;
}

async function seedGoldenProfile(targetRoot, profile, userHandle, userPassword) {
    await fs.mkdir(targetRoot, { recursive: true });
    await execFileAsync(process.execPath, [
        'scripts/seed-dev-environment.mjs',
        '--profile', profile,
        '--data-root', path.join(targetRoot, 'data'),
        '--config', path.join(targetRoot, 'config.jsonc'),
        '--user-handle', userHandle,
        '--user-password', userPassword,
    ], { cwd: repoRoot });
}

async function syncAuthArtifacts(sourceDataRoot, targetDataRoot) {
    const cookieSecretSrc = path.join(sourceDataRoot, 'cookie-secret.txt');
    const cookieSecretDest = path.join(targetDataRoot, 'cookie-secret.txt');
    try {
        await fs.copyFile(cookieSecretSrc, cookieSecretDest);
    } catch {
        // Ignore if source cookie secret does not exist yet.
    }

    const storageSrc = path.join(sourceDataRoot, '_storage');
    const storageDest = path.join(targetDataRoot, '_storage');
    try {
        await fs.rm(storageDest, { recursive: true, force: true });
        await fs.cp(storageSrc, storageDest, { recursive: true, preserveTimestamps: true });
    } catch {
        // Ignore if source user storage is absent.
    }
}

async function captureAuthenticatedStorageState(baseURL, userHandle, userPassword, outputPath) {
    const parsedUrl = new URL(baseURL);
    const cookieJar = new Map();

    const absorbCookies = (response) => {
        const headers = typeof response.headers.getSetCookie === 'function'
            ? response.headers.getSetCookie()
            : [];
        for (const header of headers) {
            const parsed = parseSetCookieHeader(header, parsedUrl.hostname);
            if (parsed) cookieJar.set(parsed.name, parsed);
        }
    };

    const cookieHeader = () => Array.from(cookieJar.values())
        .map(cookie => `${cookie.name}=${cookie.value}`)
        .join('; ');

    const csrfResponse = await fetch(`${baseURL}/csrf-token`);
    absorbCookies(csrfResponse);
    const csrfJson = csrfResponse.ok ? await csrfResponse.json().catch(() => null) : null;
    const csrfToken = csrfJson?.token ?? csrfJson?.data?.token ?? null;

    const loginResponse = await fetch(`${baseURL}/api/users/login`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            ...(csrfToken ? { 'x-csrf-token': csrfToken } : {}),
            ...(cookieJar.size > 0 ? { Cookie: cookieHeader() } : {}),
        },
        body: JSON.stringify({ handle: userHandle, password: userPassword }),
    });
    absorbCookies(loginResponse);

    await fs.mkdir(path.dirname(outputPath), { recursive: true });
    const cookies = loginResponse.ok ? Array.from(cookieJar.values()) : [];
    await fs.writeFile(outputPath, JSON.stringify({ cookies, origins: [] }, null, 2), 'utf8');
}

export default async function globalSetup() {
    const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://127.0.0.1:${process.env.PLAYWRIGHT_PORT ?? '8000'}`;
    const dataRoot = path.resolve(repoRoot, process.env.PLAYWRIGHT_DATA_ROOT ?? '.tmp/playwright-e2e-data');
    const userHandle = process.env.PLAYWRIGHT_USER ?? 'playwright-e2e';
    const userPassword = process.env.PLAYWRIGHT_PASSWORD ?? 'playwright';
    const goldenSeedsDir = process.env.PLAYWRIGHT_GOLDEN_SEEDS_DIR
        ? path.resolve(repoRoot, process.env.PLAYWRIGHT_GOLDEN_SEEDS_DIR)
        : path.resolve(repoRoot, '.tmp/playwright-golden-seeds');
    const storageStatePath = process.env.PLAYWRIGHT_STORAGE_STATE_PATH
        ? path.resolve(repoRoot, process.env.PLAYWRIGHT_STORAGE_STATE_PATH)
        : path.resolve(repoRoot, '.tmp/playwright-storage-state.json');

    process.env.PLAYWRIGHT_GOLDEN_SEEDS_DIR = goldenSeedsDir;
    process.env.PLAYWRIGHT_STORAGE_STATE_PATH = storageStatePath;

    const smallRoot = path.join(goldenSeedsDir, 'small');
    const mediumRoot = path.join(goldenSeedsDir, 'medium');

    await Promise.all([
        seedGoldenProfile(smallRoot, 'small', userHandle, userPassword),
        seedGoldenProfile(mediumRoot, 'medium', userHandle, userPassword),
    ]);

    await Promise.all([
        syncAuthArtifacts(dataRoot, path.join(smallRoot, 'data')),
        syncAuthArtifacts(dataRoot, path.join(mediumRoot, 'data')),
        captureAuthenticatedStorageState(baseURL, userHandle, userPassword, storageStatePath),
    ]);
}
