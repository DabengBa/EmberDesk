import express from 'express';
import type { Request, Response } from 'express';

export type WorkspaceSettingsUpdatedEvent = {
    type: 'settings.updated';
    revision: number;
    domains?: string[];
    domainRevisions?: Record<string, number>;
    sourceTabId?: string | null;
    at?: number;
};

export type WorkspaceChatUpdatedEvent = {
    type: 'chat.updated';
    avatar: string;
    chat: string;
    previousChat?: string;
    version: string | null;
    action?: 'save' | 'rename' | 'delete' | 'generation';
    sourceTabId?: string | null;
    at?: number;
};

export type WorkspaceCharacterUpdatedEvent = {
    type: 'character.updated';
    avatar?: string;
    action?: 'create' | 'edit' | 'rename' | 'delete';
    sourceTabId?: string | null;
    at?: number;
};

export type WorkspaceRealtimeEvent =
    | WorkspaceSettingsUpdatedEvent
    | WorkspaceChatUpdatedEvent
    | WorkspaceCharacterUpdatedEvent;

const HEARTBEAT_INTERVAL_MS = 15_000;
const subscribersByUser = new Map<string, Set<Response>>();

function resolveUserHandle(request: Request): string {
    const user = request.user as (typeof request.user & { handle?: string }) | undefined;
    return user?.profile?.handle ?? user?.handle ?? 'default-user';
}

export function getRequestSourceTabId(request: Request): string | null {
    const headerTabId = typeof request.get === 'function' ? request.get('x-tab-id') : undefined;
    const raw = typeof headerTabId === 'string' && headerTabId.trim()
        ? headerTabId
        : typeof (request.body as { source_tab_id?: unknown } | undefined)?.source_tab_id === 'string'
            ? (request.body as { source_tab_id: string }).source_tab_id
            : '';
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length > 128) {
        return null;
    }
    return trimmed;
}

export function getWorkspaceSubscriberCount(userId?: string): number {
    if (userId !== undefined) {
        return subscribersByUser.get(String(userId))?.size ?? 0;
    }
    let total = 0;
    for (const set of subscribersByUser.values()) {
        total += set.size;
    }
    return total;
}

export function publishWorkspaceEvent(userId: string, event: WorkspaceRealtimeEvent): void {
    const key = String(userId || 'default-user');
    const subscribers = subscribersByUser.get(key);
    if (!subscribers || subscribers.size === 0) {
        return;
    }

    const payload = JSON.stringify({ ...event, at: event.at ?? Date.now() });
    const frame = `event: ${event.type}\ndata: ${payload}\n\n`;

    for (const response of Array.from(subscribers)) {
        if (response.writableEnded || response.destroyed) {
            subscribers.delete(response);
            continue;
        }
        try {
            response.write(frame);
        } catch {
            subscribers.delete(response);
        }
    }

    if (subscribers.size === 0) {
        subscribersByUser.delete(key);
    }
}

export const router = express.Router();

router.get('/events', (request: Request, response: Response) => {
    const userId = resolveUserHandle(request);
    response.set({
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
    });
    response.flushHeaders?.();
    response.write('retry: 2000\n\n');
    response.write(`event: connected\ndata: ${JSON.stringify({ ok: true, at: Date.now() })}\n\n`);

    let subscribers = subscribersByUser.get(userId);
    if (!subscribers) {
        subscribers = new Set();
        subscribersByUser.set(userId, subscribers);
    }
    subscribers.add(response);

    const heartbeat = setInterval(() => {
        if (response.writableEnded || response.destroyed) {
            cleanup();
            return;
        }
        try {
            response.write('event: ping\ndata: {}\n\n');
        } catch {
            cleanup();
        }
    }, HEARTBEAT_INTERVAL_MS);
    heartbeat.unref?.();

    let cleaned = false;
    function cleanup() {
        if (cleaned) return;
        cleaned = true;
        clearInterval(heartbeat);
        const set = subscribersByUser.get(userId);
        if (set) {
            set.delete(response);
            if (set.size === 0) {
                subscribersByUser.delete(userId);
            }
        }
    }

    request.once('close', cleanup);
    response.once('close', cleanup);
});
