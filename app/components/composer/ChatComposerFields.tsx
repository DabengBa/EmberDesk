import type { RefObject } from 'react';
import * as stylex from '@stylexjs/stylex';
import { IconButton, Link, Stack, Text } from '@astryxdesign/core';
import { composerStyles } from '../../styles/composer.styles';
import { fileFormStyles } from '@/styles/character-contract.styles';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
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
    useTranslated('');
    return (
        <>
            <form id="file_form" className={`wide100p displayNone ${stylex.props(fileFormStyles.form).className ?? ''}`}>
                <Stack direction="horizontal" className="file_attached" xstyle={fileFormStyles.attached}>
                    <input id="file_form_input" type="file" multiple hidden />
                    <input id="embed_file_input" type="file" multiple hidden />
                    <i className="fa-solid fa-file-alt" />
                    <Text as="span" className="file_name" xstyle={fileFormStyles.fileName}>File Name</Text>
                    <Text as="span" className="file_size" xstyle={fileFormStyles.fileSize}>File Size</Text>
                    <IconButton id="file_form_reset" type="reset" variant="ghost" className="menu_button" label={translate('Remove the file')} tooltip={translate('Remove the file')} icon={<i className="fa fa-times" aria-hidden="true" />} />
                </Stack>
            </form>
            <Stack direction="horizontal" id="nonQRFormItems" xstyle={composerStyles.formItems}>
                <Stack direction="horizontal" id="leftSendForm" xstyle={composerStyles.leftControls}>
                    <IconButton id="options_button" variant="ghost" aria-expanded="false" aria-controls="options" className="interactable" label={translate('Chat options')} tooltip={translate('Chat options')} icon={<i className="fa-solid fa-bars" aria-hidden="true" />} xstyle={[composerStyles.optionsButton]} tabIndex={0} />
                    <IconButton id="attachFile" variant="ghost" onClick={attachFile} label={translate('Attach a File')} tooltip={translate('Attach a File')} icon={<i className="fa-solid fa-paperclip" aria-hidden="true" />} xstyle={[composerStyles.attachButton]} />
                </Stack>
                <Stack className="send_textarea_wrap" xstyle={composerStyles.textareaWrap}>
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
                    <Stack direction="horizontal" id="composer_disconnected_menu" hidden={!isDisconnected} xstyle={[composerStyles.connectionMenu, !isDisconnected && composerStyles.connectionMenuHidden]}>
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
                    </Stack>
                </Stack>
                <Stack direction="horizontal" id="rightSendForm" xstyle={composerStyles.rightControls}>
                    <IconButton id="mes_stop" variant="ghost" onClick={() => { stop(); restoreInputFocus(); }} className="mes_stop" label={translate('Abort request')} tooltip={translate('Abort request')} icon={<i className="fa-solid fa-circle-stop" aria-hidden="true" />} xstyle={[composerStyles.stopButton]} tabIndex={0} />
                    <IconButton id="send_but" variant="ghost" onClick={send} className="interactable" style={isDisconnected ? { display: 'none' } : undefined} label={translate('Send message')} tooltip={translate('Send a message')} icon={<i className="fa-solid fa-paper-plane" aria-hidden="true" />} xstyle={value.trim() ? [composerStyles.sendButton, composerStyles.sendButtonReady] : [composerStyles.sendButton]} tabIndex={0} />
                </Stack>
            </Stack>
        </>
    );
}
