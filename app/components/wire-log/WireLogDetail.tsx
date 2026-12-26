import { Button, Stack, Text } from '@astryxdesign/core';
import { useCallback, useMemo, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { JsonViewer } from './JsonViewer';
import { WireLogDetailToolbar } from './WireLogDetailToolbar';
import { wireLogStyles as styles } from './wire-log.styles';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import {
    formatBytes,
    formatTimestamp,
    formatUsage,
    messagePreview,
    requestMessages,
    responseReasoning,
    responseText,
    serializeForClipboard,
    sseBody,
} from './wire-log-helpers';
import type { WireLogChatMessage, WireLogRecord } from './types';

/** Copy confirmation for each clipboard target. */
function copySuccessMessage(kind: string) {
    if (kind === 'record') {
        return translate('Copied the whole record');
    }
    if (kind === 'messages') {
        return translate('Copied request messages');
    }
    return translate('Copied response text');
}

export interface WireLogDetailProps {
    record: WireLogRecord | null;
    isLoading?: boolean;
    error?: string | null;
    onDelete?: (id: string) => void;
    isDeleting?: boolean;
}

/**
 * Minimal clipboard helper. `navigator.clipboard` is unavailable on plain-http
 * origins, so a hidden textarea keeps the copy button working there too.
 * @param text Text to copy
 * @returns Whether the copy succeeded
 */
async function copyText(text: string): Promise<boolean> {
    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
            return true;
        }
    } catch {
        // Fall through to the textarea path.
    }
    try {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', 'true');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.append(area);
        area.select();
        const ok = document.execCommand('copy');
        area.remove();
        return ok;
    } catch {
        return false;
    }
}

function MetaCell({ label, value }: { label: string; value: string | number | null | undefined }) {
    return (
        <Stack xstyle={styles.metaCell}>
            <Text xstyle={styles.metaLabel}>{label}</Text>
            <Text>{value ?? '—'}</Text>
        </Stack>
    );
}

function MessageRow({ message, index }: { message: WireLogChatMessage; index: number }) {
    const [open, setOpen] = useState(false);
    const role = typeof message.role === 'string' ? message.role : 'unknown';
    const preview = messagePreview(message.content);
    const hasToolCalls = Array.isArray(message.tool_calls) && message.tool_calls.length > 0;

    return (
        <Stack xstyle={styles.message}>
            <Button
                label={`${role} #${index}`}
                variant="ghost"
                xstyle={[styles.disclosure, styles.messageSummary]}
                aria-expanded={open}
                onClick={() => setOpen(current => !current)}
            >
                <Text as="span" type="inherit" aria-hidden="true">{open ? '▾' : '▸'}</Text>
                <Text as="span" type="inherit" xstyle={styles.messageRole}>{role}</Text>
                <Text as="span" type="inherit">#{index}</Text>
                {typeof message.name === 'string' && message.name ? <Text as="span" type="inherit">{message.name}</Text> : null}
                {hasToolCalls ? <Text as="span" type="inherit" xstyle={styles.statusBadge}>tools</Text> : null}
                {!open && preview ? <Text as="span" type="inherit" xstyle={styles.messagePreview}>{preview}</Text> : null}
            </Button>
            {open ? (
                <Stack xstyle={styles.messageBody}>
                    <JsonViewer value={message} depth={2} label={`message ${index} ${role}`} />
                </Stack>
            ) : null}
        </Stack>
    );
}

