import { getRequestHeaders } from './request-context';
import type { UserViewModel } from '../../src/user-types';

let currentUser: UserViewModel | null = null;
let sessionTimerId: ReturnType<typeof setInterval> | null = null;

// Extend the session every 10 minutes
const SESSION_EXTEND_INTERVAL = 10 * 60 * 1000;

/**
 * Enable or disable user account handling.
 */
export async function setUserControls(isEnabled: boolean): Promise<void> {
    if (!isEnabled) {
        return;
    }

    startSessionTimer();
    await getCurrentUser();
}

/**
 * Gets the handle string of the current user.
 */
export function getCurrentUserHandle(): string {
    return currentUser?.handle || 'default-user';
}

async function getCurrentUser(): Promise<void> {
    try {
        const response = await fetch('/api/users/me', {
            headers: getRequestHeaders(),
        });

        if (!response.ok) {
            throw new Error('Failed to get current user');
        }

        currentUser = await response.json();
    } catch (error) {
        console.error('Error getting current user:', error);
    }
}

async function extendUserSession(): Promise<void> {
    try {
        const response = await fetch('/api/ping?extend=1', {
            method: 'POST',
            headers: getRequestHeaders({ omitContentType: true }),
        });

        if (!response.ok) {
            throw new Error('Ping did not succeed', { cause: response.status });
        }
    } catch (error) {
        console.error('Failed to extend user session', error);
    }
}

function startSessionTimer(): void {
    if (sessionTimerId !== null) {
        return;
    }
    sessionTimerId = setInterval(async () => {
        if (currentUser) {
            await extendUserSession();
        }
    }, SESSION_EXTEND_INTERVAL);
}

/** Test hook: clear the background session-extension interval. */
export function stopSessionTimerForTests(): void {
    if (sessionTimerId !== null) {
        clearInterval(sessionTimerId);
        sessionTimerId = null;
    }
}
