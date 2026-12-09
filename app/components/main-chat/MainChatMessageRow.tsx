import { memo, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import DOMPurify from 'dompurify';
import type { KeyboardEvent } from 'react';
import * as stylex from '@stylexjs/stylex';
import type { CompiledStyles, StyleXStyles } from '@stylexjs/stylex';
import type { MainChatCommands } from '../../compat/workspace-commands';
import type { MainChatMessageRecord } from '../../stores/chat-store';
import { translate, useTranslated } from '../../compat/i18n.js';
import { useFrontendFrames } from '../../compat/frontend-frames';
import { getWorkspaceBulkDeleteController } from '../../lib/dialogue-service';
import { m3ChatStyles } from '../../styles/m3-chat.styles';
import { MacroBrowserPanel } from '../macros/MacroBrowser';
import type { MacroBrowserProps } from '../macros/MacroBrowser';

function MacroHelp() {
    const [props, setProps] = useState<MacroBrowserProps | null>(null);
    useEffect(() => {
        let active = true;
        const registryPath = '/scripts/macros/engine/MacroRegistry.js';
        const browserPath = '/scripts/macros/engine/MacroBrowser.js';
        void Promise.all([
            import(/* @vite-ignore */ registryPath) as Promise<typeof import('../../../public/scripts/macros/engine/MacroRegistry.js')>,
            import(/* @vite-ignore */ browserPath) as Promise<typeof import('../../../public/scripts/macros/engine/MacroBrowser.js')>,
        ]).then(([{ MacroRegistry }, { CATEGORY_CONFIG, formatMacroSignature }]) => {
            if (active) setProps({
                macros: MacroRegistry.getAllMacros({ excludeHiddenAliases: true }),
                searchCorpus: MacroRegistry.getAllMacros(),
                helpers: { formatMacroSignature },
                categoryConfig: CATEGORY_CONFIG,
            });
        });
        return () => { active = false; };
    }, []);
    return props ? <MacroBrowserPanel {...props} /> : null;
}

type AppendStyle = StyleXStyles | CompiledStyles | false | null | undefined;

const appendSx = (legacyClassName: string, ...styles: ReadonlyArray<AppendStyle>) => {
    const sx = stylex.props(...styles);
    return sx.className ? `${legacyClassName} ${sx.className}` : legacyClassName;
};

const roleBubbleStyle = (message: MainChatMessageRecord) => message.role === 'user'
    ? m3ChatStyles.userBubble
    : message.role === 'system'
        ? m3ChatStyles.systemBubble
        : m3ChatStyles.botBubble;

const roleNameStyle = (message: MainChatMessageRecord) => message.role === 'user'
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
const subscribeMessageTags = (listener: () => void) => getMessageTagRuntime()?.subscribe(listener) ?? (() => {});
const getMessageTagRevision = () => getMessageTagRuntime()?.getSnapshot() ?? 0;

const EMPTY_RENDER = {
    messageHtml: '',
    reasoningHtml: '',
    mediaHtml: '',
    fileHtml: '',
    biasHtml: '',
};

/**
 * Install sanitized rendered fragments without disturbing externally mounted frames.
 *
 * react-dom 19 diffs `dangerouslySetInnerHTML` by object reference, so a fresh
 * `{__html}` literal rewrites innerHTML on every commit — even for identical
 * strings — destroying externally-mounted children (frontend frames). This
 * component owns its subtree imperatively and updates it only when HTML changes.
 * The formatter already applies the message CSS/resource policy before producing
 * these strings. Preserve its scoped style elements; this second pass is a
 * defense against executable markup, not a replacement for that policy.
 */
function StaticHtml({ html, className }: { html: string; className?: string }) {
    const ref = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
        const element = ref.current;
        if (!element) {
            return;
        }
        const last = element as HTMLDivElement & { __edHtml?: string };
        if (last.__edHtml !== html) {
            const fragment = DOMPurify.sanitize(html, {
                RETURN_DOM_FRAGMENT: true,
                ADD_TAGS: ['style'],
                ADD_ATTR: ['target'],
            });
            for (const anchor of fragment.querySelectorAll<HTMLAnchorElement>('a[target]')) {
                if (anchor.getAttribute('target')?.toLowerCase() === '_blank') {
                    anchor.relList.add('noopener');
                }
            }
            element.replaceChildren(fragment);
            last.__edHtml = html;
        }
    }, [html]);
    return <div ref={ref} className={className} />;
}

