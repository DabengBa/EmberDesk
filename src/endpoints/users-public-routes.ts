import { notice, record } from '../runtime-log.ts';
import crypto from 'node:crypto';

import storage from 'node-persist';
import express from 'express';
import { deburr, toSafeString } from '../object-utils.ts';
import { RateLimiterMemory, RateLimiterRes } from 'rate-limiter-flexible';
import { getIpAddress, retryAfter } from '../express-common.ts';
import { color, Cache, getConfigValue } from '../util.ts';
import { ensureCanonicalSettingsForUser } from './settings-routes.ts';
import { KEY_PREFIX, toKey, getAccountVersion, needsSetup, getAllUserHandles } from '../user-storage.ts';
import { getUserAvatar, ensurePublicDirectoriesExist, getUserDirectories } from '../user-directories.ts';
import { getPasswordHash, getPasswordSalt } from '../user-auth.ts';
import type { UserViewModel } from '../user-types.ts';

const DISCREET_LOGIN = getConfigValue('enableDiscreetLogin', false, 'boolean');
const PREFER_REAL_IP_HEADER = getConfigValue('rateLimiting.preferRealIpHeader', false, 'boolean');
const LOGIN_POINTS = getConfigValue('rateLimiting.accountsLoginMaxAttempts', 5, 'number');
const RECOVER_POINTS = getConfigValue('rateLimiting.accountsRecoverMaxAttempts', 5, 'number');
const SETUP_POINTS = getConfigValue('rateLimiting.accountsSetupMaxAttempts', LOGIN_POINTS, 'number');
const LOCKOUT_DURATION = getConfigValue('rateLimiting.accountsLoginLockoutDuration', 300, 'number');
// Cache.set stores arbitrary values; its legacy JSDoc incorrectly restricts them to objects.
const MFA_CACHE = new Cache(5 * 60 * 1000) as Cache & { set(key: string, value: string): void };
let setupQueue = Promise.resolve();
const MIN_PASSWORD_LENGTH = 8;

const generateRecoveryCode = () => Array.from({ length: 6 }, () => crypto.randomInt(0, 10)).join('');

/**
 * Validates a password accepted by public setup/recovery flows.
 * @param {unknown} password Password candidate
 * @returns {{ valid: true } | { valid: false, error: string }}
 */
