import { t, translate, useTranslated } from '../../compat/i18n.js';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { createHistoryPanelController, HistoryExportFormat } from '../../lib/history-panel-service';
import { selectChatListStyles as styles } from './select-chat-list.styles';

function mergeSx(
    legacyClass: string,
    ...styleList: ReadonlyArray<StyleXStyles | false | null | undefined>
): { className: string; style?: CSSProperties } {
    const sx = stylex.props(...styleList);
    return {
        className: sx.className ? `${legacyClass} ${sx.className}` : legacyClass,
        style: sx.style as CSSProperties | undefined,
    };
}

/**
 * React-owned past-chat rows preserve the existing keyboard and row selectors.
 */
export interface SelectChatListItem {
    fileName: string;
    fileSize: string;
    messageCount: number;
    preview: string;
    dateLabel: string;
}

export interface SelectChatListState {
    items: SelectChatListItem[];
    /** file_name of the currently open chat — gets the highlight attribute. */
    currentChat: string;
    avatarImg: string;
    searchQuery: string;
    highlightNames?: string[];
    loading?: boolean;
}

export interface SelectChatListBridge {
    /** Empties the search box and retriggers the input handler (legacy path). */
    clearSearch?(): void;
    openChat?(fileName: string): void | Promise<void>;
    renameChat?(fileName: string): void | Promise<void>;
    exportChat?(fileName: string, format: HistoryExportFormat): void | Promise<void>;
    deleteChat?(fileName: string): void | Promise<void>;
    highlightRow?(row: HTMLElement): void;
    controller?: ReturnType<typeof createHistoryPanelController<SelectChatListItem>>;
}

