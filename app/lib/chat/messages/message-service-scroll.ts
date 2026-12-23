import { requireMessageShellContext } from '../message-shell-context.ts';
import { createDateWrapper } from '../../utils/time.ts';

function shell() {
    return requireMessageShellContext();
}
const state: Record<string, any> = new Proxy({} as Record<string, any>, {
    get: (_, key) => shell().state[key],
    set: (_, key, value) => {
        shell().state[key] = value;
        return true;
    },
    has: (_, key) => key in shell().state,
    ownKeys: () => Reflect.ownKeys(shell().state),
    getOwnPropertyDescriptor: (_, key) => Object.getOwnPropertyDescriptor(shell().state, key),
});
/**
 * Returns the URL of the avatar for the given character Id.
 */
export function getCharacterAvatar(characterId: number | string): string {
    const character = state.characters[characterId];
    const avatarImg = character?.avatar;
    if (!avatarImg || avatarImg === 'none') {
        return state.default_avatar;
    }
    return formatCharacterAvatar(avatarImg);
}
export function formatCharacterAvatar(characterAvatar: string): string {
    return `characters/${characterAvatar}`;
}
/**
 * Formats the title for the generation timer.
 */
export function formatGenerationTimer(
    gen_started: string | number | Date | null | undefined,
    gen_finished: string | number | Date | null | undefined,
    tokenCount: number,
    reasoningDuration: number | null = null,
    timeToFirstToken: number | null = null,
): { timerValue?: string; timerTitle?: string } {
    if (!gen_started || !gen_finished) {
        return {};
    }
    const dateFormat = 'HH:mm:ss D MMM YYYY';
    const start = createDateWrapper(gen_started);
    const finish = createDateWrapper(gen_finished);
    const seconds = finish.diff(start, 'seconds', true);
    const timerValue = `${seconds.toFixed(1)}s`;
    const timerTitle = [
        `Generation queued: ${start.format(dateFormat)}`,
        `Reply received: ${finish.format(dateFormat)}`,
        `Time to generate: ${seconds} seconds`,
        timeToFirstToken ? `Time to first token: ${timeToFirstToken / 1000} seconds` : '',
        (reasoningDuration ?? 0) > 0 ? `Time to think: ${(reasoningDuration ?? 0) / 1000} seconds` : '',
        tokenCount > 0 ? `Token rate: ${Number(tokenCount / seconds).toFixed(3)} t/s` : '',
    ].filter(x => x).join('\n').trim();
    if (isNaN(seconds) || seconds < 0) {
        return { timerValue: '', timerTitle };
    }
    return { timerValue, timerTitle };
}
/**
 * Scrolls the chat to the bottom if configured to do so.
 */
export function scrollChatToBottom({ waitForFrame }: { waitForFrame?: boolean } = {}): void {
    const doScroll = () => {
        const element = state.chatElement;
        if (element) {
            element.scrollTop = element.scrollHeight;
        }
        requestId = null;
    };
    // Do not check truthiness. requestId can loop to zero.
    if (requestId !== null) {
        cancelAnimationFrame(requestId);
    }
    if (!waitForFrame) {
        doScroll();
        return;
    }
    // This prevents layout thrashing.
    // https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame#return_value
    // https://gist.github.com/paulirish/5d52fb081b3570c81e3a#file-what-forces-layout-md
    requestId = requestAnimationFrame(() => doScroll());
}
let requestId: number | null = null;
const mainChatMessageRenderGeneration = 0;
export function scrollOnMediaLoad(renderGeneration: number = mainChatMessageRenderGeneration): void {
    if (renderGeneration !== mainChatMessageRenderGeneration) {
        return;
    }
    const started = Date.now();
    const element = state.chatElement;
    if (!element) {
        return;
    }
    const media = Array.from(element.querySelectorAll('.mes_block img, .mes_block video, .mes_block audio'));
    let mediaLoaded = 0;
    for (const currentElement of media) {
        if (currentElement instanceof HTMLImageElement) {
            if (currentElement.complete) {
                incrementAndCheck();
            } else {
                currentElement.addEventListener('load', incrementAndCheck, { once: true });
                currentElement.addEventListener('error', incrementAndCheck, { once: true });
            }
        }
        if (currentElement instanceof HTMLMediaElement) {
            if (currentElement.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
                incrementAndCheck();
            } else {
                currentElement.addEventListener('loadeddata', incrementAndCheck, { once: true });
                currentElement.addEventListener('error', incrementAndCheck, { once: true });
            }
        }
    }
    function incrementAndCheck() {
        const MAX_DELAY = 1000; // 1 second
        if ((Date.now() - started) > MAX_DELAY) {
            return;
        }
        if (renderGeneration !== mainChatMessageRenderGeneration) {
            return;
        }
        mediaLoaded++;
        if (mediaLoaded === media.length) {
            scrollChatToBottom({ waitForFrame: true });
        }
    }
}
