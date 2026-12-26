import { Button, Heading, IconButton, Stack, Text, TextArea, TextInput } from '@astryxdesign/core';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { createHistoryPanelController } from '../../lib/history-panel-service';
import { getRecoveryUnsentText, type RecoveryDraft } from '../../lib/chat-recovery-drafts';
import { createSelectChatPresentation } from './select-chat-presentation';
import * as stylex from '@stylexjs/stylex';
import { m3SelectChatStyles } from '../../styles/m3-dialogues.styles';
import { popupSafariStyles } from '../local-dialogs/popup-safari.styles';
import { ChatBackupsBrowser, type ChatBackupsCommands } from '../chat-backups/ChatBackupsBrowser';
import { LiveSelectChatList, type SelectChatListItem, type SelectChatListBridge, type SelectChatListState } from './SelectChatList';
import { AppIcon } from '@/components/icons/AppIcon';
import { HiddenFileInput } from '@/components/fields/HiddenFileInput';

export interface RecoveryDraftBridge {
    list(): Promise<RecoveryDraft[]>;
    exportDraft(draft: RecoveryDraft): void;
    restoreDraft(draft: RecoveryDraft): Promise<string>;
    listPendingDeletes(): Promise<Array<{ account: string; avatar: string; chat: string }>>;
    retryDelete(item: { account: string; avatar: string; chat: string }): Promise<void>;
}

function useRecoveryEvent(bridge: RecoveryDraftBridge, setItems: (value: Array<{ account: string; avatar: string; chat: string }>) => void, setError: (value: string) => void) {
    useEffect(() => {
        let active = true, revision = 0;
        const refresh = () => {
            const request = ++revision;
            void bridge.listPendingDeletes().then(value => {
                if (active && request === revision) { setItems(value); setError(''); }
            }, () => { if (active && request === revision) { setItems([]); setError(translate('Pending deletions could not be read from this browser.')); } });
        };
        window.addEventListener('emberdesk:recovery-drafts-changed', refresh);
        refresh();
        return () => { active = false; window.removeEventListener('emberdesk:recovery-drafts-changed', refresh); };
    }, [bridge, setItems, setError]);
}

function PendingDeleteRow({ item, busy, onRetry }: { item: { account: string; avatar: string; chat: string }; busy: boolean; onRetry: (item: { account: string; avatar: string; chat: string }) => void }) {
    return <Stack as="li" xstyle={m3SelectChatStyles.recoveryRow}>
        <Text as="span">{item.chat} · {item.avatar}</Text>{' '}
        <Button type="button" variant="secondary" size="sm" label={translate('Retry deletion')} className="menu_button" isDisabled={busy} onClick={() => onRetry(item)}>{translate('Retry deletion')}</Button>
    </Stack>;
}

function PendingHistoryDeletes({ bridge }: { bridge: RecoveryDraftBridge }) {
    const [items, setItems] = useState<Array<{ account: string; avatar: string; chat: string }>>([]);
    const [error, setError] = useState('');
    const [actionError, setActionError] = useState('');
    const [busy, setBusy] = useState(false);
    useRecoveryEvent(bridge, setItems, setError);
    if (!items.length && !error && !actionError) return null;
    const retry = (item: { account: string; avatar: string; chat: string }) => {
        setBusy(true);
        setActionError('');
        void bridge.retryDelete(item).catch(() => setActionError(translate('Deletion is still unconfirmed. Retry later.'))).finally(() => setBusy(false));
    };
    return <Stack as="section" xstyle={m3SelectChatStyles.recovery} data-testid="pending-history-deletions" aria-label={translate('Unconfirmed deletions')}>
        <Heading level={3} xstyle={m3SelectChatStyles.recoveryTitle}>{translate('Unconfirmed deletions')}</Heading>
        <Text as="p">{translate('The server response was not confirmed. Retry uses the same deletion request; it will not delete a newer version.')}</Text>
        {error && <Text as="p" role="alert">{error}</Text>}
        {actionError && <Text as="p" role="alert">{actionError}</Text>}
        <Stack as="ul" xstyle={m3SelectChatStyles.recoveryList}>{items.map(item => <PendingDeleteRow key={`${item.avatar}:${item.chat}`} item={item} busy={busy} onRetry={retry} />)}</Stack>
    </Stack>;
}

const recoveryDate = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'short' });

