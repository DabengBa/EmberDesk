import type { Dispatch, SetStateAction } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../lib/request';
import { translate } from '../../lib/i18n/index.ts';
import type { WireLogConfig, WireLogListEntry, WireLogRecord, WireLogStatus } from './types';

async function readJson(response: Response): Promise<unknown> {
    return response.json().catch(() => null);
}

function errorMessageFrom(data: unknown, fallback: string): string {
    const message = (data as { message?: unknown } | null)?.message;
    return typeof message === 'string' && message ? message : fallback;
}

export function wireLogErrorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

async function fetchWireLogList(statusFilter: '' | WireLogStatus, dateFilter: string, chatId: string | null, signal?: AbortSignal): Promise<WireLogListEntry[]> {
    const params = new URLSearchParams({ limit: '200' });
    if (statusFilter) params.set('status', statusFilter);
    if (dateFilter) params.set('date', dateFilter);
    if (chatId) params.set('chatId', chatId);
    const response = await apiFetch(`/api/wire-logs?${params.toString()}`, { method: 'GET', signal });
    const data = await readJson(response);
    if (!response.ok) throw new Error(errorMessageFrom(data, translate('Could not read the Wire Log list.')));
    if (!Array.isArray(data)) throw new Error(translate('The Wire Log list response is malformed.'));
    return data as WireLogListEntry[];
}

async function fetchWireLogConfig(signal?: AbortSignal): Promise<WireLogConfig> {
    const response = await apiFetch('/api/wire-logs/config', { method: 'GET', signal });
    const data = await readJson(response);
    if (!response.ok) throw new Error(errorMessageFrom(data, translate('Could not read the Wire Log settings.')));
    return data as WireLogConfig;
}

export async function toggleWireLogConfig(
    config: WireLogConfig,
    options?: {
        request?: typeof apiFetch;
        onConfigChange?: (next: WireLogConfig) => void;
    },
): Promise<WireLogConfig> {
    const request = options?.request ?? apiFetch;
    const response = await request('/api/wire-logs/config', { method: 'POST', body: { enabled: !config.enabled } });
    const data = await readJson(response);
    if (!response.ok) throw new Error(errorMessageFrom(data, translate('Could not save the Wire Log settings.')));
    const next = data as WireLogConfig;
    options?.onConfigChange?.(next);
    return next;
}

async function fetchWireLogRecord(selectedId: string, signal?: AbortSignal): Promise<WireLogRecord> {
    const response = await apiFetch(`/api/wire-logs/${encodeURIComponent(selectedId)}`, { method: 'GET', signal });
    const data = await readJson(response);
    if (!response.ok) throw new Error(errorMessageFrom(data, translate('Could not read this Wire Log record.')));
    return data as WireLogRecord;
}

async function deleteWireLogRecord(id: string): Promise<void> {
    const response = await apiFetch(`/api/wire-logs/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!response.ok) throw new Error(errorMessageFrom(await readJson(response), translate('Delete failed.')));
}

export function useWireLogListQuery(statusFilter: '' | WireLogStatus, dateFilter: string, chatId: string | null) {
    return useQuery({
        queryKey: ['wire-logs', 'list', chatId, dateFilter, statusFilter],
        queryFn: ({ signal }) => fetchWireLogList(statusFilter, dateFilter, chatId, signal),
        retry: false,
    });
}

export function useWireLogConfigQuery() {
    return useQuery({
        queryKey: ['wire-logs', 'config'],
        queryFn: ({ signal }) => fetchWireLogConfig(signal),
        retry: false,
    });
}

export function useWireLogConfigToggle(onConfigChange?: (config: WireLogConfig) => void) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (config: WireLogConfig) => toggleWireLogConfig(config),
        onSuccess: next => {
            queryClient.setQueryData(['wire-logs', 'config'], next);
            onConfigChange?.(next);
        },
    });
}

export function useWireLogRecordQuery(selectedId: string | null) {
    return useQuery({
        queryKey: ['wire-logs', 'record', selectedId],
        queryFn: ({ signal }) => fetchWireLogRecord(selectedId!, signal),
        enabled: Boolean(selectedId),
        retry: false,
    });
}

export function useWireLogDeleteMutation(setSelectedId: Dispatch<SetStateAction<string | null>>) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (id: string) => deleteWireLogRecord(id),
        onSuccess: (_data, id) => {
            setSelectedId(current => (current === id ? null : current));
            queryClient.removeQueries({ queryKey: ['wire-logs', 'record', id] });
            void queryClient.invalidateQueries({ queryKey: ['wire-logs', 'list'] });
        },
    });
}
