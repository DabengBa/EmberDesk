/** Ask the React row owner to re-evaluate frames from the chat snapshot. */
import { eventSource, event_types } from '/react/login/workspace/foundation.js';
import { FRONTEND_FRAMES_CHANGED_EVENT } from './frontend-frame.js';
export { isFrontendContent } from './frontend-frame.js';

let started = false;

/** Asks mounted rows to re-run their frame scan (mount newly eligible blocks). */
export function notifyFrontendFramesChanged() {
    document.dispatchEvent(new CustomEvent(FRONTEND_FRAMES_CHANGED_EVENT));
}

/**
 * Subscribes to the lifecycle events that can invalidate mounted frames.
 * Idempotent; safe to call once during startup.
 */
export function initFrontendFrameController() {
    if (started) {
        return;
    }
    started = true;
    [
        event_types.SETTINGS_UPDATED,
        event_types.CHAT_LOADED,
        event_types.MORE_MESSAGES_LOADED,
        event_types.MESSAGE_DELETED,
        event_types.MESSAGE_RECEIVED,
        event_types.GENERATION_ENDED,
    ].forEach(eventName => eventSource.on(eventName, notifyFrontendFramesChanged));
}
