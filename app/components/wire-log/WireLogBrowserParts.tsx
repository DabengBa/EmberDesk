import { Stack } from '@astryxdesign/core';
import * as stylex from '@stylexjs/stylex';
import { translate } from '../../lib/i18n/index.ts';
import { formatTimestamp, formatUsage } from './wire-log-helpers';
import { wireLogStyles as styles } from './wire-log.styles';
import type { WireLogConfig, WireLogListEntry, WireLogStatus } from './types';

function formatDuration(value: number | null | undefined): string {
    return typeof value === 'number' ? `${value} ms` : '—';
}

export interface WireLogBrowserMetaProps {
    config: WireLogConfig | null;
    configBusy: boolean;
    onToggle: () => void;
    onRefresh: () => void;
}

export function WireLogBrowserMeta({ config, configBusy, onToggle, onRefresh }: WireLogBrowserMetaProps) {
    return (
        <div {...stylex.props(styles.meta)}>
            <span {...stylex.props(styles.badge, config?.enabled ? styles.badgeOk : styles.badgeError)}>
                {config?.enabled ? translate('Tracing is on') : translate('Tracing is off')}
            </span>
            {config ? (
                <span>
                    {translate('Retained for ${0} days · body capture limit ${1} MiB')
                .replace('${0}', String(config.retentionDays))
                .replace('${1}', String(Math.round(config.maxFileBytes / 1024 / 1024 * 10) / 10))}
                    {config.persisted === false ? ` · ${translate('settings cannot be persisted')}` : ''}
                </span>
            ) : null}
            <button type="button" {...stylex.props(styles.button, config?.enabled ? styles.buttonActive : null)} disabled={configBusy || !config} onClick={onToggle}>
                {configBusy ? translate('Saving…') : config?.enabled ? translate('Turn tracing off') : translate('Turn tracing on')}
            </button>
            <button type="button" {...stylex.props(styles.button)} onClick={onRefresh}>
                {translate('Refresh')}
            </button>
        </div>
    );
}

export interface WireLogBrowserFiltersProps {
    keyword: string;
    modelFilter: string;
    statusFilter: '' | WireLogStatus;
    dateFilter: string;
    setKeyword: (value: string) => void;
    setModelFilter: (value: string) => void;
    setStatusFilter: (value: '' | WireLogStatus) => void;
    setDateFilter: (value: string) => void;
}

export function WireLogBrowserFilters({ keyword, modelFilter, statusFilter, dateFilter, setKeyword, setModelFilter, setStatusFilter, setDateFilter }: WireLogBrowserFiltersProps) {
    return (
        <div {...stylex.props(styles.toolbar)}>
            <label {...stylex.props(styles.field)}>
                <span {...stylex.props(styles.fieldLabel)}>{translate('Request ID / keyword')}</span>
                <input type="search" {...stylex.props(styles.input)} value={keyword} placeholder={translate('wl_… or model/chat')} onChange={event => setKeyword(event.target.value)} />
            </label>
            <label {...stylex.props(styles.field)}>
                <span {...stylex.props(styles.fieldLabel)}>{translate('Model')}</span>
                <input type="search" {...stylex.props(styles.input)} value={modelFilter} placeholder="gpt-5.2" onChange={event => setModelFilter(event.target.value)} />
            </label>
            <label {...stylex.props(styles.field)}>
                <span {...stylex.props(styles.fieldLabel)}>{translate('Status')}</span>
                <select {...stylex.props(styles.select)} value={statusFilter} onChange={event => setStatusFilter(event.target.value as '' | WireLogStatus)}>
                    <option value="">{translate('All')}</option>
                    <option value="completed">{translate('completed')}</option>
                    <option value="error">{translate('error')}</option>
                    <option value="pending">{translate('pending')}</option>
                </select>
            </label>
            <label {...stylex.props(styles.field)}>
                <span {...stylex.props(styles.fieldLabel)}>{translate('Date')}</span>
                <input type="date" {...stylex.props(styles.input)} value={dateFilter} onChange={event => setDateFilter(event.target.value)} />
            </label>
        </div>
    );
}

export interface WireLogBrowserListProps {
    entries: WireLogListEntry[];
    selectedId: string | null;
    listState: 'loading' | 'ready' | 'error';
    onSelect: (id: string) => void;
}

export function WireLogBrowserList({ entries, selectedId, listState, onSelect }: WireLogBrowserListProps) {
    return (
        <Stack as="ul" xstyle={styles.list} aria-label={translate('Wire Log records')}>
            {entries.map(entry => {
                const isActive = entry.id === selectedId;
                return (
                    <Stack as="li" key={entry.id}>
                        <button type="button" {...stylex.props(styles.row, isActive ? styles.rowActive : null)} aria-pressed={isActive} data-wire-log-entry={entry.id} onClick={() => onSelect(entry.id)}>
                            <span {...stylex.props(styles.rowTitle)}>
                                <span {...stylex.props(styles.rowTime)}>{formatTimestamp(entry.ts)}</span>
                                <span {...stylex.props(styles.badge, entry.status === 'error' ? styles.badgeError : styles.badgeOk)}>{translate(entry.status)}</span>
                                {entry.response?.streamed ? <span {...stylex.props(styles.badge)}>{translate('Streaming')}</span> : null}
                            </span>
                            <span {...stylex.props(styles.rowSub)}>{`${entry.context.model ?? translate('Unknown model')} · ${translate('${0} messages').replace('${0}', String(entry.request.messageCount))} · ${translate('${0} tools').replace('${0}', String(entry.request.toolCount))} · ${formatDuration(entry.response?.durationMs)}`}</span>
                            <span {...stylex.props(styles.rowSub)}>{`${translate('Tokens')} ${formatUsage(entry.response?.usage)}`}</span>
                            <span {...stylex.props(styles.rowSub)}>{entry.id}</span>
                            {entry.error ? <span {...stylex.props(styles.rowSub)}>{entry.error}</span> : null}
                        </button>
                    </Stack>
                );
            })}
            {listState === 'ready' && entries.length > 0 ? <Stack as="li" xstyle={styles.emptyNote}>{translate('No records match the current filters.')}</Stack> : null}
        </Stack>
    );
}
