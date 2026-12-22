import { useCallback, useMemo, useState } from 'react';
import * as stylex from '@stylexjs/stylex';

import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { WireLogDetail } from './WireLogDetail';
import { wireLogStyles as styles } from './wire-log.styles';
import { WireLogBrowserFilters, WireLogBrowserList, WireLogBrowserMeta } from './WireLogBrowserParts';
import {
    useWireLogConfigQuery,
    useWireLogConfigToggle,
    useWireLogDeleteMutation,
    useWireLogListQuery,
    useWireLogRecordQuery,
    wireLogErrorMessage,
} from './WireLogBrowserRequests';
import type {
    WireLogConfig,
    WireLogListEntry,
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
    const [keyword, setKeyword] = useState('');
    const [modelFilter, setModelFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState<'' | WireLogStatus>('');
    const [dateFilter, setDateFilter] = useState('');
    const [selectedId, setSelectedId] = useState<string | null>(null);

    const listQuery = useWireLogListQuery(statusFilter, dateFilter, chatId);
    const configQuery = useWireLogConfigQuery();
    const configToggle = useWireLogConfigToggle(onConfigChange);
    const recordQuery = useWireLogRecordQuery(selectedId);
    const deleteMutation = useWireLogDeleteMutation(setSelectedId);

    const entries = useMemo(() => listQuery.data ?? [], [listQuery.data]);
    const listState: 'loading' | 'ready' | 'error' = listQuery.isError
        ? 'error'
        : listQuery.isPending
            ? 'loading'
            : 'ready';
    const listError = listQuery.isError ? wireLogErrorMessage(listQuery.error) : '';

    const config = configQuery.data ?? null;
    const configError = configToggle.isError
        ? wireLogErrorMessage(configToggle.error)
        : configQuery.isError
            ? wireLogErrorMessage(configQuery.error)
            : '';

    const record = selectedId ? (recordQuery.data ?? null) : null;
    const recordLoading = Boolean(selectedId) && recordQuery.isPending;
    const recordError = deleteMutation.isError
        ? wireLogErrorMessage(deleteMutation.error)
        : recordQuery.isError
            ? wireLogErrorMessage(recordQuery.error)
            : null;

    const handleSelect = useCallback((id: string | null) => {
        deleteMutation.reset();
        setSelectedId(id);
    }, [deleteMutation]);

    const handleToggleConfig = useCallback(() => {
        if (!config || configToggle.isPending) return;
        configToggle.mutate(config);
    }, [config, configToggle]);

    const handleRefresh = useCallback(() => {
        configToggle.reset();
        deleteMutation.reset();
        void listQuery.refetch();
        void configQuery.refetch();
        if (selectedId) {
            void recordQuery.refetch();
        }
    }, [configQuery, configToggle, deleteMutation, listQuery, recordQuery, selectedId]);

    const handleDelete = useCallback((id: string) => {
        deleteMutation.mutate(id);
    }, [deleteMutation]);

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
            <WireLogBrowserMeta config={config} configBusy={configToggle.isPending} onToggle={handleToggleConfig} onRefresh={handleRefresh} />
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
                <WireLogBrowserList entries={visibleEntries} selectedId={selectedId} listState={listState} onSelect={handleSelect} />
                <WireLogDetail
                    record={record}
                    isLoading={recordLoading}
                    error={recordError}
                    onDelete={handleDelete}
                    isDeleting={deleteMutation.isPending}
                />
            </div>
        </div>
    );
}
