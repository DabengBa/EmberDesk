import { memo, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { MouseEvent } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Button, CheckboxInput, Stack, Text } from '@astryxdesign/core';
import type { MainChatCommands } from '../../lib/workspace/commands';
import type { MainChatMessageRecord } from '../../stores/chat-store';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { useFrontendFrames } from '../../lib/frontend-frames/index';
import { getWorkspaceBulkDeleteController } from '../../lib/dialogue-service';
import { m3ChatStyles } from '../../styles/m3-chat.styles';
import {
    appendSx,
    roleBubbleStyle,
    roleNameStyle,
    EMPTY_RENDER,
    normalizeClassNames,
    stopActivationKeyPropagation,
    subscribeMessageTags,
    getMessageTagRevision,
    getMessageTagAttributes,
} from './message-row-presentation';
import { StaticHtml, DraftTextarea, MacroHelp } from './MainChatMessageRowFragments';
import { AppIcon } from '@/components/icons/AppIcon';

// Clicks inside the reasoning disclosure must not bubble to document-level
// delegated handlers. The inner controls each call event.stopPropagation() in
// their React onClick, which already blocks document-level delegated handlers
// (React dispatches at the mount root); the legacy reasoning handlers also
// early-return for React-owned rows via isReactMainChatMessageRow. A native
// stopPropagation on <details> would additionally swallow the event before it
// reaches the React root, killing every onClick inside — so none is attached.

function editActionButtonProps(icon: string, label: string) {
    return {
        type: 'button' as const,
        variant: 'ghost' as const,
        size: 'sm' as const,
        isIconOnly: true,
        icon: <AppIcon name={icon} />,
        tooltip: label,
        'data-i18n': `[title]${label};[aria-label]${label}`,
        tabIndex: 0,
        onKeyDown: stopActivationKeyPropagation,
    };
}