function RecoveryDrafts({ bridge }: { bridge: RecoveryDraftBridge }) {
    const [drafts, setDrafts] = useState<RecoveryDraft[]>([]);
    const [error, setError] = useState(false);
    const [busy, setBusy] = useState<string | null>(null);
    const [notice, setNotice] = useState('');
    const [shown, setShown] = useState<string | null>(null);
    useEffect(() => {
        let active = true, revision = 0;
        const refresh = () => {
            const request = ++revision;
            void bridge.list().then(items => {
                if (active && request === revision) { setDrafts(items); setError(false); }
            }, () => { if (active && request === revision) { setDrafts([]); setError(true); } });
        };
        window.addEventListener('emberdesk:recovery-drafts-changed', refresh);
        refresh();
        return () => { active = false; window.removeEventListener('emberdesk:recovery-drafts-changed', refresh); };
    }, [bridge]);
    if (!drafts.length && !error) return null;
    return <Stack as="section" xstyle={[m3SelectChatStyles.recovery, m3SelectChatStyles.recoveryDraft]} data-testid="chat-recovery-drafts" aria-label={translate('Recovery drafts')}>
        <Heading level={3} xstyle={m3SelectChatStyles.recoveryTitle}>{translate('Recovery drafts')}</Heading>
        {error && <Text as="p" role="alert">{translate('Recovery drafts could not be read from this browser.')}</Text>}
        {notice && <output>{notice}</output>}
        <Stack as="ul" xstyle={m3SelectChatStyles.recoveryList}>{drafts.map(draft => <Stack as="li" xstyle={m3SelectChatStyles.recoveryRow} key={draft.id}>
            <Text as="span" xstyle={m3SelectChatStyles.recoveryIdentity}>{draft.identity.chat}<small {...stylex.props(m3SelectChatStyles.recoveryMeta)}>{recoveryDate.format(draft.updatedAt).replaceAll('-', '/')}</small></Text>
            <Button type="button" variant="primary" size="sm" label={translate('Restore as new chat')} xstyle={[m3SelectChatStyles.miniButton, m3SelectChatStyles.restoreButton]} isDisabled={busy !== null} onClick={() => {
                setBusy(draft.id);
                setNotice('');
                void bridge.restoreDraft(draft).then(name => setNotice(`${translate('Created recovery chat')}: ${name}`), () => setNotice(translate('Could not create the recovery chat. The local copy is unchanged; retry or export it.'))).finally(() => setBusy(null));
            }}>{translate('Restore as new chat')}</Button>{' '}
            <Button type="button" variant="ghost" size="sm" label={translate('Export recovery data')} xstyle={[m3SelectChatStyles.miniButton, m3SelectChatStyles.ghostButton]} onClick={() => bridge.exportDraft(draft)}>{translate('Export recovery data')}</Button>
            {' '}<Button type="button" variant="ghost" size="sm" label={translate(shown === draft.id ? 'Hide unsent text' : 'Show unsent text')} xstyle={[m3SelectChatStyles.miniButton, m3SelectChatStyles.ghostButton]} aria-expanded={shown === draft.id} onClick={() => setShown(shown === draft.id ? null : draft.id)}>{translate(shown === draft.id ? 'Hide unsent text' : 'Show unsent text')}</Button>
            {shown === draft.id && <Stack xstyle={m3SelectChatStyles.recoveryText}>
                <Text as="p">{translate('Select and copy the text you need. Nothing is inserted or overwritten automatically. Export contains the complete recovery data.')}</Text>
                {getRecoveryUnsentText(draft.snapshot).map((item) => <label key={`${item.kind}-${item.messageId ?? 'composer'}`} {...stylex.props(m3SelectChatStyles.recoveryUnsentLabel)}>
                    {item.kind === 'composer' ? translate('Composer draft') : `${translate(item.kind === 'message' ? 'Message edit draft' : 'Reasoning edit draft')} ${item.messageId}`}
                    <TextArea label={translate('Recovery draft text')} isLabelHidden isReadOnly value={item.text} onFocus={event => event.currentTarget.select()} controlClassName={`text_pole ${stylex.props(m3SelectChatStyles.recoveryUnsentText).className ?? ''}`.trim()} />
                </label>)}
                {getRecoveryUnsentText(draft.snapshot).length === 0 && <Text as="p">{translate('No unsent text was captured in this snapshot.')}</Text>}
            </Stack>}
        </Stack>)}</Stack>
    </Stack>;
}

/**
 * React owns the retained dialog shell and its inner popup markup.
 */
