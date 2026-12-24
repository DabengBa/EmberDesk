import { Button, DateInput, Selector, Stack, Text, TextInput } from '@astryxdesign/core';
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
    const toggleLabel = configBusy ? translate('Saving…') : config?.enabled ? translate('Turn tracing off') : translate('Turn tracing on');
    return (
        <Stack xstyle={styles.meta}>
            <Text xstyle={[styles.badge, config?.enabled ? styles.badgeOk : styles.badgeError]}>
                {config?.enabled ? translate('Tracing is on') : translate('Tracing is off')}
            </Text>
            {config ? (
                <Text>
                    {translate('Retained for ${0} days · body capture limit ${1} MiB')
                .replace('${0}', String(config.retentionDays))
                .replace('${1}', String(Math.round(config.maxFileBytes / 1024 / 1024 * 10) / 10))}
                    {config.persisted === false ? ` · ${translate('settings cannot be persisted')}` : ''}
                </Text>
            ) : null}
            <Button
                label={toggleLabel}
                size="sm"
                xstyle={[styles.button, config?.enabled ? styles.buttonActive : null]}
                isDisabled={configBusy || !config}
                onClick={onToggle}
            />
            <Button label={translate('Refresh')} size="sm" xstyle={styles.button} onClick={onRefresh} />
        </Stack>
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
        <Stack xstyle={styles.toolbar}>
            <TextInput
                type="search"
                size="sm"
                label={translate('Request ID / keyword')}
                value={keyword}
                placeholder={translate('wl_… or model/chat')}
                onChange={setKeyword}
                containerXstyle={styles.field}
                controlXstyle={styles.input}
            />
            <TextInput
                type="search"
                size="sm"
                label={translate('Model')}
                value={modelFilter}
                placeholder="gpt-5.2"
                onChange={setModelFilter}
                containerXstyle={styles.field}
                controlXstyle={styles.input}
            />
            <Selector
                size="sm"
                label={translate('Status')}
                value={statusFilter}
                onChange={value => setStatusFilter(value as '' | WireLogStatus)}
                options={[
                    { value: '', label: translate('All') },
                    { value: 'completed', label: translate('completed') },
                    { value: 'error', label: translate('error') },
                    { value: 'pending', label: translate('pending') },
                ]}
                containerXstyle={styles.field}
                controlXstyle={styles.select}
            />
            <DateInput
                size="sm"
                label={translate('Date')}
                value={dateFilter ? (dateFilter as `${number}${number}${number}${number}-${number}${number}-${number}${number}`) : undefined}
                onChange={value => setDateFilter(value ?? '')}
                containerXstyle={styles.field}
                controlXstyle={styles.input}
            />
        </Stack>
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
                        <Button
                            label={entry.id}
                            variant="ghost"
                            xstyle={[styles.row, isActive ? styles.rowActive : null]}
                            aria-pressed={isActive}
                            data-wire-log-entry={entry.id}
                            onClick={() => onSelect(entry.id)}
                        >
                            <Text xstyle={styles.rowTitle}>
                                <Text xstyle={styles.rowTime}>{formatTimestamp(entry.ts)}</Text>
                                <Text xstyle={[styles.badge, entry.status === 'error' ? styles.badgeError : styles.badgeOk]}>{translate(entry.status)}</Text>
                                {entry.response?.streamed ? <Text xstyle={styles.badge}>{translate('Streaming')}</Text> : null}
                            </Text>
                            <Text xstyle={styles.rowSub}>{`${entry.context.model ?? translate('Unknown model')} · ${translate('${0} messages').replace('${0}', String(entry.request.messageCount))} · ${translate('${0} tools').replace('${0}', String(entry.request.toolCount))} · ${formatDuration(entry.response?.durationMs)}`}</Text>
                            <Text xstyle={styles.rowSub}>{`${translate('Tokens')} ${formatUsage(entry.response?.usage)}`}</Text>
                            <Text xstyle={styles.rowSub}>{entry.id}</Text>
                            {entry.error ? <Text xstyle={styles.rowSub}>{entry.error}</Text> : null}
                        </Button>
                    </Stack>
                );
            })}
            {listState === 'ready' && entries.length > 0 ? <Stack as="li" xstyle={styles.emptyNote}>{translate('No records match the current filters.')}</Stack> : null}
        </Stack>
    );
}
