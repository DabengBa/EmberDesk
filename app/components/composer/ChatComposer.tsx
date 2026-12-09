import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import * as stylex from '@stylexjs/stylex';

import { composerStyles } from '../../styles/composer.styles';
import { fileFormStyles } from '@/styles/character-contract.styles';
import { ContractIconButton } from '../contract/ContractIconButton';
import { getWorkspaceSettingsStore } from '../../stores/workspace-settings-store';

import { translate, useTranslated } from '@/compat/i18n.js';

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
        <>
                <form id="file_form" className={`wide100p displayNone ${stylex.props(fileFormStyles.form).className ?? ''}`}>
                    <div className={`file_attached ${stylex.props(fileFormStyles.attached).className ?? ''}`}>
                        <input id="file_form_input" type="file" multiple hidden />
                        <input id="embed_file_input" type="file" multiple hidden />
                        <i className="fa-solid fa-file-alt" />
                        <span className={`file_name ${stylex.props(fileFormStyles.fileName).className ?? ''}`}>File Name</span>
                        <span className={`file_size ${stylex.props(fileFormStyles.fileSize).className ?? ''}`}>File Size</span>
                        <ContractIconButton
                            id="file_form_reset"
                            type="reset"
                            className="menu_button"
                            label="Remove the file"
                            title="Remove the file"
                            icon={<i className="fa fa-times" aria-hidden="true" />}
                            nativeTitle
                        />
                    </div>
                </form>
                <div id="nonQRFormItems" {...stylex.props(composerStyles.formItems)}>
                    <div id="leftSendForm" {...stylex.props(composerStyles.leftControls)}>
                        <ContractIconButton
                            id="options_button"
                            aria-expanded="false"
                            aria-controls="options"
                            className="interactable"
                            label="Chat options"
                            title="Chat options"
                            icon={<i className="fa-solid fa-bars" aria-hidden="true" />}
                            xstyle={[composerStyles.optionsButton]}
                            nativeTitle
                            tabIndex={0}
                        />
                        <ContractIconButton
                            id="attachFile"
                            onClick={attachFile}
                            label="Attach a File"
                            title="Attach a File"
                            icon={<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M21.4 11.6l-8.9 8.9a5 5 0 0 1-7.1-7.1l8.9-8.9a3 3 0 0 1 4.2 4.2l-8.9 8.9a1 1 0 0 1-1.4-1.4l8.2-8.2" /></svg>}
                            xstyle={[composerStyles.attachButton]}
                            nativeTitle
                        />
                    </div>
                    <div className={`send_textarea_wrap ${stylex.props(composerStyles.textareaWrap).className ?? ''}`}>
                        <textarea id="send_textarea" name="text" data-i18n="[aria-label]Chat message;[no_connection_text]Not connected to API!;[connected_text]Type a message" aria-label="Chat message" aria-describedby="send_textarea_hint" placeholder={isDisconnected ? translate('Not connected to API!') : connectedPlaceholder} no_connection_text="Not connected to API!" connected_text={connectedPlaceholder} autoComplete="off" enterKeyHint="enter"
                            {...stylex.props(composerStyles.textarea, composerStyles.textareaFocus)}
                            hidden={isDisconnected}
                            style={isDisconnected ? { display: 'none' } : undefined}
                            ref={textareaRef}
                            value={snapshot.value}
                            onChange={event => composer.setComposerValue(event.currentTarget.value, selection(event.currentTarget))}
                            onSelect={event => {
                                if (event.currentTarget.value === composer.getComposerSnapshot().value) composer.updateComposerInteraction(selection(event.currentTarget));
                            }}
                            onCompositionStart={() => composer.updateComposerInteraction({ composing: true })}
                            onCompositionEnd={event => {
                                composer.setComposerValue(event.currentTarget.value, selection(event.currentTarget));
                                composer.updateComposerInteraction({ composing: false });
                            }}
                            onFocus={() => {
                                restoreFocus.current = true;
                                composer.updateComposerInteraction({ focused: true });
                            }}
                            onBlur={event => {
                                restoreFocus.current = event.relatedTarget instanceof Element && Boolean(event.relatedTarget.closest('#send_but, #mes_stop'));
                                composer.updateComposerInteraction({ focused: false, composing: false });
                            }}
                            onKeyDown={event => {
                                if (event.key === 'Enter' && event.ctrlKey && composer.getComposerSnapshot().composing) event.stopPropagation();
                            }}
                        ></textarea>
                        <div id="composer_disconnected_menu" hidden={!isDisconnected} style={isDisconnected ? undefined : { display: 'none' }} {...stylex.props(composerStyles.connectionMenu)}>
                            <small
                                id="send_textarea_hint"
                                aria-live="polite"
                                {...stylex.props(
                                    composerStyles.connectionHint,
                                    isDisconnected ? composerStyles.connectionHintVisible : composerStyles.connectionHintHidden,
                                )}
                            >{isDisconnected ? translate('Connect an API to send messages') : ''}</small>
                            {isDisconnected ? (
                                <a
                                    id="composer_connect_link"
                                    href="/settings"
                                    {...stylex.props(composerStyles.connectionHint, composerStyles.connectLink)}
                                >{translate('Connection settings →')}</a>
                            ) : null}
                        </div>
                    </div>
                    <div id="rightSendForm" {...stylex.props(composerStyles.rightControls)}>

                        <ContractIconButton
                            id="mes_stop"
                            onClick={() => { stop(); restoreInputFocus(); }}
                            className="mes_stop"
                            label="Abort request"
                            title="Abort request"
                            icon={<i className="fa-solid fa-circle-stop" aria-hidden="true" />}
                            xstyle={[composerStyles.stopButton]}
                            nativeTitle
                            tabIndex={0}
                        />
                        <ContractIconButton
                            id="send_but"
                            onClick={send}
                            className="interactable"
                            style={isDisconnected ? { display: 'none' } : undefined}
                            label="Send message"
                            title="Send a message"
                            icon={<i className="fa-solid fa-paper-plane" aria-hidden="true" />}
                            xstyle={snapshot.value.trim() ? [composerStyles.sendButton, composerStyles.sendButtonReady] : [composerStyles.sendButton]}
                            nativeTitle
                            tabIndex={0}
                        />
                    </div>
                </div>
        </>
    );
}