/**
 * Uncontrolled draft editor for message/reasoning editing.
 *
 * A controlled `value` prop makes React synchronize `node.defaultValue = value`
 * on every commit; Blink resets the caret to the end of the text on each
 * defaultValue assignment, which steals the caret position mid-typing. The
 * initial text is frozen via useState so the prop never changes — React never
 * writes the DOM value again, while every keystroke still flows to the ui-state
 * map through onChange.
 */
function DraftTextarea({
    id,
    className,
    ariaLabel,
    initialText,
    onEdit,
}: {
    id?: string;
    className: string;
    ariaLabel: string;
    initialText: string;
    onEdit: (text: string) => void;
}) {
    const [frozenInitial] = useState(initialText);
    return (
        <textarea
            id={id}
            className={className}
            data-i18n={`[aria-label]${ariaLabel}`}
            aria-label={ariaLabel}
            defaultValue={frozenInitial}
            onChange={event => {
                event.stopPropagation();
                onEdit(event.target.value);
            }}
        />
    );
}

function normalizeClassNames(message: MainChatMessageRecord, isLast: boolean) {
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
const stopActivationKeyPropagation = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
        event.stopPropagation();
    }
};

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
    const menuRef = useRef<HTMLDivElement>(null);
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
        <div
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
            <button
                type="button"
                ref={hintRef}
                title="Message Actions"
                className={appendSx('mes_button extraMesButtonsHint fa-solid fa-ellipsis', m3ChatStyles.actionButton, m3ChatStyles.actionHint)}
                data-i18n="[title]Message Actions;[aria-label]Message Actions"
                aria-label="Message Actions"
                aria-haspopup="true"
                tabIndex={0}
                aria-expanded={message.actionsExpanded}
                onClick={event => {
                    event.stopPropagation();
                    openActionsMenu();
                }}
                onKeyDown={stopActivationKeyPropagation}
            />
            <div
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
                <span className={appendSx('mes_menu_group mes_menu_group_ext', m3ChatStyles.menuGroup, m3ChatStyles.extensionMenuGroup)}>
                    <button type="button" title="Translate message" className={appendSx('mes_button mes_translate fa-solid fa-language', m3ChatStyles.actionButton, m3ChatStyles.menuActionButton, m3ChatStyles.translateAction)} data-i18n="[title]Translate message;[aria-label]Translate message" aria-label="Translate message" tabIndex={0} onKeyDown={stopActivationKeyPropagation}>
                        <span className={appendSx('mes_menu_label', m3ChatStyles.menuLabel)}>{translate('Translate message')}</span>
                    </button>
                    <button type="button" title="Generate Image" className={appendSx('mes_button sd_message_gen fa-solid fa-paintbrush', m3ChatStyles.actionButton, m3ChatStyles.menuActionButton, m3ChatStyles.generateImageAction)} data-i18n="[title]Generate Image;[aria-label]Generate Image" aria-label="Generate Image" tabIndex={0} onKeyDown={stopActivationKeyPropagation}>
                        <span className={appendSx('mes_menu_label', m3ChatStyles.menuLabel)}>{translate('Generate Image')}</span>
                    </button>
                    <button type="button" title="Narrate" className={appendSx('mes_button mes_narrate fa-solid fa-bullhorn', m3ChatStyles.actionButton, m3ChatStyles.menuActionButton, m3ChatStyles.narrateAction)} data-i18n="[title]Narrate;[aria-label]Narrate" aria-label="Narrate" tabIndex={0} onKeyDown={stopActivationKeyPropagation}>
                        <span className={appendSx('mes_menu_label', m3ChatStyles.menuLabel)}>{translate('Narrate')}</span>
                    </button>
                </span>
                <span className={appendSx('mes_menu_group', m3ChatStyles.menuGroup, m3ChatStyles.menuGroupDivider)}>
                    <button type="button" title="Prompt" className={appendSx('mes_button mes_prompt fa-solid fa-square-poll-horizontal', m3ChatStyles.actionButton, m3ChatStyles.menuActionButton)} data-i18n="[title]Prompt;[aria-label]Prompt" aria-label="Prompt" tabIndex={0} onKeyDown={stopActivationKeyPropagation} style={{ display: message.promptButtonVisible ? undefined : 'none' }}>
                        <span className={appendSx('mes_menu_label', m3ChatStyles.menuLabel)}>{translate('Prompt')}</span>
                    </button>
                    <button type="button" title="Create branch" className={appendSx('mes_button mes_create_branch fa-regular fa-code-branch', m3ChatStyles.actionButton, m3ChatStyles.menuActionButton)} data-i18n="[title]Create Branch;[aria-label]Create branch" aria-label="Create branch" tabIndex={0} onKeyDown={stopActivationKeyPropagation}>
                        <span className={appendSx('mes_menu_label', m3ChatStyles.menuLabel)}>{translate('Create branch')}</span>
                    </button>
                </span>
                <span className={appendSx('mes_menu_group', m3ChatStyles.menuGroup, m3ChatStyles.menuGroupDivider)}>
                    <button type="button" title="Toggle media display style" className={appendSx('mes_button mes_media_gallery fa-solid fa-photo-film', m3ChatStyles.actionButton, m3ChatStyles.menuActionButton)} data-i18n="[title]Toggle media display style;[aria-label]Toggle media display style" aria-label="Toggle media display style" tabIndex={0} onKeyDown={stopActivationKeyPropagation}>
                        <span className={appendSx('mes_menu_label', m3ChatStyles.menuLabel)}>{translate('Gallery view')}</span>
                    </button>
                    <button type="button" title="Toggle media display style" className={appendSx('mes_button mes_media_list fa-solid fa-table-cells-large', m3ChatStyles.actionButton, m3ChatStyles.menuActionButton)} data-i18n="[title]Toggle media display style;[aria-label]Toggle media display style" aria-label="Toggle media display style" tabIndex={0} onKeyDown={stopActivationKeyPropagation}>
                        <span className={appendSx('mes_menu_label', m3ChatStyles.menuLabel)}>{translate('List view')}</span>
                    </button>
                    <button type="button" title="Embed file or image" className={appendSx('mes_button mes_embed fa-solid fa-paperclip', m3ChatStyles.actionButton, m3ChatStyles.menuActionButton)} data-i18n="[title]Embed file or image;[aria-label]Embed file or image" aria-label="Embed file or image" tabIndex={0} onKeyDown={stopActivationKeyPropagation}>
                        <span className={appendSx('mes_menu_label', m3ChatStyles.menuLabel)}>{translate('Embed file or image')}</span>
                    </button>
                    <button type="button" title="Exclude message from prompts" className={appendSx('mes_button mes_hide fa-solid fa-eye', m3ChatStyles.actionButton, m3ChatStyles.menuActionButton)} data-i18n="[title]Exclude message from prompts;[aria-label]Exclude message from prompts" aria-label="Exclude message from prompts" tabIndex={0} onKeyDown={stopActivationKeyPropagation}>
                        <span className={appendSx('mes_menu_label', m3ChatStyles.menuLabel)}>{translate('Exclude message from prompts')}</span>
                    </button>
                    <button type="button" title="Include message in prompts" className={appendSx('mes_button mes_unhide fa-solid fa-eye-slash', m3ChatStyles.actionButton, m3ChatStyles.menuActionButton)} data-i18n="[title]Include message in prompts;[aria-label]Include message in prompts" aria-label="Include message in prompts" tabIndex={0} onKeyDown={stopActivationKeyPropagation}>
                        <span className={appendSx('mes_menu_label', m3ChatStyles.menuLabel)}>{translate('Include message in prompts')}</span>
                    </button>
                    <button type="button" title={message.pinned ? 'Unpin message' : 'Pin message (never summarized)'} className={appendSx(`mes_button mes_pin fa-solid fa-thumbtack${message.pinned ? ' mes_pin_active' : ''}`, m3ChatStyles.actionButton, m3ChatStyles.menuActionButton, message.pinned && m3ChatStyles.pinActive)} data-i18n="[title]Pin message (never summarized);[aria-label]Pin message (never summarized)" aria-label="Pin message (never summarized)" tabIndex={0} onKeyDown={stopActivationKeyPropagation}>
                        <span className={appendSx('mes_menu_label', m3ChatStyles.menuLabel)}>{message.pinned ? translate('Unpin message') : translate('Pin message')}</span>
                    </button>
                </span>
                <span className={appendSx('mes_menu_group', m3ChatStyles.menuGroup, m3ChatStyles.menuGroupDivider)}>
                    <button
                        type="button"
                        className={appendSx('mes_button mes_copy fa-solid fa-copy', m3ChatStyles.actionButton, m3ChatStyles.menuActionButton)}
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
                        <span className={appendSx('mes_menu_label', m3ChatStyles.menuLabel)}>{translate('Copy')}</span>
                    </button>
                    <button
                        type="button"
                        className={appendSx('mes_button mes_edit_delete fa-solid fa-trash-can', m3ChatStyles.actionButton, m3ChatStyles.menuActionButton, m3ChatStyles.destructiveAction)}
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
                        <span className={appendSx('mes_menu_label', m3ChatStyles.menuLabel)}>{translate('Delete this message')}</span>
                    </button>
                </span>
            </div>
            <button
                type="button"
                className={appendSx('mes_button mes_edit fa-solid fa-pencil', m3ChatStyles.actionButton)}
                title="Edit"
                data-i18n="[title]Edit;[aria-label]Edit"
                aria-label="Edit"
                tabIndex={0}
                onClick={event => {
                    event.stopPropagation();
                    startEditing();
                }}
                onKeyDown={stopActivationKeyPropagation}
            />
        </div>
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
    const messageTagAttributes = avatarFailed ? {} : getMessageTagRuntime()?.getAttributes(avatarSrc) ?? {};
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
            <div className="for_checkbox" style={{ display: bulk.active ? 'none' : 'block' }} />
            <input type="checkbox" className={appendSx('del_checkbox', m3ChatStyles.bulkCheckbox)} data-i18n="[aria-label]Select message" aria-label="Select message" style={{ display: bulk.active ? 'grid' : 'none' }} checked={bulkSelected} readOnly />
            <div className={appendSx('mesAvatarWrapper', m3ChatStyles.avatarColumn, m3ChatStyles.documentHiddenAvatar, isLast && m3ChatStyles.avatarColumnLast)}>
                <div className={appendSx('avatar', m3ChatStyles.avatar)}>
                    {avatarFailed ? (
                        <div className="missing-avatar fa-solid fa-user-slash" />
                    ) : (
                        <img
                            {...stylex.props(m3ChatStyles.avatarImage)}
                            src={avatarSrc}
                            alt={message.name}
                            onError={() => setFailedAvatarSrc(avatarSrc)}
                        />
                    )}
                </div>
                <div className={appendSx('mes_timer', m3ChatStyles.timer)} title={message.timerTitle || undefined}>{message.timer}</div>
            </div>
            <div className={appendSx('mes_block', m3ChatStyles.block, m3ChatStyles.documentBlock, m3ChatStyles.openMenuBlock, roleBubbleStyle(message), turnCard && m3ChatStyles.turnCardBlock, turnCard && message.role === 'user' && m3ChatStyles.turnCardUserBlock)}>
                <div className={appendSx('ch_name', m3ChatStyles.nameRow, m3ChatStyles.documentNameRow)}>
                    <div className="flex-container flex1 alignitemscenter">
                        <div className="flex-container alignItemsBaseline">
                            <span className={appendSx('name_text', m3ChatStyles.name, m3ChatStyles.documentHiddenName, roleNameStyle(message))}>{message.name}</span>
                            <i className={appendSx('mes_ghost fa-solid fa-ghost', m3ChatStyles.ghost)} title="This message is invisible for the AI" data-i18n="[title]This message is invisible for the AI" aria-hidden="true" />
                            <small className={appendSx('timestamp', m3ChatStyles.timestamp, m3ChatStyles.timestampToggle, m3ChatStyles.documentHiddenTimestamp)} title={message.timestampTitle}>{message.timestamp}</small>
                        </div>
                    </div>
                    <div className="flex-container alignitemscenter">
                        <MessageActionShell message={message} commands={commands} />
                        <div className={appendSx('mes_edit_buttons', m3ChatStyles.editButtons)} style={{ display: message.editing ? 'inline-flex' : undefined }}>
                            <button
                                type="button"
                                className={appendSx('mes_edit_done menu_button fa-solid fa-check', m3ChatStyles.editButton, m3ChatStyles.editDone)}
                                title="Confirm"
                                data-i18n="[title]Confirm;[aria-label]Confirm"
                                aria-label="Confirm"
                                tabIndex={0}
                                onClick={event => {
                                    event.stopPropagation();
                                    void commands?.commitMessageEdit(messageUid);
                                }}
                                onKeyDown={stopActivationKeyPropagation}
                            />
                            <button
                                type="button"
                                className={appendSx('mes_edit_copy menu_button fa-solid fa-copy', m3ChatStyles.editButton)}
                                title="Copy this message"
                                data-i18n="[title]Copy this message;[aria-label]Copy this message"
                                aria-label="Copy this message"
                                tabIndex={0}
                                onClick={event => {
                                    event.stopPropagation();
                                    if (canAddressMessage) {
                                        void commands?.duplicateMessage(messageUid);
                                    }
                                }}
                                onKeyDown={stopActivationKeyPropagation}
                            />
                            <button
                                type="button"
                                className={appendSx('mes_edit_add_reasoning menu_button fa-solid fa-lightbulb', m3ChatStyles.editButton)}
                                title="Add a reasoning block"
                                data-i18n="[title]Add a reasoning block;[aria-label]Add a reasoning block"
                                aria-label="Add a reasoning block"
                                tabIndex={0}
                                onClick={event => {
                                    event.stopPropagation();
                                    startReasoningEdit();
                                }}
                                onKeyDown={stopActivationKeyPropagation}
                            />
                            <button
                                type="button"
                                className={appendSx('mes_edit_delete menu_button fa-solid fa-trash-can', m3ChatStyles.editButton, m3ChatStyles.destructiveAction)}
                                title="Delete this message"
                                data-i18n="[title]Delete this message;[aria-label]Delete this message"
                                aria-label="Delete this message"
                                tabIndex={0}
                                onClick={event => {
                                    event.stopPropagation();
                                    if (canAddressMessage) {
                                        void commands?.deleteMessage(messageUid);
                                    }
                                }}
                                onKeyDown={stopActivationKeyPropagation}
                            />
                            <button
                                type="button"
                                className={appendSx('mes_edit_up menu_button fa-solid fa-chevron-up', m3ChatStyles.editButton)}
                                title="Move message up"
                                data-i18n="[title]Move message up;[aria-label]Move message up"
                                aria-label="Move message up"
                                tabIndex={0}
                                onClick={event => {
                                    event.stopPropagation();
                                    if (canAddressMessage) {
                                        void commands?.moveMessage(messageUid, 'up');
                                    }
                                }}
                                onKeyDown={stopActivationKeyPropagation}
                            />
                            <button
                                type="button"
                                className={appendSx('mes_edit_down menu_button fa-solid fa-chevron-down', m3ChatStyles.editButton)}
                                title="Move message down"
                                data-i18n="[title]Move message down;[aria-label]Move message down"
                                aria-label="Move message down"
                                tabIndex={0}
                                onClick={event => {
                                    event.stopPropagation();
                                    if (canAddressMessage) {
                                        void commands?.moveMessage(messageUid, 'down');
                                    }
                                }}
                                onKeyDown={stopActivationKeyPropagation}
                            />
                            <button
                                type="button"
                                className={appendSx('mes_edit_cancel menu_button fa-solid fa-xmark', m3ChatStyles.editButton, m3ChatStyles.editCancel)}
                                title="Cancel"
                                data-i18n="[title]Cancel;[aria-label]Cancel"
                                aria-label="Cancel"
                                tabIndex={0}
                                data-action="cancel-edit"
                                onClick={event => {
                                    event.stopPropagation();
                                    void commands?.cancelMessageEdit(messageUid);
                                }}
                                onKeyDown={stopActivationKeyPropagation}
                            />
                        </div>
                    </div>
                </div>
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
                        <div className={appendSx('mes_reasoning_header_block flex-container', m3ChatStyles.reasoningHeaderBlock)} hidden={message.reasoningEditing}>
                            <div className={appendSx('mes_reasoning_header flex-container', m3ChatStyles.reasoningHeader)}>
                                <span className="mes_reasoning_header_title" >{translate('Thought for some time')}</span>
                                <div className={appendSx('mes_reasoning_arrow fa-solid fa-chevron-up', m3ChatStyles.reasoningArrow)} />
                            </div>
                        </div>
                        <div className={appendSx('mes_reasoning_actions flex-container', m3ChatStyles.reasoningActions)} hidden={!message.reasoningOpen || (message.reasoningEditing && message.state === 'editing')}>
                            <button
                                type="button"
                                className={appendSx('mes_reasoning_edit_done menu_button edit_button fa-solid fa-check', m3ChatStyles.editButton, m3ChatStyles.editDone, m3ChatStyles.reasoningAction)}
                                hidden={!message.reasoningEditing}
                                title="Confirm"
                                data-i18n="[title]Confirm Edit;[aria-label]Confirm Edit"
                                aria-label="Confirm Edit"
                                tabIndex={0}
                                onClick={event => {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    commitReasoningEdit();
                                }}
                                onKeyDown={stopActivationKeyPropagation}
                            />
                            <button
                                type="button"
                                className={appendSx('mes_reasoning_delete menu_button edit_button fa-solid fa-trash-can', m3ChatStyles.editButton, m3ChatStyles.reasoningAction)}
                                hidden={!message.reasoningEditing}
                                title="Remove reasoning"
                                data-i18n="[title]Remove reasoning;[aria-label]Remove reasoning"
                                aria-label="Remove reasoning"
                                tabIndex={0}
                                onClick={event => {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    deleteReasoning();
                                }}
                                onKeyDown={stopActivationKeyPropagation}
                            />
                            <button
                                type="button"
                                className={appendSx('mes_reasoning_edit_cancel menu_button edit_button fa-solid fa-xmark', m3ChatStyles.editButton, m3ChatStyles.editCancel, m3ChatStyles.reasoningAction)}
                                hidden={!message.reasoningEditing}
                                title="Cancel edit"
                                data-i18n="[title]Cancel edit;[aria-label]Cancel edit"
                                aria-label="Cancel edit"
                                tabIndex={0}
                                onClick={event => {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    cancelReasoningEdit();
                                }}
                                onKeyDown={stopActivationKeyPropagation}
                            />
                            <button
                                type="button"
                                className={appendSx('mes_reasoning_close_all mes_button fa-solid fa-minimize', m3ChatStyles.actionButton)}
                                hidden={message.reasoningEditing}
                                title="Collapse all reasoning blocks"
                                data-i18n="[title]Collapse all reasoning blocks;[aria-label]Collapse all reasoning blocks"
                                aria-label="Collapse all reasoning blocks"
                                tabIndex={0}
                                onClick={event => {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    void commands?.collapseAllMessageReasoning();
                                }}
                            />
                            <button
                                type="button"
                                className={appendSx('mes_reasoning_copy mes_button fa-solid fa-copy', m3ChatStyles.actionButton)}
                                hidden={message.reasoningEditing || !message.render?.reasoningHtml}
                                title="Copy reasoning"
                                data-i18n="[title]Copy reasoning;[aria-label]Copy reasoning"
                                aria-label="Copy reasoning"
                                tabIndex={0}
                                onPointerUp={event => event.stopPropagation()}
                                onClick={event => {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    copyReasoning();
                                }}
                            />
                            <button
                                type="button"
                                className={appendSx('mes_reasoning_edit mes_button fa-solid fa-pencil', m3ChatStyles.actionButton)}
                                hidden={message.reasoningEditing}
                                title="Edit reasoning"
                                data-i18n="[title]Edit reasoning;[aria-label]Edit reasoning"
                                aria-label="Edit reasoning"
                                tabIndex={0}
                                onClick={event => {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    startReasoningEdit();
                                }}
                            />
                        </div>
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
                        <i className={appendSx('fa-solid fa-circle-notch', m3ChatStyles.generationStatusSpinner)} aria-hidden="true" />
                        <span>{message.regenerationStatus}</span>
                    </output>
                ) : null}
                {message.replyRetryAvailable ? (
                    <div className={appendSx('generation_reply_retry', m3ChatStyles.retryRow)}>
                        <output>{translate('Reply failed.')}</output>
                        <button type="button" className={appendSx('menu_button', m3ChatStyles.retryButton)} onClick={() => { void commands?.triggerVisibleGeneration({ kind: 'retryReply' }); }}>
                            {translate('Retry')}
                        </button>
                    </div>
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
                    <div className={appendSx('mes_text', m3ChatStyles.text, m3ChatStyles.documentText, m3ChatStyles.assistantNote)}><MacroHelp /></div>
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
                        <i className={appendSx('fa-solid fa-circle-notch', m3ChatStyles.generationStatusSpinner)} aria-hidden="true" />
                        <span>{message.recoveryStatus}</span>
                    </output>
                ) : null}
                {message.failureNoticeVisible ? (
                    <output
                        className={appendSx('generation_failure_notice', m3ChatStyles.generationFailure)}
                        style={{ display: 'block' }}

>{translate('Generation failed. You can retry by sending a new message or keep chatting.')}</output>
                ) : null}
                <StaticHtml className={appendSx('mes_media_wrapper', m3ChatStyles.mediaWrapper)} html={render.mediaHtml} />
                <StaticHtml className={appendSx('mes_file_wrapper', m3ChatStyles.fileWrapper)} html={render.fileHtml} />
                <StaticHtml className="mes_bias" html={render.biasHtml} />
            </div>
        </div>
    );
}, (prev, next) => prev.message === next.message
    && prev.isLast === next.isLast
    && prev.commands === next.commands
    && prev.turnCard?.turnId === next.turnCard?.turnId
    && prev.turnCard?.position === next.turnCard?.position);