function MessageActionShell({
    message,
    commands,
}: {
    message: MainChatMessageRecord;
    commands?: MainChatCommands;
}) {
    useTranslated('');
    const messageUid = message.uid;
    const canAddressMessage = Boolean(messageUid);
    const hintRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLElement>(null);
    const [openUpward, setOpenUpward] = useState(false);

    useLayoutEffect(() => {
        if (!message.actionsExpanded) {
            setOpenUpward(false);
            return;
        }
        const hintEl = hintRef.current;
        const menuEl = menuRef.current;
        if (!hintEl || !menuEl) return;
        const hintRect = hintEl.getBoundingClientRect();
        const menuHeight = menuEl.getBoundingClientRect().height || 140;
        const chatRect = hintEl.closest('#chat')?.getBoundingClientRect();
        const containerBottom = Math.min(chatRect?.bottom ?? window.innerHeight, window.innerHeight);
        const containerTop = Math.max(chatRect?.top ?? 0, 0);
        const spaceBelow = containerBottom - hintRect.bottom - 8;
        const spaceAbove = hintRect.top - containerTop - 8;
        setOpenUpward(spaceBelow < menuHeight && spaceAbove > spaceBelow);
    }, [message.actionsExpanded]);
    const startEditing = () => {
        if (canAddressMessage) {
            void commands?.toggleMessageActionsShell({ kind: 'close' });
            void commands?.startMessageEdit(messageUid);
        }
    };
    const copyMessage = () => {
        if (canAddressMessage) {
            void commands?.copyMessage(messageUid);
        }
    };
    const deleteMessage = () => {
        if (canAddressMessage) {
            void commands?.deleteMessage(messageUid);
        }
    };
    const closeActionsMenu = () => {
        void commands?.toggleMessageActionsShell({ kind: 'close' });
    };
    const openActionsMenu = () => {
        if (canAddressMessage) {
            void commands?.toggleMessageActionsShell({ kind: 'open', messageId: messageUid });
        }
    };

    useEffect(() => {
        if (!message.actionsExpanded) {
            return;
        }
        const menu = menuRef.current;
        if (!menu) {
            return;
        }
        const firstVisible = Array.from(menu.querySelectorAll<HTMLElement>('.mes_button'))
            .find(element => element.offsetParent !== null);
        firstVisible?.focus();
    }, [message.actionsExpanded]);

    // Legacy welcome.css hid action buttons on assistant welcome messages via
    // `#chat .mes[type="assistant_message"] .mes_button`. Preserve it structurally.
    const assistantMessage = message.extraType === 'assistant_message';

    return (
        <Stack
            direction="horizontal"
            className={appendSx('mes_buttons', m3ChatStyles.actions, m3ChatStyles.mobileActions, m3ChatStyles.documentHiddenActions, m3ChatStyles.actionStripPresentation, m3ChatStyles.openMenuActions, (message.editing || assistantMessage) && m3ChatStyles.hidden)}
            role="presentation"
            onKeyDown={event => {
                if (event.key === 'Escape' && message.actionsExpanded) {
                    event.preventDefault();
                    event.stopPropagation();
                    closeActionsMenu();
                    hintRef.current?.focus();
                }
            }}
        >
            <Button
                type="button"
                variant="ghost"
                size="sm"
                isIconOnly
                ref={hintRef}
                tooltip={translate('Message Actions')}
                label={translate('Message Actions')}
                icon={<AppIcon name="ellipsis" />}
                className={appendSx('mes_button extraMesButtonsHint', m3ChatStyles.actionButton, m3ChatStyles.actionHint)}
                data-i18n="[title]Message Actions;[aria-label]Message Actions"
                aria-haspopup="true"
                tabIndex={0}
                aria-expanded={message.actionsExpanded}
                onClick={event => {
                    event.stopPropagation();
                    openActionsMenu();
                }}
                onKeyDown={stopActivationKeyPropagation}
            />
            <Stack
                ref={menuRef}
                role="presentation"
                className={appendSx(
                    message.actionsExpanded ? 'extraMesButtons visible' : 'extraMesButtons',
                    m3ChatStyles.extraActions,
                    message.actionsExpanded ? m3ChatStyles.extraActionsVisible : m3ChatStyles.hidden,
                    message.actionsExpanded && m3ChatStyles.shownFlex,
                    message.actionsExpanded && openUpward && m3ChatStyles.extraActionsUpward,
                )}
                onClick={event => {
                    if ((event.target as HTMLElement | null)?.closest?.('.mes_button')) {
                        closeActionsMenu();
                    }
                }}
            >
                <Stack as="span" className={appendSx('mes_menu_group mes_menu_group_ext', m3ChatStyles.menuGroup, m3ChatStyles.extensionMenuGroup)}>
                    <Button type="button" variant="ghost" size="sm" tooltip={translate('Translate message')} label={translate('Translate message')} icon={<AppIcon name="language" size="sm" />} className={appendSx('mes_button mes_translate', m3ChatStyles.actionButton, m3ChatStyles.menuActionButton, m3ChatStyles.translateAction)} data-i18n="[title]Translate message;[aria-label]Translate message" aria-label={translate('Translate message')} tabIndex={0} onKeyDown={stopActivationKeyPropagation}>
                        <Text as="span" type="inherit" className={appendSx('mes_menu_label', m3ChatStyles.menuLabel)}>{translate('Translate message')}</Text>
                    </Button>
                    <Button type="button" variant="ghost" size="sm" tooltip={translate('Generate Image')} label={translate('Generate Image')} icon={<AppIcon name="paintbrush" size="sm" />} className={appendSx('mes_button sd_message_gen', m3ChatStyles.actionButton, m3ChatStyles.menuActionButton, m3ChatStyles.generateImageAction)} data-i18n="[title]Generate Image;[aria-label]Generate Image" aria-label={translate('Generate Image')} tabIndex={0} onKeyDown={stopActivationKeyPropagation}>
                        <Text as="span" type="inherit" className={appendSx('mes_menu_label', m3ChatStyles.menuLabel)}>{translate('Generate Image')}</Text>
                    </Button>
                    <Button type="button" variant="ghost" size="sm" tooltip={translate('Narrate')} label={translate('Narrate')} icon={<AppIcon name="bullhorn" size="sm" />} className={appendSx('mes_button mes_narrate', m3ChatStyles.actionButton, m3ChatStyles.menuActionButton, m3ChatStyles.narrateAction)} data-i18n="[title]Narrate;[aria-label]Narrate" aria-label={translate('Narrate')} tabIndex={0} onKeyDown={stopActivationKeyPropagation}>
                        <Text as="span" type="inherit" className={appendSx('mes_menu_label', m3ChatStyles.menuLabel)}>{translate('Narrate')}</Text>
                    </Button>
                </Stack>
                <Stack as="span" className={appendSx('mes_menu_group', m3ChatStyles.menuGroup, m3ChatStyles.menuGroupDivider)}>
                    <Button type="button" variant="ghost" size="sm" tooltip={translate('Prompt')} label={translate('Prompt')} icon={<AppIcon name="square-poll-horizontal" size="sm" />} className={appendSx('mes_button mes_prompt', m3ChatStyles.actionButton, m3ChatStyles.menuActionButton, !message.promptButtonVisible && m3ChatStyles.hidden)} data-i18n="[title]Prompt;[aria-label]Prompt" aria-label={translate('Prompt')} tabIndex={0} onKeyDown={stopActivationKeyPropagation}>
                        <Text as="span" type="inherit" className={appendSx('mes_menu_label', m3ChatStyles.menuLabel)}>{translate('Prompt')}</Text>
                    </Button>
                    <Button type="button" variant="ghost" size="sm" tooltip={translate('Create branch')} label={translate('Create branch')} icon={<AppIcon name="code-branch" size="sm" />} className={appendSx('mes_button mes_create_branch', m3ChatStyles.actionButton, m3ChatStyles.menuActionButton)} data-i18n="[title]Create Branch;[aria-label]Create branch" aria-label={translate('Create branch')} tabIndex={0} onKeyDown={stopActivationKeyPropagation}>
                        <Text as="span" type="inherit" className={appendSx('mes_menu_label', m3ChatStyles.menuLabel)}>{translate('Create branch')}</Text>
                    </Button>
                </Stack>

                <Stack as="span" className={appendSx('mes_menu_group', m3ChatStyles.menuGroup, m3ChatStyles.menuGroupDivider)}>
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className={appendSx('mes_button mes_copy', m3ChatStyles.actionButton, m3ChatStyles.menuActionButton)}
                        tooltip={translate('Copy')}
                        label={translate('Copy')}
                        icon={<AppIcon name="copy" size="sm" />}
                        data-i18n="[title]Copy;[aria-label]Copy"
                        aria-label={translate('Copy')}
                        tabIndex={0}
                        onPointerUp={event => event.stopPropagation()}
                        onClick={event => {
                            event.stopPropagation();
                            copyMessage();
                        }}
                        onKeyDown={stopActivationKeyPropagation}
                    >
                        <Text as="span" type="inherit" className={appendSx('mes_menu_label', m3ChatStyles.menuLabel)}>{translate('Copy')}</Text>
                    </Button>
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className={appendSx('mes_button mes_edit_delete', m3ChatStyles.actionButton, m3ChatStyles.menuActionButton, m3ChatStyles.destructiveAction)}
                        tooltip={translate('Delete this message')}
                        label={translate('Delete this message')}
                        icon={<AppIcon name="trash-can" size="sm" />}
                        data-i18n="[title]Delete this message;[aria-label]Delete this message"
                        aria-label={translate('Delete this message')}
                        tabIndex={0}
                        onClick={event => {
                            event.stopPropagation();
                            deleteMessage();
                        }}
                        onKeyDown={stopActivationKeyPropagation}
                    >
                        <Text as="span" type="inherit" className={appendSx('mes_menu_label', m3ChatStyles.menuLabel)}>{translate('Delete this message')}</Text>
                    </Button>
                </Stack>
            </Stack>
            <Button
                type="button"
                variant="ghost"
                size="sm"
                isIconOnly
                icon={<AppIcon name="pencil" />}
                className={appendSx('mes_button mes_edit', m3ChatStyles.actionButton)}
                tooltip={translate('Edit')}
                label={translate('Edit')}
                data-i18n="[title]Edit;[aria-label]Edit"
                tabIndex={0}
                onClick={event => {
                    event.stopPropagation();
                    startEditing();
                }}
                onKeyDown={stopActivationKeyPropagation}
            />
        </Stack>
    );
}

