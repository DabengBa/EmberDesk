import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { getWorkspaceSettingsStore } from '../../stores/workspace-settings-store';

import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { ChatComposerFields } from './ChatComposerFields';

const settingsStore = getWorkspaceSettingsStore();
const getOnlineStatus = () => settingsStore.getState().onlineStatus;
/**
 * React owns input events and renders the shared composer service snapshot.
 * The shell passes its service instance across the bundle boundary. Existing
 * generation controls still set button visibility through the preserved IDs.
 */
type ComposerService = typeof import('../../../public/scripts/main-chat-composer-service.js');
type ComposerSnapshot = ReturnType<ComposerService['getComposerSnapshot']>;

export interface ChatComposerProps {
    composer: Pick<ComposerService, 'getComposerSnapshot' | 'subscribeComposerState' | 'setComposerValue' | 'updateComposerInteraction' | 'requestComposerFocus'>;
    submit: (submission: ComposerSnapshot) => Promise<unknown>;
    stop: () => void;
    attachFile: () => void;
}

export function ChatComposer({ composer, submit, stop, attachFile }: ChatComposerProps) {
    useTranslated('');
    const onlineStatus = useSyncExternalStore(settingsStore.subscribe, getOnlineStatus);
    const isDisconnected = onlineStatus === 'no_connection';
    const connectedPlaceholder = translate('Type a message');
    const snapshot = useSyncExternalStore(composer.subscribeComposerState, composer.getComposerSnapshot);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const focusRequest = useRef(0);
    const restoreFocus = useRef(false);

    useLayoutEffect(() => {
        const textarea = textareaRef.current;
        if (!textarea) return;
        if (focusRequest.current !== snapshot.focusRequest) {
            focusRequest.current = snapshot.focusRequest;
            textarea.focus({ preventScroll: true });
        }
        if (!snapshot.composing && (textarea.selectionStart !== snapshot.selectionStart || textarea.selectionEnd !== snapshot.selectionEnd || textarea.selectionDirection !== snapshot.selectionDirection)) {
            textarea.setSelectionRange(snapshot.selectionStart, snapshot.selectionEnd, snapshot.selectionDirection);
        }
    }, [snapshot, composer]);

    useLayoutEffect(() => {
        const textarea = textareaRef.current;
        if (!textarea) return;
        if (CSS.supports('field-sizing', 'content')) {
            textarea.style.height = 'auto';
            return;
        }
        const chat = document.getElementById('chat');
        const bottom = chat ? chat.scrollHeight - chat.scrollTop - chat.offsetHeight : 0;
        textarea.style.height = '1px';
        textarea.style.height = `${textarea.scrollHeight}px`;
        if (chat && !chat.hasAttribute('data-reply-viewport-following') && !navigator.userAgent.toLowerCase().includes('firefox')) {
            chat.scrollTop = chat.scrollHeight - chat.offsetHeight - bottom;
        }
    }, [snapshot.value, isDisconnected]);

    useEffect(() => {
        const chat = document.getElementById('chat');
        if (!chat || !CSS.supports('field-sizing', 'content')) return;
        let lastHeight = chat.offsetHeight;
        const observer = new ResizeObserver(() => {
            const height = chat.offsetHeight;
            const delta = height - lastHeight;
            if (!chat.hasAttribute('data-reply-viewport-following') && Math.abs(chat.scrollHeight - chat.scrollTop - height) > 1 && Math.abs(delta) > 1) {
                chat.scrollTop -= delta;
            }
            lastHeight = height;
        });
        observer.observe(chat);
        return () => observer.disconnect();
    }, []);

    const restoreInputFocus = () => {
        const active = document.activeElement;
        if (restoreFocus.current && (active === document.body || active?.closest('#send_but, #mes_stop'))) {
            composer.requestComposerFocus();
        }
    };
    const send = () => {
        const submission = composer.getComposerSnapshot();
        void submit(submission).catch(error => console.error('Composer submission failed', error));
        restoreInputFocus();
    };

    const selection = (textarea: HTMLTextAreaElement) => ({
        selectionStart: textarea.selectionStart,
        selectionEnd: textarea.selectionEnd,
        selectionDirection: textarea.selectionDirection,
    });
    return (
        <ChatComposerFields
            textareaRef={textareaRef}
            value={snapshot.value}
            isDisconnected={isDisconnected}
            connectedPlaceholder={connectedPlaceholder}
            attachFile={attachFile}
            selection={selection}
            composer={composer}
            restoreFocusRef={restoreFocus}
            stop={stop}
            restoreInputFocus={restoreInputFocus}
            send={send}
        />
    );
}