export function SelectChatPopup({ controller, listState, listBridge, onSearch, onClose, onNewChat, onImportFile, recovery, backupCommands, registerPresentation, onClosed }: { controller: ReturnType<typeof createHistoryPanelController<SelectChatListItem>>; listState: Omit<SelectChatListState, 'items' | 'searchQuery' | 'highlightNames' | 'loading'> & { characterName?: string }; listBridge: SelectChatListBridge; onSearch: (query: string) => void; onClose: () => void; onNewChat: () => void; onImportFile: (input: HTMLInputElement) => void; recovery?: RecoveryDraftBridge; backupCommands?: ChatBackupsCommands; registerPresentation: (value: ReturnType<typeof createSelectChatPresentation> | null) => void; onClosed: () => void }) {
    useTranslated('');
    const importInput = useRef<HTMLInputElement>(null);
    const searchInput = useRef<HTMLInputElement>(null);
    useLayoutEffect(() => {
        const dialog = searchInput.current?.closest('dialog');
        if (!dialog) return;
        const presentation = createSelectChatPresentation(dialog, () => searchInput.current, onClosed);
        registerPresentation(presentation);
        return () => { registerPresentation(null); presentation.dispose(); };
    }, [onClosed, registerPresentation]);
    const searchLabel = useTranslated('Search chats');
    const { searchQuery, busy, items } = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
    return (
        <>
            <Stack direction="horizontal" {...{ name: 'selectChatPopupHeader' }} xstyle={m3SelectChatStyles.header}>
                <Heading level={2} id="selectChatPopupHeaderText" xstyle={m3SelectChatStyles.title}>
                    {listState.avatarImg && <img {...stylex.props(m3SelectChatStyles.titleAvatar)} src={listState.avatarImg} alt="" />}
                    <Text as="span" xstyle={m3SelectChatStyles.titleText}><Text as="span" id="ChatHistoryCharName">{listState.characterName ? `${listState.characterName} · ` : ''}</Text>{translate('Chat History')} <Text as="span" xstyle={m3SelectChatStyles.count}>({items.length})</Text></Text>
                </Heading>
                <IconButton id="select_chat_cross" variant="ghost" xstyle={[m3SelectChatStyles.touchControl, m3SelectChatStyles.ghostButton]} label={translate('Close')} onClick={onClose} icon={<AppIcon name="xmark" />} />
            </Stack>
            <Stack direction="horizontal" xstyle={m3SelectChatStyles.toolbar}>
                <Stack id="select_chat_import" xstyle={m3SelectChatStyles.import}>
                    <form id="form_import_chat" method="post" encType="multipart/form-data" hidden onSubmit={(event) => event.preventDefault()}>
                        <HiddenFileInput id="chat_import_file" accept=".json, .jsonl, .zip" multiple name="avatar" ref={importInput} onChange={event => onImportFile(event.currentTarget)} />
                        <input type="hidden" id="chat_import_file_type" name="file_type" className="text_pole" defaultValue="" autoComplete="off" />
                        <input type="hidden" id="chat_import_avatar_url" name="avatar_url" className="text_pole" defaultValue="" autoComplete="off" />
                        <input type="hidden" id="chat_import_character_name" name="character_name" className="text_pole" defaultValue="" autoComplete="off" />
                    </form>
                </Stack>
                <TextInput type="search" id="select_chat_search" label={searchLabel} isLabelHidden ref={searchInput} controlClassName={stylex.props(m3SelectChatStyles.search).className} aria-label={searchLabel} placeholder={`${searchLabel}…`} autoComplete="off" value={searchQuery} onChange={next => onSearch(next)} />
                <Button id="newChatFromManageScreenButton" xstyle={[m3SelectChatStyles.miniButton, m3SelectChatStyles.touchControl]} variant="ghost" label={translate('New Chat')} onClick={onNewChat} icon={<AppIcon name="plus" />} />
                <Button id="chat_import_button" xstyle={[m3SelectChatStyles.miniButton, m3SelectChatStyles.touchControl]} variant="ghost" label={translate('Import Chat')} onClick={() => importInput.current?.click()} icon={<AppIcon name="file-import" />}>{translate('Import')}</Button>
                {backupCommands && <ChatBackupsBrowser commands={backupCommands} triggerStyle={[m3SelectChatStyles.miniButton, m3SelectChatStyles.touchControl]} />}
            </Stack>
            {recovery && <><PendingHistoryDeletes bridge={recovery} /><RecoveryDrafts bridge={recovery} /></>}

            <Stack id="select_chat_div" aria-busy={busy} {...stylex.props(m3SelectChatStyles.list, popupSafariStyles.selectChatList)}>
                <LiveSelectChatList controller={controller} state={{ ...listState, items: [], searchQuery: '', highlightNames: [], loading: false }} bridge={{ ...listBridge, controller }} />
            </Stack>
        </>
    );
}
