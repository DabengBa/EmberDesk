import { memo, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { MouseEvent } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Button, Stack, Text } from '@astryxdesign/core';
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
            className={appendSx('mes_buttons', m3ChatStyles.actions, m3ChatStyles.mobileActions, m3ChatStyles.documentHiddenActions, m3ChatStyles.actionStripPresentation, m3ChatStyles.openMenuActions)}
            role="presentation"
            style={{ display: message.editing || assistantMessage ? 'none' : undefined }}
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
                tooltip="Message Actions"
                label="Message Actions"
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
                className={appendSx(message.actionsExpanded ? 'extraMesButtons visible' : 'extraMesButtons', m3ChatStyles.extraActions, message.actionsExpanded && m3ChatStyles.extraActionsVisible)}
                style={{ display: message.actionsExpanded ? 'flex' : 'none' }}
                onClick={event => {
                    if ((event.target as HTMLElement | null)?.closest?.('.mes_button')) {
                        closeActionsMenu();
                    }
                }}
            >
                <Stack as="span" className={appendSx('mes_menu_group mes_menu_group_ext', m3ChatStyles.menuGroup, m3ChatStyles.extensionMenuGroup)}>
                    <button type="button" title="Translate message" className={appendSx('mes_button mes_translate', m3ChatStyles.actionButton, m3ChatStyles.menuActionButton, m3ChatStyles.translateAction)} data-i18n="[title]Translate message;[aria-label]Translate message" aria-label="Translate message" tabIndex={0} onKeyDown={stopActivationKeyPropagation}>
                        <AppIcon name="language" size="sm" />
                        <Text as="span" className={appendSx('mes_menu_label', m3ChatStyles.menuLabel)}>{translate('Translate message')}</Text>
                    </button>
                    <button type="button" title="Generate Image" className={appendSx('mes_button sd_message_gen', m3ChatStyles.actionButton, m3ChatStyles.menuActionButton, m3ChatStyles.generateImageAction)} data-i18n="[title]Generate Image;[aria-label]Generate Image" aria-label="Generate Image" tabIndex={0} onKeyDown={stopActivationKeyPropagation}>
                        <AppIcon name="paintbrush" size="sm" />
                        <Text as="span" className={appendSx('mes_menu_label', m3ChatStyles.menuLabel)}>{translate('Generate Image')}</Text>
                    </button>
                    <button type="button" title="Narrate" className={appendSx('mes_button mes_narrate', m3ChatStyles.actionButton, m3ChatStyles.menuActionButton, m3ChatStyles.narrateAction)} data-i18n="[title]Narrate;[aria-label]Narrate" aria-label="Narrate" tabIndex={0} onKeyDown={stopActivationKeyPropagation}>
                        <AppIcon name="bullhorn" size="sm" />
                        <Text as="span" className={appendSx('mes_menu_label', m3ChatStyles.menuLabel)}>{translate('Narrate')}</Text>
                    </button>
                </Stack>
                <Stack as="span" className={appendSx('mes_menu_group', m3ChatStyles.menuGroup, m3ChatStyles.menuGroupDivider)}>
                    <button type="button" title="Prompt" className={appendSx('mes_button mes_prompt', m3ChatStyles.actionButton, m3ChatStyles.menuActionButton)} data-i18n="[title]Prompt;[aria-label]Prompt" aria-label="Prompt" tabIndex={0} onKeyDown={stopActivationKeyPropagation} style={{ display: message.promptButtonVisible ? undefined : 'none' }}>
                        <AppIcon name="square-poll-horizontal" size="sm" />
                        <Text as="span" className={appendSx('mes_menu_label', m3ChatStyles.menuLabel)}>{translate('Prompt')}</Text>
                    </button>
                    <button type="button" title="Create branch" className={appendSx('mes_button mes_create_branch', m3ChatStyles.actionButton, m3ChatStyles.menuActionButton)} data-i18n="[title]Create Branch;[aria-label]Create branch" aria-label="Create branch" tabIndex={0} onKeyDown={stopActivationKeyPropagation}>
                        <AppIcon name="code-branch" size="sm" />
                        <Text as="span" className={appendSx('mes_menu_label', m3ChatStyles.menuLabel)}>{translate('Create branch')}</Text>
                    </button>
                </Stack>

                <Stack as="span" className={appendSx('mes_menu_group', m3ChatStyles.menuGroup, m3ChatStyles.menuGroupDivider)}>
                    <button
                        type="button"
                        className={appendSx('mes_button mes_copy', m3ChatStyles.actionButton, m3ChatStyles.menuActionButton)}
                        title="Copy"
                        data-i18n="[title]Copy;[aria-label]Copy"
                        aria-label="Copy"
                        tabIndex={0}
                        onPointerUp={event => event.stopPropagation()}
                        onClick={event => {
                            event.stopPropagation();
                            copyMessage();
                        }}
                        onKeyDown={stopActivationKeyPropagation}
                    >
                        <AppIcon name="copy" size="sm" />
                        <Text as="span" className={appendSx('mes_menu_label', m3ChatStyles.menuLabel)}>{translate('Copy')}</Text>
                    </button>
                    <button
                        type="button"
                        className={appendSx('mes_button mes_edit_delete', m3ChatStyles.actionButton, m3ChatStyles.menuActionButton, m3ChatStyles.destructiveAction)}
                        title="Delete this message"
                        data-i18n="[title]Delete this message;[aria-label]Delete this message"
                        aria-label="Delete this message"
                        tabIndex={0}
                        onClick={event => {
                            event.stopPropagation();
                            deleteMessage();
                        }}
                        onKeyDown={stopActivationKeyPropagation}
                    >
                        <AppIcon name="trash-can" size="sm" />
                        <Text as="span" className={appendSx('mes_menu_label', m3ChatStyles.menuLabel)}>{translate('Delete this message')}</Text>
                    </button>
                </Stack>
            </Stack>
            <Button
                type="button"
                variant="ghost"
                size="sm"
                isIconOnly
                icon={<AppIcon name="pencil" />}
                className={appendSx('mes_button mes_edit', m3ChatStyles.actionButton)}
                tooltip="Edit"
                label="Edit"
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
        <div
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
            <Stack className="for_checkbox" style={{ display: bulk.active ? 'none' : 'block' }} />
            <input type="checkbox" className={appendSx('del_checkbox', m3ChatStyles.bulkCheckbox)} data-i18n="[aria-label]Select message" aria-label="Select message" style={{ display: bulk.active ? 'grid' : 'none' }} checked={bulkSelected} disabled={bulk.busy || !canSelectBulkMessage} readOnly />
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
                <div className={appendSx('mes_timer', m3ChatStyles.timer)} title={message.timerTitle || undefined}>{message.timer}</div>
            </Stack>
            <Stack className={appendSx('mes_block', m3ChatStyles.block, m3ChatStyles.documentBlock, m3ChatStyles.openMenuBlock, roleBubbleStyle(message), turnCard && m3ChatStyles.turnCardBlock, turnCard && message.role === 'user' && m3ChatStyles.turnCardUserBlock)}>
                <Stack direction="horizontal" className={appendSx('ch_name', m3ChatStyles.nameRow, m3ChatStyles.documentNameRow)}>
                    <Stack direction="horizontal" className="flex-container flex1 alignitemscenter">
                        <Stack direction="horizontal" className="flex-container alignItemsBaseline">
                            <Text as="span" className={appendSx('name_text', m3ChatStyles.name, m3ChatStyles.documentHiddenName, roleNameStyle(message))}>{message.name}</Text>

                            <small className={appendSx('timestamp', m3ChatStyles.timestamp, m3ChatStyles.timestampToggle, m3ChatStyles.documentHiddenTimestamp)} title={message.timestampTitle}>{message.timestamp}</small>
                        </Stack>
                    </Stack>
                    <Stack direction="horizontal" className="flex-container alignitemscenter">
                        <MessageActionShell message={message} commands={commands} />
                        <Stack direction="horizontal" className={appendSx('mes_edit_buttons', m3ChatStyles.editButtons)} style={{ display: message.editing ? 'inline-flex' : 'none' }}>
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
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                isIconOnly
                                icon={<AppIcon name="copy" />}
                                className={appendSx('mes_edit_copy menu_button', m3ChatStyles.editButton)}
                                tooltip="Copy this message"
                                label="Copy this message"
                                data-i18n="[title]Copy this message;[aria-label]Copy this message"
                                tabIndex={0}
                                onClick={editAction(() => commands?.duplicateMessage(messageUid))}
                                onKeyDown={stopActivationKeyPropagation}
                            />
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                isIconOnly
                                icon={<AppIcon name="lightbulb" />}
                                className={appendSx('mes_edit_add_reasoning menu_button', m3ChatStyles.editButton)}
                                tooltip="Add a reasoning block"
                                label="Add a reasoning block"
                                data-i18n="[title]Add a reasoning block;[aria-label]Add a reasoning block"
                                tabIndex={0}
                                onClick={event => {
                                    event.stopPropagation();
                                    startReasoningEdit();
                                }}
                                onKeyDown={stopActivationKeyPropagation}
                            />
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                isIconOnly
                                icon={<AppIcon name="trash-can" />}
                                className={appendSx('mes_edit_delete menu_button', m3ChatStyles.editButton, m3ChatStyles.destructiveAction)}
                                tooltip="Delete this message"
                                label="Delete this message"
                                data-i18n="[title]Delete this message;[aria-label]Delete this message"
                                tabIndex={0}
                                onClick={editAction(() => commands?.deleteMessage(messageUid))}
                                onKeyDown={stopActivationKeyPropagation}
                            />
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                isIconOnly
                                onKeyDown={stopActivationKeyPropagation}
                                icon={<AppIcon name="chevron-up" />}
                                className={appendSx('mes_edit_up menu_button', m3ChatStyles.editButton)}
                                tooltip="Move message up"
                                label="Move message up"
                                data-i18n="[title]Move message up;[aria-label]Move message up"
                                tabIndex={0}
                                onClick={editAction(() => commands?.moveMessage(messageUid, 'up'))}
                            />
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                isIconOnly
                                icon={<AppIcon name="chevron-down" />}
                                className={appendSx('mes_edit_down menu_button', m3ChatStyles.editButton)}
                                tooltip="Move message down"
                                label="Move message down"
                                onKeyDown={stopActivationKeyPropagation}
                                data-i18n="[title]Move message down;[aria-label]Move message down"
                                tabIndex={0}
                                onClick={editAction(() => commands?.moveMessage(messageUid, 'down'))}
                            />
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                isIconOnly
                                icon={<AppIcon name="xmark" />}
                                className={appendSx('mes_edit_cancel menu_button', m3ChatStyles.editButton, m3ChatStyles.editCancel)}
                                tooltip="Cancel"
                                label="Cancel"
                                data-i18n="[title]Cancel;[aria-label]Cancel"
                                tabIndex={0}
                                data-action="cancel-edit"
                                onClick={event => {
                                    event.stopPropagation();
                                    void commands?.cancelMessageEdit(messageUid);
                                }}
                                onKeyDown={stopActivationKeyPropagation}
                            />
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
                        <Stack direction="horizontal" className={appendSx('mes_reasoning_header_block flex-container', m3ChatStyles.reasoningHeaderBlock)} hidden={message.reasoningEditing} style={{ display: message.reasoningEditing ? 'none' : undefined }}>
                            <Stack direction="horizontal" className={appendSx('mes_reasoning_header flex-container', m3ChatStyles.reasoningHeader)}>
                                <Text as="span" className="mes_reasoning_header_title">{translate('Thought for some time')}</Text>
                                <Stack className={appendSx('mes_reasoning_arrow', m3ChatStyles.reasoningArrow)}>
                                    <AppIcon name="chevron-up" size="sm" />
                                </Stack>
                            </Stack>
                        </Stack>
                        <Stack direction="horizontal" className={appendSx('mes_reasoning_actions flex-container', m3ChatStyles.reasoningActions)} hidden={!message.reasoningOpen || (message.reasoningEditing && message.state === 'editing')} style={{ display: !message.reasoningOpen || (message.reasoningEditing && message.state === 'editing') ? 'none' : undefined }}>
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                isIconOnly
                                icon={<AppIcon name="check" />}
                                className={appendSx('mes_reasoning_edit_done menu_button edit_button', m3ChatStyles.editButton, m3ChatStyles.editDone, m3ChatStyles.reasoningAction)}
                                hidden={!message.reasoningEditing}
                                style={{ display: !message.reasoningEditing ? 'none' : undefined }}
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
                                className={appendSx('mes_reasoning_delete menu_button edit_button', m3ChatStyles.editButton, m3ChatStyles.reasoningAction)}
                                hidden={!message.reasoningEditing}
                                style={{ display: !message.reasoningEditing ? 'none' : undefined }}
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
                                className={appendSx('mes_reasoning_edit_cancel menu_button edit_button', m3ChatStyles.editButton, m3ChatStyles.editCancel, m3ChatStyles.reasoningAction)}
                                hidden={!message.reasoningEditing}
                                style={{ display: !message.reasoningEditing ? 'none' : undefined }}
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
                                className={appendSx('mes_reasoning_close_all mes_button', m3ChatStyles.actionButton)}
                                hidden={message.reasoningEditing}
                                style={{ display: message.reasoningEditing ? 'none' : undefined }}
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
                                className={appendSx('mes_reasoning_copy mes_button', m3ChatStyles.actionButton)}
                                hidden={message.reasoningEditing || !message.render?.reasoningHtml}
                                style={{ display: message.reasoningEditing || !message.render?.reasoningHtml ? 'none' : undefined }}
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
                                className={appendSx('mes_reasoning_edit mes_button', m3ChatStyles.actionButton)}
                                hidden={message.reasoningEditing}
                                style={{ display: message.reasoningEditing ? 'none' : undefined }}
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
                        <AppIcon name="circle-notch" className={stylex.props(m3ChatStyles.generationStatusSpinner).className} />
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
                        <AppIcon name="circle-notch" className={stylex.props(m3ChatStyles.generationStatusSpinner).className} />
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
        </div>
    );
}, (prev, next) => prev.message === next.message
    && prev.isLast === next.isLast
    && prev.commands === next.commands
    && prev.turnCard?.turnId === next.turnCard?.turnId
    && prev.turnCard?.position === next.turnCard?.position);
