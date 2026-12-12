/**
 * Frontend-frame lifecycle adapter for React main-chat rows.
 *
 * The DOM algorithm lives in public/scripts/frontend-frame.js (framework-free,
 * DOM-marker state). The workspace entry supplies live settings and event
 * emission; this adapter owns the row-level lifecycle effect:
 *
 *   finalized non-streaming row → inline frames inside `.mes_text`
 *   streaming row               → nothing mounts; `.mes_text` innerHTML is
 *                                 rewritten per token, so an iframe there would
 *                                 be destroyed mid-render. The source stays
 *                                 visible until the row finalizes. NOTE:
 *                                 streaming rows keep `state === 'finalized'` —
 *                                 the real signal is
 *                                 `snapshot.streaming.activeMessageId`, not
 *                                 the message state field.
 *   depth ineligible            → never mount (pre-insertion eligibility, not
 *                                 mount-then-remove)
 *   editing / error / etc       → nothing mounts; leftovers removed
 *   every commit                → self-healing re-scan (React may rewrite the
 *                                 dangerouslySetInnerHTML subtree on any commit)
 *   FRONTEND_FRAMES_CHANGED_EVENT → re-render so every mounted row re-scans
 *                              when the shell controller invalidates frames
 */

import { useEffect, useReducer, type RefObject } from 'react';
import * as stylex from '@stylexjs/stylex';
import {
    FRONTEND_FRAMES_CHANGED_EVENT,
    computeDepthEligible,
    mountFrontendFrames,
    normalizeFrontendFramesSettings,
    unmountFrontendFrames,
} from '../../public/scripts/frontend-frame.js';
import { translate } from './i18n.js';
import { m3FrameStyles } from '@/styles/m3-chat.styles';
import { getMainChatSnapshot } from '../stores/chat-store';
import type { MainChatMessageRecord } from '../stores/chat-store';

const framePresentationClasses = {
    slot: stylex.props(m3FrameStyles.frameSlot).className,
    iframe: stylex.props(m3FrameStyles.frameIframe).className,
    codeToggle: stylex.props(m3FrameStyles.codeCollapseToggle).className,
};

interface FrontendFrameRuntime {
    getSettings(): unknown;
    emit(eventName: string, frameId: string): void;
}

let runtime: FrontendFrameRuntime | undefined;

export async function installFrontendFrameRuntime(): Promise<void> {
    // Reuse the native state and event bus initialized by workspace startup.
    const powerUserPath = new URL('/scripts/power-user.js', location.href).href;
    const eventsPath = new URL('/scripts/events.js', location.href).href;
    const [{ power_user }, { eventSource }] = await Promise.all([
        import(/* @vite-ignore */ powerUserPath),
        import(/* @vite-ignore */ eventsPath),
    ]);
    runtime = {
        getSettings: () => power_user.frontend_frames,
        emit: (eventName, frameId) => eventSource.emit(eventName, frameId),
    };
}

function buildFrameContext(messageId: string, frameIdSeed: string) {
    const snapshot = getMainChatSnapshot();
    // A splice can publish new indices before React flushes the previous
    // commit's effects. Only the commit owning this index may update frames.
    if (snapshot.messagesById[messageId]?.uid !== frameIdSeed) {
        return null;
    }
    const settings = normalizeFrontendFramesSettings(runtime?.getSettings());
    const renderedIds: readonly (string | number)[] = snapshot.window.visibleMessageIds.length > 0
        ? snapshot.window.visibleMessageIds
        : snapshot.orderedMessageIds;
    const isSystemById: Record<string, boolean> = {};
    for (const id of renderedIds) {
        isSystemById[id] = snapshot.messagesById[id]?.role === 'system';
    }
    // A turn starts at a user message and includes all replies until the next one.
    // Count from the tail, including user rows hidden behind summary cards.
    let newerTurns = 0;
    for (let i = renderedIds.length - 1; i >= 0; i--) {
        const id = String(renderedIds[i]);
        if (id === messageId) break;
        if (snapshot.messagesById[id]?.role === 'user') newerTurns++;
    }
    const streaming = snapshot.streaming;
    return {
        settings,
        deferred: newerTurns >= settings.auto_turns || snapshot.turnSummaries.some(turn => turn.coveredMessageIds.includes(messageId)),
        eligible: computeDepthEligible({
            messageId,
            renderedIds,
            isSystemById,
            depth: settings.depth,
            depthIgnoreHidden: settings.depth_ignore_hidden,
        }),
        // The row being written by the live streaming transport. Row `state`
        // stays 'finalized' while tokens arrive — this is the authoritative
        // per-row streaming signal.
        isStreamingRow: streaming.activeMessageId === messageId
            && (streaming.phase === 'connecting' || streaming.phase === 'streaming'),
        messageId,
        // UID-scoped identity survives the chat index shifts that splices cause.
        frameIdSeed: frameIdSeed || messageId,
        presentationClasses: framePresentationClasses,
        emit: (eventName: string, frameId: string) => {
            try {
                runtime?.emit(eventName, frameId);
            } catch {
                // event emission is best-effort
            }
        },
        translate,
    };
}

/**
 * Mounts/unmounts frontend frames for one React main-chat row.
 * @param rowRef Ref to the row root (`.mes`) element — frames live inside
 *               `.mes_text` of finalized rows only
 * @param message Owning message record (drives the state guard)
 */
export function useFrontendFrames(
    rowRef: RefObject<HTMLDivElement | null>,
    message: MainChatMessageRecord,
) {
    const [, bumpEpoch] = useReducer((value: number) => value + 1, 0);

    useEffect(() => {
        const handler = () => bumpEpoch();
        document.addEventListener(FRONTEND_FRAMES_CHANGED_EVENT, handler);
        return () => document.removeEventListener(FRONTEND_FRAMES_CHANGED_EVENT, handler);
    }, []);

    useEffect(() => {
        const rowEl = rowRef.current;
        if (!rowEl) {
            return;
        }
        const mesTextEl = rowEl.querySelector('.mes_text');
        if (!mesTextEl?.querySelector('pre, .ed-frontend-frame, .ed-code-collapse-toggle')) return;
        const ctx = buildFrameContext(message.id, message.uid);
        if (!ctx) {
            return;
        }
        // Live streaming rows mount nothing; editing and error rows likewise.
        // Every branch only ever tears leftover frames down.
        const streamingRow = ctx.isStreamingRow || message.state === 'streaming';
        const mountable = !streamingRow && message.state === 'finalized' && !message.editing;
        if (mesTextEl instanceof HTMLElement) {
            if (mountable) {
                mountFrontendFrames(mesTextEl, ctx);
            } else {
                unmountFrontendFrames(mesTextEl);
            }
        }
    });
}