function validatePublicPassword(password: unknown): { valid: true } | { valid: false, error: string } {
    if (typeof password !== 'string' || password.length === 0) {
        return { valid: false, error: 'Missing required fields' };
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
        return { valid: false, error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long` };
    }

    return { valid: true };
}

export const router = express.Router();
const loginLimiter = new RateLimiterMemory({
    points: LOGIN_POINTS > 0 ? LOGIN_POINTS : Number.MAX_SAFE_INTEGER,
    duration: 60,
});const accountLimiter = new RateLimiterMemory({
    points: LOGIN_POINTS > 0 ? LOGIN_POINTS : Number.MAX_SAFE_INTEGER,
    duration: LOCKOUT_DURATION,
    keyPrefix: 'account:',
});
const recoverLimiter = new RateLimiterMemory({
    points: RECOVER_POINTS > 0 ? RECOVER_POINTS : Number.MAX_SAFE_INTEGER,
    duration: 300,
});
const setupLimiter = new RateLimiterMemory({
    points: SETUP_POINTS > 0 ? SETUP_POINTS : Number.MAX_SAFE_INTEGER,
    duration: 300,
    keyPrefix: 'setup:',
});

async function withSetupLock<T>(callback: () => Promise<T>): Promise<T> {
    const previous = setupQueue;
    let release: () => void = () => { throw new Error('Setup lock was not initialized'); };
    setupQueue = new Promise(resolve => {
        release = resolve;
    });

    await previous;

    try {
        return await callback();
    } finally {
        release();
    }
}

router.post('/list', async (_request, response) => {
    try {
        if (DISCREET_LOGIN) {
            return response.sendStatus(204);
        }

        /** @type {import('../user-storage.ts').User[]} */
        const users = await storage.values(x => x.key.startsWith(KEY_PREFIX));

        /** @type {Promise<import('../user-types.ts').UserViewModel>[]} */
        const viewModelPromises = users
            .filter(x => x.enabled)
            .map(user => new Promise<UserViewModel>((resolve) => {
                void getUserAvatar(user.handle).then(avatar =>
                    resolve({
                        handle: user.handle,
                        name: user.name,
                        created: user.created,
                        avatar: avatar,
                        password: !!user.password,
                    }),
                );
            }));

        const viewModels = await Promise.all(viewModelPromises);
        viewModels.sort((x, y) => (x.created ?? 0) - (y.created ?? 0));
        return response.json(viewModels);
    } catch (error) {
        console.error('User list failed:', error);
        return response.sendStatus(500);
    }
});

router.post('/login', async (request, response) => {
    try {
        if (!request.body.handle) {
            console.warn('Login failed: Missing required fields');
            return response.status(400).json({ error: 'Missing required fields' });
        }

        const ip = getIpAddress(request, PREFER_REAL_IP_HEADER);

        try {
            await loginLimiter.consume(ip);
        } catch (error) {
            if (error instanceof RateLimiterRes) {
                console.error('Login failed: Rate limited from', ip);
                return retryAfter(response, error).status(429).send({ error: 'Too many attempts. Try again later or recover your password.' });
            }
            throw error;
        }

        try {
            await accountLimiter.consume(request.body.handle);
        } catch (error) {
            if (error instanceof RateLimiterRes) {
                const lockoutSeconds = Math.ceil(error.msBeforeNext / 1000);
                console.error('Login failed: Account locked for', request.body.handle);
                return retryAfter(response, error).status(429).send({ error: `Account locked. Try again in ${lockoutSeconds} seconds.` });
            }
            throw error;
        }

        /** @type {import('../user-storage.ts').User} */
        const user = await storage.getItem(toKey(request.body.handle));

        if (!user) {
            console.error('Login failed: User', request.body.handle, 'not found');
            return response.status(403).json({ error: 'Incorrect credentials' });
        }

        if (!user.enabled) {
            console.warn('Login failed: User', user.handle, 'is disabled');
            return response.status(403).json({ error: 'User is disabled' });
        }

        if (user.password && user.password !== getPasswordHash(request.body.password, user.salt)) {
            console.warn('Login failed: Incorrect password for', user.handle);
            return response.status(403).json({ error: 'Incorrect credentials' });
        }

        if (!request.session) {
            console.error('Session not available');
            return response.sendStatus(500);
        }

        await loginLimiter.delete(ip);
        await accountLimiter.delete(request.body.handle);
        request.session.handle = user.handle;
        request.session.version = getAccountVersion(user);
        record('accounts', `Login successful: ${user.handle} from ${ip}`);
        return response.json({ handle: user.handle });
    } catch (error) {
        console.error('Login failed:', error);
        return response.sendStatus(500);
    }
});

router.post('/recover-step1', async (request, response) => {
    try {
        if (!request.body.handle) {
            console.warn('Recover step 1 failed: Missing required fields');
            return response.status(400).json({ error: 'Missing required fields' });
        }

        const ip = getIpAddress(request, PREFER_REAL_IP_HEADER);
        await recoverLimiter.consume(ip);

        /** @type {import('../user-storage.ts').User} */
        const user = await storage.getItem(toKey(request.body.handle));

        if (!user) {
            console.error('Recover step 1 failed: User', request.body.handle, 'not found');
            return response.status(404).json({ error: 'User not found' });
        }

        if (!user.enabled) {
            console.error('Recover step 1 failed: User', user.handle, 'is disabled');
            return response.status(403).json({ error: 'User is disabled' });
        }

        const mfaCode = generateRecoveryCode();
        notice(color.blue(`${user.name}, your password recovery code is: `) + color.magenta(mfaCode));
        MFA_CACHE.set(user.handle, mfaCode);
        return response.sendStatus(204);
    } catch (error) {
        if (error instanceof RateLimiterRes) {
            console.error('Recover step 1 failed: Rate limited from', getIpAddress(request, PREFER_REAL_IP_HEADER));
            return retryAfter(response, error).status(429).send({ error: 'Too many attempts. Try again later or contact your admin.' });
        }

        console.error('Recover step 1 failed:', error);
        return response.sendStatus(500);
    }
});

router.post('/recover-step2', async (request, response) => {
    try {
        if (!request.body.handle || !request.body.code) {
            console.warn('Recover step 2 failed: Missing required fields');
            return response.status(400).json({ error: 'Missing required fields' });
        }

        /** @type {import('../user-storage.ts').User} */
        const user = await storage.getItem(toKey(request.body.handle));
        const ip = getIpAddress(request, PREFER_REAL_IP_HEADER);
        const rateLimit = await recoverLimiter.get(ip);

        if (rateLimit !== null && rateLimit.consumedPoints > recoverLimiter.points) {
            throw rateLimit;
        }

        if (!user) {
            console.error('Recover step 2 failed: User', request.body.handle, 'not found');
            return response.status(404).json({ error: 'User not found' });
        }

        if (!user.enabled) {
            console.warn('Recover step 2 failed: User', user.handle, 'is disabled');
            return response.status(403).json({ error: 'User is disabled' });
        }

        const mfaCode = MFA_CACHE.get(user.handle);

        if (request.body.code !== mfaCode) {
            await recoverLimiter.consume(ip);
            console.warn('Recover step 2 failed: Incorrect code');
            return response.status(403).json({ error: 'Incorrect code' });
        }

        const passwordValidation = validatePublicPassword(request.body.newPassword);
        if (!passwordValidation.valid) {
            console.warn('Recover step 2 failed:', passwordValidation.error);
            return response.status(400).json({ error: passwordValidation.error });
        }

        if (request.body.newPassword) {
            const salt = getPasswordSalt();
            user.password = getPasswordHash(request.body.newPassword, salt);
            user.salt = salt;
            await storage.setItem(toKey(user.handle), user);
        }

        if (request.session && request.session.handle === user.handle) {
            request.session.version = getAccountVersion(user);
        }

        await recoverLimiter.delete(ip);
        MFA_CACHE.remove(user.handle);
        return response.sendStatus(204);
    } catch (error) {
        if (error instanceof RateLimiterRes) {
            console.error('Recover step 2 failed: Rate limited from', getIpAddress(request, PREFER_REAL_IP_HEADER));
            return retryAfter(response, error).status(429).send({ error: 'Too many attempts. Try again later or contact your admin.' });
        }

        console.error('Recover step 2 failed:', error);
        return response.sendStatus(500);
    }
});

/**
 * Slugifies a string for use as a user handle.
 * @param {string} text Text to slugify
 * @returns {string} Slugified text
 */
function slugify(text: unknown): string {
    return deburr(toSafeString(text ?? '').toLowerCase().trim()).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

router.get('/setup-mode', async (_request, response) => {
    try {
        if (!(await needsSetup())) {
            return response.json({ mode: 'complete' });
        }

        const handles = await getAllUserHandles();
        if (handles.length === 1) {
            const user = await storage.getItem(toKey(handles[0]));
            if (user && !user.password) {
                return response.json({ mode: 'set-password' });
            }
        }
        return response.json({ mode: 'fresh' });
    } catch (error) {
        console.error('Setup mode check failed:', error);
        return response.json({ mode: 'fresh' });
    }
});

router.post('/setup', async (request, response) => {
    try {
        const ip = getIpAddress(request, PREFER_REAL_IP_HEADER);
        try {
            await setupLimiter.consume(ip);
        } catch (error) {
            if (error instanceof RateLimiterRes) {
                console.error('Setup failed: Rate limited from', ip);
                return retryAfter(response, error).status(429).send({ error: 'Too many setup attempts. Try again later.' });
            }
            throw error;
        }

        return await withSetupLock(async () => {
            if (!(await needsSetup())) {
                console.warn('Setup rejected: already completed');
                return response.status(403).json({ error: 'Setup already completed' });
            }

            const passwordValidation = validatePublicPassword(request.body.password);
            if (!passwordValidation.valid) {
                console.warn('Setup failed:', passwordValidation.error);
                return response.status(400).json({ error: passwordValidation.error });
            }

            // Mode 1: Existing passwordless user — set password only
            const handles = await getAllUserHandles();
            if (handles.length === 1) {
                const user = await storage.getItem(toKey(handles[0]));
                if (user && !user.password) {
                    const salt = getPasswordSalt();
                    user.password = getPasswordHash(request.body.password, salt);
                    user.salt = salt;
                    await storage.setItem(toKey(user.handle), user);

                    if (!request.session) {
                        console.error('Session not available');
                        return response.sendStatus(500);
                    }

                    request.session.handle = user.handle;
                    request.session.version = getAccountVersion(user);
                    record('accounts', `Password set for existing user: ${user.handle}`);
                    return response.json({ handle: user.handle });
                }
            }

            // Mode 2: Fresh deploy — create new admin account
            if (!request.body.handle) {
                console.warn('Setup failed: Missing required fields');
                return response.status(400).json({ error: 'Missing required fields' });
            }

            const handle = slugify(request.body.handle);

            if (!handle) {
                console.warn('Setup failed: Invalid handle');
                return response.status(400).json({ error: 'Invalid handle' });
            }

            if (handles.some(x => x === handle)) {
                console.warn('Setup failed: User already exists');
                return response.status(409).json({ error: 'User already exists' });
            }

            const salt = getPasswordSalt();
            const password = getPasswordHash(request.body.password, salt);

            const newUser = {
                handle: handle,
                name: request.body.name || handle,
                created: Date.now(),
                password: password,
                salt: salt,
                admin: true,
                enabled: true,
            };

            await storage.setItem(toKey(handle), newUser);

            record('accounts', `Creating data directories for ${newUser.handle}`);
            await ensurePublicDirectoriesExist();
            const directories = getUserDirectories(newUser.handle);
            try {
                const bootstrap = await ensureCanonicalSettingsForUser(directories, newUser.handle);
                if (!Reflect.get(Object(bootstrap), 'ok')) {
                    console.warn('Failed to bootstrap canonical settings for', newUser.handle, Reflect.get(Object(bootstrap), 'reason') ?? bootstrap);
                }
            } catch (error) {
                console.warn('Failed to bootstrap canonical settings for', newUser.handle, error);
            }

            if (!request.session) {
                console.error('Session not available');
                return response.sendStatus(500);
            }

            request.session.handle = newUser.handle;
            request.session.version = getAccountVersion(newUser);
            record('accounts', `Setup completed for admin: ${newUser.handle}`);
            return response.json({ handle: newUser.handle });
        });
    } catch (error) {
        console.error('Setup failed:', error);
        return response.sendStatus(500);
    }
});
