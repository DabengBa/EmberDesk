import type { RefObject } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Link } from '@astryxdesign/core';
import { composerStyles } from '../../styles/composer.styles';
import { fileFormStyles } from '@/styles/character-contract.styles';
import { ContractIconButton } from '../contract/ContractIconButton';
import { translate } from '../../lib/i18n/index.ts';
import { openWorkspaceSettingsDrawer } from '../../lib/settings/workspace-settings.ts';
import { buildWorkspaceRoutePath, getWorkspaceSessionStore } from '../../stores/workspace-session-store';

export interface ChatComposerFieldsProps {
    textareaRef: RefObject<HTMLTextAreaElement | null>;
    value: string;
    isDisconnected: boolean;
    connectedPlaceholder: string;
    attachFile: () => void;
    selection: (textarea: HTMLTextAreaElement) => { selectionStart: number; selectionEnd: number; selectionDirection: 'forward' | 'backward' | 'none' };
    composer: {
        setComposerValue(value: string, selection: { selectionStart: number; selectionEnd: number; selectionDirection: 'forward' | 'backward' | 'none' }): void;
        updateComposerInteraction(interaction: object): void;
        getComposerSnapshot(): { value: string; composing: boolean };
    };
    restoreFocusRef: { current: boolean };
    stop: () => void;
    restoreInputFocus: () => void;
    send: () => void;
}

export function ChatComposerFields({ textareaRef, value, isDisconnected, connectedPlaceholder, attachFile, selection, composer, restoreFocusRef, stop, restoreInputFocus, send }: ChatComposerFieldsProps) {
    return (
        <>
            <form id="file_form" className={`wide100p displayNone ${stylex.props(fileFormStyles.form).className ?? ''}`}>
                <div className={`file_attached ${stylex.props(fileFormStyles.attached).className ?? ''}`}>
                    <input id="file_form_input" type="file" multiple hidden />
                    <input id="embed_file_input" type="file" multiple hidden />
                    <i className="fa-solid fa-file-alt" />
                    <span className={`file_name ${stylex.props(fileFormStyles.fileName).className ?? ''}`}>File Name</span>
                    <span className={`file_size ${stylex.props(fileFormStyles.fileSize).className ?? ''}`}>File Size</span>
                    <ContractIconButton id="file_form_reset" type="reset" className="menu_button" label="Remove the file" title="Remove the file" icon={<i className="fa fa-times" aria-hidden="true" />} nativeTitle />
                </div>
            </form>
            <div id="nonQRFormItems" {...stylex.props(composerStyles.formItems)}>
                <div id="leftSendForm" {...stylex.props(composerStyles.leftControls)}>
                    <ContractIconButton id="options_button" aria-expanded="false" aria-controls="options" className="interactable" label="Chat options" title="Chat options" icon={<i className="fa-solid fa-bars" aria-hidden="true" />} xstyle={[composerStyles.optionsButton]} nativeTitle tabIndex={0} />
                    <ContractIconButton id="attachFile" onClick={attachFile} label="Attach a File" title="Attach a File" icon={<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M21.4 11.6l-8.9 8.9a5 5 0 0 1-7.1-7.1l8.9-8.9a3 3 0 0 1 4.2 4.2l-8.9 8.9a1 1 0 0 1-1.4-1.4l8.2-8.2" /></svg>} xstyle={[composerStyles.attachButton]} nativeTitle />
                </div>
                <div className={`send_textarea_wrap ${stylex.props(composerStyles.textareaWrap).className ?? ''}`}>
                    <textarea id="send_textarea" name="text" data-i18n="[aria-label]Chat message;[no_connection_text]Not connected to API!;[connected_text]Type a message" aria-label="Chat message" aria-describedby="send_textarea_hint" placeholder={isDisconnected ? translate('Not connected to API!') : connectedPlaceholder} no_connection_text="Not connected to API!" connected_text={connectedPlaceholder} autoComplete="off" enterKeyHint="enter"
                        {...stylex.props(composerStyles.textarea, composerStyles.textareaFocus)}
                        hidden={isDisconnected}
                        style={isDisconnected ? { display: 'none' } : undefined}
                        ref={textareaRef}
                        value={value}
                        onChange={event => composer.setComposerValue(event.currentTarget.value, selection(event.currentTarget))}
                        onSelect={event => { if (event.currentTarget.value === composer.getComposerSnapshot().value) composer.updateComposerInteraction(selection(event.currentTarget)); }}
                        onCompositionStart={() => composer.updateComposerInteraction({ composing: true })}
                        onCompositionEnd={event => { composer.setComposerValue(event.currentTarget.value, selection(event.currentTarget)); composer.updateComposerInteraction({ composing: false }); }}
                        onFocus={() => { restoreFocusRef.current = true; composer.updateComposerInteraction({ focused: true }); }}
                        onBlur={event => { restoreFocusRef.current = event.relatedTarget instanceof Element && Boolean(event.relatedTarget.closest('#send_but, #mes_stop')); composer.updateComposerInteraction({ focused: false, composing: false }); }}
                        onKeyDown={event => { if (event.key === 'Enter' && event.ctrlKey && composer.getComposerSnapshot().composing) event.stopPropagation(); }}
                    ></textarea>
                    <div id="composer_disconnected_menu" hidden={!isDisconnected} {...stylex.props(composerStyles.connectionMenu, !isDisconnected && composerStyles.connectionMenuHidden)}>
                        <small id="send_textarea_hint" aria-live="polite" {...stylex.props(composerStyles.connectionHint, isDisconnected ? composerStyles.connectionHintVisible : composerStyles.connectionHintHidden)}>{isDisconnected ? translate('Connect an API to send messages') : ''}</small>
                        {isDisconnected ? (
                            <Link
                                id="composer_connect_link"
                                href={(() => {
                                    const session = getWorkspaceSessionStore().getState();
                                    const currentPath = buildWorkspaceRoutePath({ characterAvatar: session.characterAvatar, chatId: session.chatId });
                                    return currentPath !== '/' ? `/settings?returnTo=${encodeURIComponent(currentPath)}` : '/settings';
                                })()}
                                onClick={event => {
                                    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
                                    event.preventDefault();
                                    const targetHref = event.currentTarget instanceof HTMLAnchorElement ? event.currentTarget.href : '/settings';
                                    void openWorkspaceSettingsDrawer().catch(() => {
                                        window.location.assign(targetHref);
                                    });
                                }}
                                xstyle={[composerStyles.connectionHint, composerStyles.connectLink]}
                            >{translate('Connection settings →')}</Link>
                        ) : null}
                    </div>
                </div>
                <div id="rightSendForm" {...stylex.props(composerStyles.rightControls)}>
                    <ContractIconButton id="mes_stop" onClick={() => { stop(); restoreInputFocus(); }} className="mes_stop" label="Abort request" title="Abort request" icon={<i className="fa-solid fa-circle-stop" aria-hidden="true" />} xstyle={[composerStyles.stopButton]} nativeTitle tabIndex={0} />
                    <ContractIconButton id="send_but" onClick={send} className="interactable" style={isDisconnected ? { display: 'none' } : undefined} label="Send message" title="Send a message" icon={<i className="fa-solid fa-paper-plane" aria-hidden="true" />} xstyle={value.trim() ? [composerStyles.sendButton, composerStyles.sendButtonReady] : [composerStyles.sendButton]} nativeTitle tabIndex={0} />
                </div>
            </div>
        </>
    );
}
