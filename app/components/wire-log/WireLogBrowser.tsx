import { useCallback, useEffect, useMemo, useState } from 'react';
import * as stylex from '@stylexjs/stylex';

import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { WireLogDetail } from './WireLogDetail';
import { wireLogStyles as styles } from './wire-log.styles';
import { WireLogBrowserFilters, WireLogBrowserList, WireLogBrowserMeta } from './WireLogBrowserParts';
import { useWireLogConfigActions, useWireLogListRequest, useWireLogRecordActions } from './WireLogBrowserRequests';
import type {
    WireLogConfig,
    WireLogListEntry,
    WireLogRecord,
    WireLogStatus,
} from './types';

/**
 * Wire log viewer.
 *
 * Two requests drive it: a metadata list from `GET /api/wire-logs` and one
 * full record from `GET /api/wire-logs/:id` for the selected row. Status and
 * date filters are server-side (the server owns the date partitions); the
 * keyword and model filters run locally because the list projection carries
 * no message text, so a round-trip per keystroke would buy nothing.
 */

function entryMatchesKeyword(entry: WireLogListEntry, keyword: string): boolean {
    if (!keyword) {
        return true;
    }
    return [
        entry.id,
        entry.context.model,
        entry.context.charName,
        entry.context.chatId,
        entry.context.pipelineStep,
        entry.context.type,
        entry.request.url,
        entry.error,
    ]
        .filter((value): value is string => typeof value === 'string' && value.length > 0)
        .join(' ')
        .toLowerCase()
        .includes(keyword);
}

export type WireLogBrowserProps = {
    /** Dense embedding (drawer instead of page). */
    compact?: boolean;
    /**
     * Restricts the list to one chat session. The panel passes the active
     * chat id so the viewer opens scoped to the conversation being read;
     * `null` shows every session.
     */
    chatId?: string | null;
    onConfigChange?: (config: WireLogConfig) => void;
};

export function WireLogBrowser({ compact = false, chatId = null, onConfigChange }: WireLogBrowserProps) {
    useTranslated('');
    const [entries, setEntries] = useState<WireLogListEntry[]>([]);
    const [listState, setListState] = useState<'loading' | 'ready' | 'error'>('loading');
    const [listError, setListError] = useState('');
    const [keyword, setKeyword] = useState('');
    const [modelFilter, setModelFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState<'' | WireLogStatus>('');
    const [dateFilter, setDateFilter] = useState('');
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [record, setRecord] = useState<WireLogRecord | null>(null);
    const [recordState, setRecordState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
    const [recordError, setRecordError] = useState('');
    const [isDeleting, setIsDeleting] = useState(false);
    const [reloadToken, setReloadToken] = useState(0);
    const [config, setConfig] = useState<WireLogConfig | null>(null);
    const [configError, setConfigError] = useState('');
    const [configBusy, setConfigBusy] = useState(false);

    const loadList = useWireLogListRequest(statusFilter, dateFilter, chatId);
    const configActions = useWireLogConfigActions(setConfig, setConfigError, setConfigBusy, onConfigChange);
    const recordActions = useWireLogRecordActions(setRecord, setRecordState, setRecordError, setSelectedId, setReloadToken, setIsDeleting);

    const [listRequest, setListRequest] = useState({ loadList, reloadToken });
    if (listRequest.loadList !== loadList || listRequest.reloadToken !== reloadToken) {
        setListRequest({ loadList, reloadToken });
        setListState('loading');
        setListError('');
    }
    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        void loadList(signal).then(data => {
            if (signal.aborted) return;
            setEntries(data);
            setListState('ready');
        }, error => {
            if (signal.aborted) return;
            setListState('error');
            setListError(error instanceof Error ? error.message : String(error));
        });
        return () => controller.abort();
    }, [loadList, reloadToken]);

    useEffect(() => {
        const controller = new AbortController();
        void configActions.load(controller.signal);
        return () => controller.abort();
    }, [configActions]);

    const [recordRequest, setRecordRequest] = useState({ selectedId, reloadToken });
    if (recordRequest.selectedId !== selectedId || recordRequest.reloadToken !== reloadToken) {
        setRecordRequest({ selectedId, reloadToken });
        setRecord(null);
        setRecordState(selectedId ? 'loading' : 'idle');
        setRecordError('');
    }
    useEffect(() => {
        if (!selectedId) return;
        const controller = new AbortController();
        void recordActions.load(selectedId, controller.signal);
        return () => controller.abort();
    }, [selectedId, reloadToken, recordActions]);

    const deleteSelected = useCallback(async (id: string) => {
        await recordActions.remove(id, selectedId);
    }, [recordActions, selectedId]);

    const normalizedKeyword = keyword.trim().toLowerCase();
    const normalizedModel = modelFilter.trim().toLowerCase();
    const visibleEntries = useMemo(
        () => entries.filter(entry => {
            if (normalizedModel) {
                const model = (entry.context.model ?? entry.request.url ?? '').toLowerCase();
                if (!model.includes(normalizedModel)) {
                    return false;
                }
            }
            return entryMatchesKeyword(entry, normalizedKeyword);
        }),
        [entries, normalizedKeyword, normalizedModel],
    );

    return (
        <div {...stylex.props(styles.root)} data-wire-log-browser={compact ? 'compact' : 'full'}>
            <WireLogBrowserMeta config={config} configBusy={configBusy} onToggle={() => { void configActions.toggle(config); }} onRefresh={() => setReloadToken(token => token + 1)} />
            {configError ? (
                <div {...stylex.props(styles.status, styles.statusError)} role="alert">{configError}</div>
            ) : null}

            <WireLogBrowserFilters keyword={keyword} modelFilter={modelFilter} statusFilter={statusFilter} dateFilter={dateFilter} setKeyword={setKeyword} setModelFilter={setModelFilter} setStatusFilter={setStatusFilter} setDateFilter={setDateFilter} />
            <div {...stylex.props(styles.meta)}>
                <span>
                    {listState === 'ready'
                        ? translate('${0} / ${1} records').replace('${0}', String(visibleEntries.length)).replace('${1}', String(entries.length))
                        : listState === 'loading' ? translate('Loading…') : translate('The list failed to load')}
                </span>
            </div>

            {listState === 'error' ? (
                <div {...stylex.props(styles.status, styles.statusError)} role="alert">{listError}</div>
            ) : null}

            {listState === 'ready' && entries.length === 0 ? (
                <p {...stylex.props(styles.emptyNote)}>
                    {translate('No records yet. Once tracing is on, every real upstream generation leaves a request/response record here.')}
                </p>
            ) : null}

            <div {...stylex.props(styles.layout)}>
                <WireLogBrowserList entries={visibleEntries} selectedId={selectedId} listState={listState} onSelect={setSelectedId} />
                <WireLogDetail
                    record={record}
                    isLoading={recordState === 'loading'}
                    error={recordState === 'error' ? recordError : null}
                    onDelete={(id: string) => { void deleteSelected(id); }}
                    isDeleting={isDeleting}
                />
            </div>
        </div>
    );
}