const BRANCH_SUFFIX = / - Branch (#\d+)$/;

function splitChatName(fileName: string): { baseName: string; branchSuffix: string } {
    const match = fileName.match(BRANCH_SUFFIX);
    return match ? { baseName: fileName.slice(0, match.index), branchSuffix: match[1] } : { baseName: fileName, branchSuffix: '' };
}

function SelectChatRow({ item, isCurrent, bridge }: { item: SelectChatListItem; isCurrent: boolean; bridge: SelectChatListBridge }) {
    useTranslated('');
    const [menuOpen, setMenuOpen] = useState(false);
    const menuRoot = useRef<HTMLDivElement>(null);
    const popupRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const { baseName, branchSuffix } = splitChatName(item.fileName);
    const [popupStyle, setPopupStyle] = useState<CSSProperties | undefined>(undefined);
    const portalTarget = menuOpen ? menuRoot.current?.closest('dialog') : null;
    useEffect(() => {
        if (!menuOpen) return;
        popupRef.current?.querySelector('button')?.focus();
    }, [menuOpen]);
    useLayoutEffect(() => {
        if (!menuOpen) return;
        const popup = popupRef.current;
        popup?.showPopover();
        const updatePosition = () => {
            const trigger = triggerRef.current;
            const popup = popupRef.current;
            if (!trigger || !popup) return;
            const rect = trigger.getBoundingClientRect();
            const width = popup.offsetWidth;
            const height = popup.offsetHeight;
            const margin = 4;
            setPopupStyle({
                top: Math.max(margin, Math.min(rect.bottom + margin, globalThis.innerHeight - height - margin)),
                left: Math.max(margin, Math.min(rect.right - width, globalThis.innerWidth - width - margin)),
            });
        };
        updatePosition();
        globalThis.addEventListener('scroll', updatePosition, true);
        globalThis.addEventListener('resize', updatePosition);
        return () => {
            globalThis.removeEventListener('scroll', updatePosition, true);
            globalThis.removeEventListener('resize', updatePosition);
        };
    }, [menuOpen]);
    return (
        <div {...mergeSx('select_chat_block_wrapper flex-container', styles.wrapper)}>
            <div
                {...mergeSx('select_chat_block wide100p', styles.block, isCurrent && styles.blockHighlighted)}
                role="group"
                aria-label={item.fileName}
                tabIndex={-1}
                onClick={bridge.openChat ? event => {
                    if ((event.target as Element).closest('.chat-file-action')) return;
                    event.stopPropagation();
                    void bridge.openChat?.(item.fileName);
                } : undefined}
                {...{ file_name: item.fileName }}
                {...(isCurrent ? { highlight: 'true' } : {})}
            >
                <div {...mergeSx('select_chat_name_wrapper', styles.nameWrapper)}>
                    <div {...mergeSx('select_chat_title', styles.title)}>
                        <button type="button" {...mergeSx('select_chat_open', styles.openButton)} aria-label={`${translate('Open chat')}: ${item.fileName}`}>
                            <span {...mergeSx('select_chat_block_filename select_chat_block_filename_item', styles.filenameItem, styles.filename)} title={item.fileName}>
                                {baseName}
                                {branchSuffix ? <span {...mergeSx('select_chat_branch_badge', styles.branchBadge)}><i className="fa-solid fa-code-branch" aria-hidden="true" /> {translate('Branch')} {branchSuffix}</span> : null}
                                {isCurrent ? <span {...mergeSx('select_chat_current_badge', styles.currentBadge)}>{translate('Current')}</span> : null}
                            </span>
                        </button>
                        <div {...mergeSx('select_chat_actions flex-container gap10px', styles.actions)}>
                            <button type="button" title={translate('Rename chat file')} aria-label={translate('Rename chat file')} {...mergeSx('renameChatButton chat-file-action fa-solid fa-pencil fa-sm', styles.actionButton)} data-i18n="[title][aria-label]Rename chat file" onClick={bridge.renameChat ? event => { event.stopPropagation(); void bridge.renameChat?.(item.fileName); } : undefined} />
                            <div {...mergeSx('select-chat-more', styles.moreMenu)} ref={menuRoot}>
                                <button
                                    ref={triggerRef}
                                    type="button"
                                    title={translate('More')}
                                    aria-label={`${translate('More')}: ${item.fileName}`}

                                    aria-expanded={menuOpen}
                                    {...mergeSx('select-chat-more-trigger chat-file-action fa-solid fa-ellipsis-vertical', styles.actionButton, styles.moreTrigger, menuOpen && styles.moreTriggerOpen)}
                                    data-i18n="[title][aria-label]More"
                                    onClick={event => { event.stopPropagation(); setMenuOpen(open => !open); }}
                                />
                                {portalTarget ? createPortal(
                                    <div
                                        ref={popupRef}
                                        {...mergeSx('select-chat-more-menu show', styles.morePopup)}
                                        style={popupStyle}
                                        popover="auto"
                                        role="group"
                                        aria-label={translate('More')}
                                        onToggle={event => { if (event.newState === 'closed') setMenuOpen(false); }}
                                        onKeyDown={event => {
                                            if (event.key === 'Escape') {
                                                event.preventDefault();
                                                event.stopPropagation();
                                                setMenuOpen(false);
                                                triggerRef.current?.focus();
                                            }
                                        }}
                                    >
                                        {([
                                            ['jsonl', 'Export JSONL chat file', 'exportRawChatButton'],
                                            ['zip', 'Export chat with attachments (ZIP)', ''],
                                            ['txt', 'Download chat as plain text document', 'exportChatButton'],
                                        ] as const).map(([format, label, legacyClass]) => <button key={format} type="button" data-format={format} {...mergeSx(`${legacyClass} chat-file-action`, styles.menuItem)} onClick={event => {
                                            event.stopPropagation();
                                            setMenuOpen(false);
                                            triggerRef.current?.focus();
                                            void bridge.exportChat?.(item.fileName, format);
                                        }}>{translate(label)}</button>)}
                                    </div>,
                                    portalTarget,
                                ) : null}
                            </div>
                            <button type="button" title={translate('Delete chat file')} aria-label={translate('Delete chat file')} {...{ file_name: item.fileName }} {...mergeSx('PastChat_cross chat-file-action fa-solid fa-trash-can', styles.actionButton, styles.deleteAction)} data-i18n="[title][aria-label]Delete chat file" onClick={bridge.deleteChat ? event => { event.stopPropagation(); void bridge.deleteChat?.(item.fileName); } : undefined} />
                        </div>
                    </div>
                    <div {...mergeSx('select_chat_details select_chat_info flex-container', styles.info)}>
                        <small {...mergeSx('chat_messages_date select_chat_block_filename_item', styles.filenameItem, styles.metaItem)}>{item.dateLabel}</small>
                        <small {...mergeSx('chat_messages_num select_chat_block_filename_item', styles.filenameItem, styles.metaItem)}>· {t`${item.messageCount} messages`}</small>
                        <small {...mergeSx('chat_file_size select_chat_block_filename_item', styles.filenameItem, styles.metaItem)}>· {item.fileSize.replace(/^(\d+(?:\.\d+)?)\s*(\w+)$/, (_, amount, unit) => `${Number(amount) < 10 ? Number(amount) : Math.round(Number(amount))} ${unit}`)}</small>
                    </div>
                </div>
                <div {...mergeSx('select_chat_block_mes', styles.preview)}>{item.preview}</div>
            </div>
        </div>
    );
}

export function SelectChatList({ state, bridge }: { state: SelectChatListState; bridge: SelectChatListBridge }) {
    useTranslated('');
    const highlightedItems = useRef<SelectChatListItem[] | null>(null);
    useLayoutEffect(() => {
        if (state.loading || highlightedItems.current === state.items || !state.highlightNames?.length) return;
        highlightedItems.current = state.items;
        const container = document.getElementById('select_chat_div');
        if (!container) return;
        const rows = Array.from(container.querySelectorAll<HTMLElement>('.select_chat_block_wrapper'));
        for (const name of state.highlightNames) {
            const row = rows.find(element => element.querySelector('.select_chat_block')?.getAttribute('file_name') === name);
            if (!row) continue;
            container.scrollTop += row.getBoundingClientRect().top - container.getBoundingClientRect().top;
            bridge.highlightRow?.(row);
        }
    }, [state.items, state.highlightNames, state.loading, bridge]);
    if (state.items.length === 0) {
        return (
            <output id="select_chat_empty" {...mergeSx('select_chat_empty', styles.empty)}>
                <span>{state.searchQuery ? translate('No chats match your search.') : translate('No saved chats yet.')}</span>
                {state.searchQuery ? (
                    <button type="button" {...mergeSx('menu_button', styles.emptyButton)} onClick={() => bridge.clearSearch?.()}>
                        {translate('Clear search')}
                    </button>
                ) : null}
            </output>
        );
    }

    return (
        <>
            {state.items.map(item => (
                <SelectChatRow
                    key={item.fileName}
                    item={item}
                    isCurrent={state.currentChat === item.fileName}
                    bridge={bridge}
                />
            ))}
        </>
    );
}

/** Subscribe at the React boundary so loaded rows and search state have one owner. */
export function LiveSelectChatList({ controller, state, bridge }: { controller: NonNullable<SelectChatListBridge['controller']>; state: SelectChatListState; bridge: SelectChatListBridge }) {
    const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
    useLayoutEffect(() => {
        controller.commitRenderedSelection(snapshot.items.find(item => item.fileName === state.currentChat)?.fileName ?? null);
        return () => controller.commitRenderedSelection(null);
    });
    return <SelectChatList state={{ ...state, items: snapshot.items, searchQuery: snapshot.searchQuery, highlightNames: snapshot.highlightNames, loading: snapshot.loading }} bridge={bridge} />;
}
