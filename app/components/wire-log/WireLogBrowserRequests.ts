import { useCallback } from 'react';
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

function functionErrorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

export function useWireLogListRequest(statusFilter: '' | WireLogStatus, dateFilter: string, chatId: string | null) {
    return useCallback(async (signal: AbortSignal) => {
        const params = new URLSearchParams({ limit: '200' });
        if (statusFilter) params.set('status', statusFilter);
        if (dateFilter) params.set('date', dateFilter);
        if (chatId) params.set('chatId', chatId);
        const response = await apiFetch(`/api/wire-logs?${params.toString()}`, { method: 'GET', signal });
        const data = await readJson(response);
        if (!response.ok) throw new Error(errorMessageFrom(data, translate('Could not read the Wire Log list.')));
        if (!Array.isArray(data)) throw new Error(translate('The Wire Log list response is malformed.'));
        return data as WireLogListEntry[];
    }, [chatId, dateFilter, statusFilter]);
}

export function useWireLogConfigActions(setConfig: (config: WireLogConfig) => void, setConfigError: (error: string) => void, setConfigBusy: (busy: boolean) => void, onConfigChange?: (config: WireLogConfig) => void) {
    const load = useCallback(async (signal: AbortSignal): Promise<WireLogConfig | undefined> => {
        try {
            const response = await apiFetch('/api/wire-logs/config', { method: 'GET', signal });
            const data = await readJson(response);
            if (!response.ok) throw new Error(errorMessageFrom(data, translate('Could not read the Wire Log settings.')));
            if (!signal.aborted) {
                const config = data as WireLogConfig;
                setConfig(config);
                return config;
            }
        } catch (error) {
            if (!signal.aborted) setConfigError(functionErrorMessage(error));
        }
    }, [setConfig, setConfigError]);

    const toggle = useCallback(async (config: WireLogConfig | null): Promise<void> => {
        if (!config) return;
        setConfigBusy(true);
        setConfigError('');
        try {
            const response = await apiFetch('/api/wire-logs/config', { method: 'POST', body: { enabled: !config.enabled } });
            const data = await readJson(response);
            if (!response.ok) throw new Error(errorMessageFrom(data, translate('Could not save the Wire Log settings.')));
            const next = data as WireLogConfig;
            setConfig(next);
            onConfigChange?.(next);
        } catch (error) {
            setConfigError(functionErrorMessage(error));
        } finally {
            setConfigBusy(false);
        }
    }, [onConfigChange, setConfig, setConfigBusy, setConfigError]);

    return { load, toggle };
}

export function useWireLogRecordActions(setRecord: (record: WireLogRecord | null) => void, setRecordState: (state: 'loading' | 'ready' | 'error' | 'idle') => void, setRecordError: (error: string) => void, setSelectedId: (id: string | null) => void, setReloadToken: (update: (token: number) => number) => void, setIsDeleting: (deleting: boolean) => void) {
    const load = useCallback(async (selectedId: string, signal: AbortSignal): Promise<void> => {
        try {
            const response = await apiFetch(`/api/wire-logs/${encodeURIComponent(selectedId)}`, { method: 'GET', signal });
            const data = await readJson(response);
            if (!response.ok) throw new Error(errorMessageFrom(data, translate('Could not read this Wire Log record.')));
            if (!signal.aborted) {
                setRecord(data as WireLogRecord);
                setRecordState('ready');
            }
        } catch (error) {
            if (!signal.aborted) {
                setRecord(null);
                setRecordState('error');
                setRecordError(functionErrorMessage(error));
            }
        }
    }, [setRecord, setRecordError, setRecordState]);

    const remove = useCallback(async (id: string, selectedId: string | null): Promise<void> => {
        setIsDeleting(true);
        setRecordError('');
        try {
            const response = await apiFetch(`/api/wire-logs/${encodeURIComponent(id)}`, { method: 'DELETE' });
            if (!response.ok) throw new Error(errorMessageFrom(await readJson(response), translate('Delete failed.')));
            if (selectedId === id) {
                setSelectedId(null);
                setRecord(null);
            }
            setReloadToken(token => token + 1);
        } catch (error) {
            setRecordError(functionErrorMessage(error));
        } finally {
            setIsDeleting(false);
        }
    }, [setIsDeleting, setRecord, setRecordError, setReloadToken, setSelectedId]);

    return { load, remove };
}