export function WireLogDetail({ record, isLoading = false, error, onDelete, isDeleting = false }: WireLogDetailProps) {
    useTranslated('');
    const [copyStatus, setCopyStatus] = useState('');
    const messages = useMemo(() => requestMessages(record), [record]);
    const replyText = useMemo(() => responseText(record), [record]);
    const reasoningText = useMemo(() => responseReasoning(record), [record]);
    const streamed = useMemo(() => sseBody(record?.response?.body), [record]);
    const rawJson = useMemo(() => (record ? serializeForClipboard(record) : ''), [record]);

    const copy = useCallback(async (kind: 'record' | 'messages' | 'reply') => {
        const text = kind === 'record'
            ? rawJson
            : kind === 'messages'
                ? serializeForClipboard(messages)
                : replyText ?? '';
        const ok = await copyText(text);
        setCopyStatus(ok ? copySuccessMessage(kind) : translate('Copy failed'));
    }, [rawJson, messages, replyText]);

    if (error) {
        return (
            <Stack xstyle={styles.detail}>
                <Text as="p" role="alert" xstyle={[styles.feedback, styles.feedbackError]}>{error}</Text>
            </Stack>
        );
    }

    if (isLoading) {
        return (
            <Stack xstyle={styles.detail}>
                <output {...stylex.props(styles.feedback)}>{translate('Loading…')}</output>
            </Stack>
        );
    }

    if (!record) {
        return (
            <Stack xstyle={styles.detail}>
                <output {...stylex.props(styles.feedback)}>{translate('Select a log entry on the left to inspect its request and response.')}</output>
            </Stack>
        );
    }

    return (
        <Stack xstyle={styles.detail} data-wire-log-detail={record.id}>
            <WireLogDetailToolbar record={record} replyText={replyText} isDeleting={isDeleting} onDelete={onDelete} onCopy={kind => { void copy(kind); }} />
            {copyStatus ? <output {...stylex.props(styles.feedback)}>{copyStatus}</output> : null}

            <Stack xstyle={styles.metaGrid}>
                <MetaCell label={translate('Time')} value={formatTimestamp(record.ts)} />
                <MetaCell label={translate('Status')} value={record.status} />
                <MetaCell label={translate('Model')} value={record.context?.model ?? null} />
                <MetaCell label={translate('Source')} value={record.context?.source ?? null} />
                <MetaCell label={translate('Type')} value={record.context?.type ?? null} />
                <MetaCell label={translate('Character')} value={record.context?.charName ?? null} />
                <MetaCell label={translate('Chat')} value={record.context?.chatId ?? null} />
                <MetaCell label={translate('Pipeline step')} value={record.context?.pipelineStep ?? null} />
                <MetaCell label={translate('Pipeline run')} value={record.context?.pipelineRun ?? null} />
                <MetaCell label={translate('Request bytes')} value={formatBytes(record.request?.bytes)} />
                <MetaCell
                    label={translate('Response bytes')}
                    value={record.response ? formatBytes(record.response.bytes) : null}
                />
                <MetaCell label={translate('Chunks')} value={record.response?.chunks ?? null} />
                <MetaCell label={translate('Duration')} value={record.response?.durationMs != null ? `${record.response.durationMs} ms` : null} />
                <MetaCell label={translate('First byte')} value={record.response?.ttftMs != null ? `${record.response.ttftMs} ms` : null} />
                <MetaCell label={translate('Token usage')} value={formatUsage(record.response?.usage)} />
            </Stack>

            {record.error ? (
                <Text as="p" role="alert" xstyle={[styles.feedback, styles.feedbackError]}>
                    {record.error.message}
                </Text>
            ) : null}

            <Stack xstyle={styles.sectionLabel}>
                <Text>{translate('Request')}</Text>
                <Text xstyle={styles.statusBadge}>{record.request?.method} {record.request?.url}</Text>
                {record.request?.truncated ? <Text xstyle={[styles.statusBadge, styles.statusError]}>{translate('Truncated')}</Text> : null}
            </Stack>
            <Stack xstyle={styles.sectionLabel}>
                <Text>messages（{messages.length}）</Text>
            </Stack>
            {messages.length > 0 ? (
                <Stack xstyle={styles.messageList}>
                    {messages.map((message, index) => (
                        <MessageRow key={index} message={message} index={index} />
                    ))}
                </Stack>
            ) : (
                <Text as="p" xstyle={styles.feedback}>{translate('This request has no messages array.')}</Text>
            )}

            <Stack xstyle={styles.sectionLabel}>{translate('Request body (full)')}</Stack>
            <JsonViewer value={record.request?.body ?? null} depth={1} label="request body" />

            <Stack xstyle={styles.sectionLabel}>{translate('Request headers')}</Stack>
            <JsonViewer value={record.request?.headers ?? {}} depth={1} label="request headers" />

            <Stack xstyle={styles.sectionLabel}>
                <Text>{translate('Response')}</Text>
                {record.response ? (
                    <Text xstyle={styles.statusBadge}>
                        {record.response.status} {record.response.streamed ? 'stream' : 'json'}
                    </Text>
                ) : null}
            </Stack>
            {replyText !== null ? (
                <pre {...stylex.props(styles.pre)} data-wire-log-reply>{replyText}</pre>
            ) : (
                <Text as="p" xstyle={styles.feedback}>{translate('This record has no readable response text.')}</Text>
            )}
            {reasoningText !== null ? (
                <>
                    <Stack xstyle={styles.sectionLabel}>{translate('Reasoning content')}</Stack>
                    <pre {...stylex.props(styles.pre)} data-wire-log-reasoning>{reasoningText}</pre>
                </>
            ) : null}
            {streamed ? (
                <>
                    <Stack xstyle={styles.sectionLabel}>
                        <Text>{translate('Streaming raw bytes (SSE)')}</Text>
                        {streamed.rawTruncated ? (
                            <Text xstyle={[styles.statusBadge, styles.statusError]}>{translate('Truncated')}</Text>
                        ) : null}
                    </Stack>
                    <JsonViewer value={streamed.raw ?? ''} label="response stream" />
                </>
            ) : null}
            <Stack xstyle={styles.sectionLabel}>{translate('Response body (full)')}</Stack>
            <JsonViewer value={record.response?.body ?? null} depth={1} label="response body" />
        </Stack>
    );
}
