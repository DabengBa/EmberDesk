import * as stylex from '@stylexjs/stylex';
import type { CompiledStyles, StyleXStyles } from '@stylexjs/stylex';
import type { MainChatMessageRecord } from '../../stores/chat-store';
import { m3ChatStyles } from '../../styles/m3-chat.styles';

export type AppendStyle = StyleXStyles | CompiledStyles | false | null | undefined;

export const appendSx = (legacyClassName: string, ...styles: ReadonlyArray<AppendStyle>) => {
    const sx = stylex.props(...styles);
    return sx.className ? `${legacyClassName} ${sx.className}` : legacyClassName;
};

export const roleBubbleStyle = (message: MainChatMessageRecord) => message.role === 'user'
    ? m3ChatStyles.userBubble
    : message.role === 'system'
        ? m3ChatStyles.systemBubble
        : m3ChatStyles.botBubble;

export const roleNameStyle = (message: MainChatMessageRecord) => message.role === 'user'
    ? m3ChatStyles.userName
    : message.role === 'system'
        ? m3ChatStyles.systemName
        : m3ChatStyles.botName;

type MessageTagRuntime = {
    subscribe: (listener: () => void) => () => void;
    getSnapshot: () => number;
    getAttributes: (avatarSrc: string) => Record<string, string>;
};
const getMessageTagRuntime = () => (globalThis as typeof globalThis & { [key: symbol]: MessageTagRuntime | undefined })[Symbol.for('emberdesk.messageTagRuntime')];

export const subscribeMessageTags = (listener: () => void) => getMessageTagRuntime()?.subscribe(listener) ?? (() => {});
export const getMessageTagRevision = () => getMessageTagRuntime()?.getSnapshot() ?? 0;
export const getMessageTagAttributes = (avatarSrc: string) => getMessageTagRuntime()?.getAttributes(avatarSrc) ?? {};

export const EMPTY_RENDER = {
    messageHtml: '',
    reasoningHtml: '',
    mediaHtml: '',
    fileHtml: '',
    biasHtml: '',
};

export function normalizeClassNames(message: MainChatMessageRecord, isLast: boolean) {
    return [
        'mes',
        ...message.rootClassNames.filter(className => className !== 'mes' && className !== 'selected'),
        ...(message.role === 'user' ? ['is_user'] : []),
        ...(message.lastInContext ? ['lastInContext'] : []),
        ...(isLast ? ['last_mes'] : []),
    ].join(' ');
}

// Native buttons dispatch their own click for Enter/Space; keep those keydowns
// from reaching the document-level interactable shim (public/scripts/keyboard.js),
// which fires a second click() on elements matching its selectors
// (.mes_button, .menu_button).
export const stopActivationKeyPropagation = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
        event.stopPropagation();
    }
};