export const MainChatMessageRow = memo(function MainChatMessageRow({
    message,
    commands,
    isLast = false,
    turnCard,
}: {
    message: MainChatMessageRecord;
    commands?: MainChatCommands;
    isLast?: boolean;
    turnCard?: { turnId: string; position: 'single' | 'start' | 'middle' | 'end' };
}) {
    const render = { ...EMPTY_RENDER, ...message.render };
    const numericMessageId = Number(message.id);
    const canSelectBulkMessage = Number.isInteger(numericMessageId) && numericMessageId >= 0;
    const messageUid = message.uid;
    const canAddressMessage = Boolean(messageUid);
    const editAction = (action: () => void) => (event: MouseEvent<HTMLButtonElement>) => {
        event.stopPropagation();
        if (canAddressMessage) action();
    };
    const bulkController = getWorkspaceBulkDeleteController();
    const bulk = useSyncExternalStore(bulkController.subscribe, bulkController.getSnapshot);
    const bulkSelected = bulk.active && bulk.selected !== null && canSelectBulkMessage && numericMessageId >= bulk.selected;
    const roleAttributes = {
        mesid: message.id,
        ch_name: message.name,
        is_user: message.role === 'user' ? 'true' : 'false',
        is_system: message.role === 'system' ? 'true' : 'false',
        title: message.title || undefined,
        type: message.extraType || undefined,
    };
    const hasReasoning = render.reasoningHtml !== '' || message.reasoningEditing;
    const rowRef = useRef<HTMLDivElement>(null);
    useFrontendFrames(rowRef, message);
    const avatarSrc = message.avatarUrl || 'img/No-Image-Placeholder.svg';
    const [failedAvatarSrc, setFailedAvatarSrc] = useState<string | null>(null);
    const avatarFailed = failedAvatarSrc === avatarSrc;
    useSyncExternalStore(subscribeMessageTags, getMessageTagRevision, getMessageTagRevision);
    const messageTagAttributes = avatarFailed ? {} : getMessageTagAttributes(avatarSrc);
    const setReasoningOpen = (open: boolean) => {
        if (canAddressMessage && hasReasoning) {
            void commands?.setMessageReasoningOpen(messageUid, open);
        }
    };
    const startReasoningEdit = () => {
        if (canAddressMessage) {
            void commands?.startMessageReasoningEdit(messageUid);
        }
    };
    const copyReasoning = () => {
        if (canAddressMessage) {
            void commands?.copyMessageReasoning(messageUid);
        }
    };
    const commitReasoningEdit = () => {
        if (canAddressMessage) {
            void commands?.commitMessageReasoningEdit(messageUid);
        }
    };
    const cancelReasoningEdit = () => {
        if (canAddressMessage) {
            void commands?.cancelMessageReasoningEdit(messageUid);
        }
    };
    const deleteReasoning = () => {
        if (canAddressMessage) {
            void commands?.deleteMessageReasoning(messageUid);
        }
    };

    return (
        <Stack
            direction="horizontal"
            ref={rowRef}
            role="presentation"
            {...roleAttributes}
            {...messageTagAttributes}
            className={appendSx(
                `${normalizeClassNames(message, isLast)}${bulkSelected ? ' selected' : ''}`,
                m3ChatStyles.row,
                m3ChatStyles.openMenuRow,
                m3ChatStyles.documentRow,
                m3ChatStyles.documentLastRow,
                message.rootClassNames.includes('smallSysMes') && m3ChatStyles.rowSmallSystem,
                message.rootClassNames.includes('last_mes') && m3ChatStyles.rowCompact,
                turnCard && m3ChatStyles.turnCard,
                turnCard && turnCard.position !== 'single' && turnCard.position !== 'start' && m3ChatStyles.turnCardMiddle,
                turnCard && (turnCard.position === 'single' || turnCard.position === 'start') && m3ChatStyles.turnCardStart,
                turnCard?.position === 'single' && m3ChatStyles.turnCardSingle,
                turnCard?.position === 'end' && m3ChatStyles.turnCardEnd,
                turnCard && m3ChatStyles.turnCardSurface,
                m3ChatStyles.bubbleRow,
                m3ChatStyles.bubbleUserRow,
                bulkSelected && m3ChatStyles.rowSelected,
            )}
            data-main-chat-message-row-owner="react"
            data-main-chat-message-row={message.id}
            data-main-chat-message-row-state={message.state}
            data-turn-card={turnCard?.turnId}
            data-turn-card-position={turnCard?.position}
            data-reasoning-state={message.reasoningState ?? undefined}
            data-media-display={message.mediaDisplay ?? undefined}
            onClick={event => {
                if (!bulk.active || bulk.busy || !canSelectBulkMessage) return;
                event.stopPropagation();
                commands?.selectBulkMessage?.(numericMessageId);
            }}
            onClickCapture={event => {
                if (message.actionsExpanded
                    && !(event.target as HTMLElement | null)?.closest?.('.extraMesButtons, .extraMesButtonsHint')) {
                    void commands?.toggleMessageActionsShell({ kind: 'close' });
                }
            }}
        >
            <Stack className={appendSx('for_checkbox', bulk.active ? m3ChatStyles.hidden : m3ChatStyles.shownBlock)} />
            <CheckboxInput label={translate('Select message')} isLabelHidden className={appendSx('del_checkbox', m3ChatStyles.bulkCheckbox, bulk.active ? m3ChatStyles.shownGrid : m3ChatStyles.hidden)} data-i18n="[aria-label]Select message" aria-label="Select message" value={bulkSelected} isDisabled={bulk.busy || !canSelectBulkMessage} isReadOnly />
            <Stack className={appendSx('mesAvatarWrapper', m3ChatStyles.avatarColumn, m3ChatStyles.documentHiddenAvatar, isLast && m3ChatStyles.avatarColumnLast)}>
                <Stack className={appendSx('avatar', m3ChatStyles.avatar)}>
                    {avatarFailed ? (
                        <Stack className="missing-avatar"><AppIcon name="user-slash" /></Stack>
                    ) : (
                        <img
                            {...stylex.props(m3ChatStyles.avatarImage)}
                            src={avatarSrc}
                            alt={message.name}
                            onError={() => setFailedAvatarSrc(avatarSrc)}
                        />
                    )}
                </Stack>
                <Text as="div" type="inherit" className={appendSx('mes_timer', m3ChatStyles.timer)} {...{ title: message.timerTitle || undefined }}>{message.timer}</Text>
            </Stack>
            <Stack className={appendSx('mes_block', m3ChatStyles.block, m3ChatStyles.documentBlock, m3ChatStyles.openMenuBlock, roleBubbleStyle(message), turnCard && m3ChatStyles.turnCardBlock, turnCard && message.role === 'user' && m3ChatStyles.turnCardUserBlock)}>
                <Stack direction="horizontal" className={appendSx('ch_name', m3ChatStyles.nameRow, m3ChatStyles.documentNameRow)}>
                    <Stack direction="horizontal" align="center" xstyle={m3ChatStyles.nameGrow}>
                        <Stack direction="horizontal" xstyle={m3ChatStyles.alignBaseline}>
                            <Text as="span" type="inherit" className={appendSx('name_text', m3ChatStyles.name, m3ChatStyles.documentHiddenName, roleNameStyle(message))}>{message.name}</Text>

                            <small className={appendSx('timestamp', m3ChatStyles.timestamp, m3ChatStyles.timestampToggle, m3ChatStyles.documentHiddenTimestamp)} title={message.timestampTitle}>{message.timestamp}</small>
                        </Stack>
                    </Stack>
                    <Stack direction="horizontal" align="center">
                        <MessageActionShell message={message} commands={commands} />
                        <Stack direction="horizontal" className={appendSx('mes_edit_buttons', m3ChatStyles.editButtons, message.editing ? m3ChatStyles.shownInlineFlex : m3ChatStyles.hidden)}>
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                isIconOnly
                                icon={<AppIcon name="check" />}
                                className={appendSx('mes_edit_done menu_button', m3ChatStyles.editButton, m3ChatStyles.editDone)}
                                tooltip="Confirm"
                                label="Confirm"
                                data-i18n="[title]Confirm;[aria-label]Confirm"
                                tabIndex={0}
                                onClick={event => {
                                    event.stopPropagation();
                                    void commands?.commitMessageEdit(messageUid);
                                }}
                                onKeyDown={stopActivationKeyPropagation}
                            />
                            <Button {...editActionButtonProps('copy', 'Copy this message')} className={appendSx('mes_edit_copy menu_button', m3ChatStyles.editButton)} label="Copy this message" onClick={editAction(() => commands?.duplicateMessage(messageUid))} />
                            <Button {...editActionButtonProps('lightbulb', 'Add a reasoning block')} className={appendSx('mes_edit_add_reasoning menu_button', m3ChatStyles.editButton)} label="Add a reasoning block" onClick={event => { event.stopPropagation(); startReasoningEdit(); }} />
                            <Button {...editActionButtonProps('trash-can', 'Delete this message')} className={appendSx('mes_edit_delete menu_button', m3ChatStyles.editButton, m3ChatStyles.destructiveAction)} label="Delete this message" onClick={editAction(() => commands?.deleteMessage(messageUid))} />
                            <Button {...editActionButtonProps('chevron-up', 'Move message up')} className={appendSx('mes_edit_up menu_button', m3ChatStyles.editButton)} label="Move message up" onClick={editAction(() => commands?.moveMessage(messageUid, 'up'))} />
                            <Button {...editActionButtonProps('chevron-down', 'Move message down')} className={appendSx('mes_edit_down menu_button', m3ChatStyles.editButton)} label="Move message down" onClick={editAction(() => commands?.moveMessage(messageUid, 'down'))} />
                            <Button {...editActionButtonProps('xmark', 'Cancel')} className={appendSx('mes_edit_cancel menu_button', m3ChatStyles.editButton, m3ChatStyles.editCancel)} label="Cancel" data-action="cancel-edit" onClick={event => { event.stopPropagation(); void commands?.cancelMessageEdit(messageUid); }} />
                        </Stack>
                    </Stack>
                </Stack>
                <details
                    className={appendSx('mes_reasoning_details', m3ChatStyles.reasoningDetails)}
                    hidden={!message.rootClassNames.includes('reasoning')}
                    open={message.reasoningOpen}
                    data-state={message.reasoningState ?? undefined}
                    data-type={message.reasoningType ?? undefined}
                >
                    <summary
                        className={appendSx('mes_reasoning_summary flex-container', m3ChatStyles.reasoningSummary)}
                        onClick={event => {
                            event.preventDefault();
                            event.stopPropagation();
                            setReasoningOpen(!message.reasoningOpen);
                        }}
                    >
                        <Stack direction="horizontal" className={appendSx('mes_reasoning_header_block flex-container', m3ChatStyles.reasoningHeaderBlock, message.reasoningEditing && m3ChatStyles.hidden)} hidden={message.reasoningEditing}>
                            <Stack direction="horizontal" className={appendSx('mes_reasoning_header flex-container', m3ChatStyles.reasoningHeader)}>
                                <Text as="span" type="inherit" className="mes_reasoning_header_title">{translate('Thought for some time')}</Text>
                                <Stack className={appendSx('mes_reasoning_arrow', m3ChatStyles.reasoningArrow)}>
                                    <AppIcon name="chevron-up" size="sm" />
                                </Stack>
                            </Stack>
                        </Stack>
                        <Stack direction="horizontal" className={appendSx('mes_reasoning_actions flex-container', m3ChatStyles.reasoningActions, (!message.reasoningOpen || (message.reasoningEditing && message.state === 'editing')) && m3ChatStyles.hidden)} hidden={!message.reasoningOpen || (message.reasoningEditing && message.state === 'editing')}>
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                isIconOnly
                                icon={<AppIcon name="check" />}
                                className={appendSx('mes_reasoning_edit_done menu_button edit_button', m3ChatStyles.editButton, m3ChatStyles.editDone, m3ChatStyles.reasoningAction, !message.reasoningEditing && m3ChatStyles.hidden)}
                                hidden={!message.reasoningEditing}
                                tooltip="Confirm"
                                label="Confirm Edit"
                                data-i18n="[title]Confirm Edit;[aria-label]Confirm Edit"
                                tabIndex={0}
                                onClick={event => {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    commitReasoningEdit();
                                }}
                                onKeyDown={stopActivationKeyPropagation}
                            />
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                isIconOnly
                                icon={<AppIcon name="trash-can" />}
                                className={appendSx('mes_reasoning_delete menu_button edit_button', m3ChatStyles.editButton, m3ChatStyles.reasoningAction, !message.reasoningEditing && m3ChatStyles.hidden)}
                                hidden={!message.reasoningEditing}
                                tooltip="Remove reasoning"
                                label="Remove reasoning"
                                data-i18n="[title]Remove reasoning;[aria-label]Remove reasoning"
                                tabIndex={0}
                                onClick={event => {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    deleteReasoning();
                                }}
                                onKeyDown={stopActivationKeyPropagation}
                            />
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                isIconOnly
                                icon={<AppIcon name="xmark" />}
                                className={appendSx('mes_reasoning_edit_cancel menu_button edit_button', m3ChatStyles.editButton, m3ChatStyles.editCancel, m3ChatStyles.reasoningAction, !message.reasoningEditing && m3ChatStyles.hidden)}
                                hidden={!message.reasoningEditing}
                                tooltip="Cancel edit"
                                label="Cancel edit"
                                data-i18n="[title]Cancel edit;[aria-label]Cancel edit"
                                tabIndex={0}
                                onClick={event => {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    cancelReasoningEdit();
                                }}
                                onKeyDown={stopActivationKeyPropagation}
                            />
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                isIconOnly
                                icon={<AppIcon name="minimize" />}
                                className={appendSx('mes_reasoning_close_all mes_button', m3ChatStyles.actionButton, message.reasoningEditing && m3ChatStyles.hidden)}
                                hidden={message.reasoningEditing}
                                tooltip="Collapse all reasoning blocks"
                                label="Collapse all reasoning blocks"
                                data-i18n="[title]Collapse all reasoning blocks;[aria-label]Collapse all reasoning blocks"
                                tabIndex={0}
                                onClick={event => {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    void commands?.collapseAllMessageReasoning();
                                }}
                            />
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                isIconOnly
                                onPointerUp={event => event.stopPropagation()}
                                icon={<AppIcon name="copy" />}
                                className={appendSx('mes_reasoning_copy mes_button', m3ChatStyles.actionButton, (message.reasoningEditing || !message.render?.reasoningHtml) && m3ChatStyles.hidden)}
                                hidden={message.reasoningEditing || !message.render?.reasoningHtml}
                                tooltip="Copy reasoning"
                                label="Copy reasoning"
                                data-i18n="[title]Copy reasoning;[aria-label]Copy reasoning"
                                tabIndex={0}
                                onClick={event => {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    copyReasoning();
                                }}
                            />
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                isIconOnly
                                tooltip="Edit reasoning"
                                label="Edit reasoning"
                                icon={<AppIcon name="pencil" />}
                                className={appendSx('mes_reasoning_edit mes_button', m3ChatStyles.actionButton, message.reasoningEditing && m3ChatStyles.hidden)}
                                hidden={message.reasoningEditing}
                                data-i18n="[title]Edit reasoning;[aria-label]Edit reasoning"
                                tabIndex={0}
                                onClick={event => {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    startReasoningEdit();
                                }}
                            />
                        </Stack>
                    </summary>
                    {message.reasoningEditing ? (
                        <DraftTextarea
                            className={appendSx('reasoning_edit_textarea', m3ChatStyles.editTextarea)}
                            ariaLabel="Edit reasoning"
                            initialText={message.reasoningEditText}
                            onEdit={text => {
                                if (canAddressMessage) {
                                    void commands?.updateMessageReasoningEdit(messageUid, text);
                                }
                            }}
                        />
                    ) : (
                        <StaticHtml
                            className={appendSx('mes_reasoning', m3ChatStyles.reasoning)}
                            html={render.reasoningHtml}
                        />
                    )}
                </details>
                {message.regenerationStatus ? (
                    <output className={appendSx('generation_regeneration_status', m3ChatStyles.generationStatus)} aria-live="polite">
                        <AppIcon name="circle-notch" xstyle={m3ChatStyles.generationStatusSpinner} />
                        <Text as="span">{message.regenerationStatus}</Text>
                    </output>
                ) : null}
                {message.replyRetryAvailable ? (
                    <Stack direction="horizontal" className={appendSx('generation_reply_retry', m3ChatStyles.retryRow)}>
                        <output>{translate('Reply failed.')}</output>
                        <Button type="button" variant="ghost" size="sm" label={translate('Retry')} className={appendSx('menu_button', m3ChatStyles.retryButton)} onClick={() => { void commands?.triggerVisibleGeneration({ kind: 'retryReply' }); }} />
                    </Stack>
                ) : null}
                {message.editing ? (
                    <DraftTextarea
                        id="curEditTextarea"
                        className={appendSx('edit_textarea', m3ChatStyles.editTextarea)}
                        ariaLabel="Edit message"
                        initialText={message.editText}
                        onEdit={text => {
                            void commands?.updateMessageEdit(messageUid, text);
                        }}
                    />
                ) : message.extraType === 'macros' ? (
                    <Stack className={appendSx('mes_text', m3ChatStyles.text, m3ChatStyles.documentText, m3ChatStyles.assistantNote)}><MacroHelp /></Stack>
                ) : (
                    <StaticHtml
                        className={appendSx(message.inlineMediaText ? 'mes_text inline_media' : 'mes_text', m3ChatStyles.text, m3ChatStyles.documentText, m3ChatStyles.assistantNote, m3ChatStyles.toolInvocationCards, m3ChatStyles.pipelineCard, m3ChatStyles.quoteContent, message.inlineMediaText && m3ChatStyles.textInlineMedia)}
                        html={render.messageHtml}
                    />
                )}
                {message.recoveryStatus ? (
                    <output
                        className={appendSx('generation_auto_recovery_status', m3ChatStyles.generationStatus)}
                        aria-live="polite"
                        data-recovery-stage={message.recoveryStage ?? 'primary'}
                    >
                        <AppIcon name="circle-notch" xstyle={m3ChatStyles.generationStatusSpinner} />
                        <Text as="span">{message.recoveryStatus}</Text>
                    </output>
                ) : null}
                {message.failureNoticeVisible ? (
                    <output
                        className={appendSx('generation_failure_notice', m3ChatStyles.generationFailure)}
                    >{translate('Generation failed. You can retry by sending a new message or keep chatting.')}</output>
                ) : null}
                <StaticHtml className={appendSx('mes_media_wrapper', m3ChatStyles.mediaWrapper)} html={render.mediaHtml} />
                <StaticHtml className={appendSx('mes_file_wrapper', m3ChatStyles.fileWrapper)} html={render.fileHtml} />
                <StaticHtml className="mes_bias" html={render.biasHtml} />
            </Stack>
        </Stack>
    );
}, (prev, next) => prev.message === next.message
    && prev.isLast === next.isLast
    && prev.commands === next.commands
    && prev.turnCard?.turnId === next.turnCard?.turnId
    && prev.turnCard?.position === next.turnCard?.position);
