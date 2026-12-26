import { Badge, Button, Collapsible, Dialog, Heading, IconButton, Selector, Stack, Text, TextInput } from '@astryxdesign/core';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { usePromptPreviewQuery } from '../../lib/workspace-queries';
import { promptInspectorStyles as styles } from './prompt-inspector.styles';
import { toSafeString } from '../../lib/utils/string.ts';
import { AppIcon } from '@/components/icons/AppIcon';

/**
 * Prompt Inspector — request-level preview of the body EmberDesk is about to
 * POST to /api/backends/chat-completions/generate. The overlay is rendered by
 * mountPromptInspector into a host div appended to <body>; all data comes from
 * the legacy preview bridge (__emberDeskPromptInspectorBridge), which runs the
 * same assembly path as a real send and stops before fetch. Nothing here
 * persists or sends anything.
 */

interface PromptInspectorEntry {
    index: number;
    collection: string | null;
    identifier: string | null;
    role: string;
    content: unknown;
    name: string | null;
    tokens: number | null;
    tool_calls?: unknown;
    tool_call_id?: string;
    reasoning?: unknown;
}

interface PromptInspectorDroppedEntry {
    identifier: string;
    role: string | null;
    name: string | null;
    content: string;
    hasMedia: boolean;
}

interface PromptInspectorSummarizedEntry {
    identifier: string;
    role: string;
    turnIndex: number;
    turnKey: string | null;
    summaryId: string;
    text: string;
    coveredCount: number;
    stale: boolean;
    manual: boolean;
}

interface PromptInspectorPipelineRound {
    index: number;
    id: string;
    tool: string;
    display: string;
}

interface PromptInspectorPipeline {
    round: number;
    total: number;
    fallback: boolean;
    step: { id: string; tool: string; display: string } | null;
    rounds: PromptInspectorPipelineRound[];
    control?: { instruction: string; presets?: Array<{ role: string; content: string }> };
}

interface PromptInspectorBudget {
    context: number;
    response: number;
    remaining: number;
    used: number;
    totalTokens: number;
}

export interface PromptInspectorResult {
    kind: 'prompt-preview';
    type: string;
    model: string | null;
    stream: boolean;
    request: Record<string, unknown>;
    entries: PromptInspectorEntry[];
    dropped: PromptInspectorDroppedEntry[];
    summarized: PromptInspectorSummarizedEntry[];
    budget: PromptInspectorBudget | null;
    pipeline: PromptInspectorPipeline | null;
    warnings: string[];
    pendingMessage: { name: string | null; mes: string } | null;
    pendingEntryIdentifier: string | null;
    messagesInContext: number;
}

interface PromptInspectorEmpty {
    kind: 'prompt-preview-empty';
    reason: string;
    warnings: string[];
}

export type PromptInspectorSnapshot = PromptInspectorResult | PromptInspectorEmpty;
type PreviewAction = 'send' | 'regenerate' | 'continue';

export interface PromptInspectorBridge {
    actions?(): PreviewAction[];
    preview(round?: number, action?: PreviewAction): Promise<PromptInspectorSnapshot>;
    close: () => void;
}

const ROLE_BADGE_LABELS: Record<string, string> = {
    system: translate('System'),
    user: translate('User'),
    assistant: translate('Assistant'),
    tool: translate('Tool'),
};

const WARNING_LABELS: Record<string, string> = {
    'pending-attachment': translate('A file attachment is pending: its contents are not part of this preview.'),
    'bias-only-system': translate('Input contains only bias: it is sent as a system message and is not part of the prompt.'),
    'budget-exceeded': translate('Forced prompts exceed the context budget; the message list may be incomplete.'),
    'assembly-error': translate('An error occurred while assembling; this preview may be incomplete.'),
};

const EMPTY_REASON_LABELS: Record<string, string> = {
    'no-active-character': translate('No character selected, so the prompt cannot be assembled.'),
    'unsupported-api': translate('The current API is not Chat Completion, so preview is unavailable.'),
};

/** Request body keys rendered in the params grid; messages render in the list. */
const PARAM_KEYS: Array<{ key: string; label: string }> = [
    { key: 'model', label: 'model' },
    { key: 'temperature', label: 'temperature' },
    { key: 'top_p', label: 'top_p' },
    { key: 'max_tokens', label: 'max_tokens' },
    { key: 'max_completion_tokens', label: 'max_completion_tokens' },
    { key: 'frequency_penalty', label: 'frequency_penalty' },
    { key: 'presence_penalty', label: 'presence_penalty' },
    { key: 'stop', label: 'stop' },
    { key: 'stream', label: 'stream' },
    { key: 'include_reasoning', label: 'include_reasoning' },
    { key: 'reasoning_effort', label: 'reasoning_effort' },
    { key: 'verbosity', label: 'verbosity' },
    { key: 'seed', label: 'seed' },
    { key: 'n', label: 'n' },
    { key: 'tool_choice', label: 'tool_choice' },
    { key: 'json_schema', label: 'json_schema' },
    { key: 'chat_completion_source', label: 'source' },
];

function formatTokens(value: number | null | undefined): string {
    return typeof value === 'number' && Number.isFinite(value) ? `${value} tok` : '—';
}

function formatParamValue(value: unknown): string {
    if (value === undefined || value === null) {
        return '—';
    }
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        return String(value);
    }
    return JSON.stringify(value);
}

/** Message content can be a string or a multimodal parts array. */
function contentToText(content: unknown): string {
    if (typeof content === 'string') {
        return content;
    }
    if (Array.isArray(content)) {
        return content
            .map(part => {
                if (typeof part === 'string') {
                    return part;
                }
                if (part && typeof part === 'object' && (part as { type?: string }).type === 'text') {
                    return toSafeString((part as { text?: unknown }).text ?? '');
                }
                const type = (part as { type?: string } | null)?.type ?? 'part';
                return `[${type}]`;
            })
            .join('\n');
    }
    return content == null ? '' : JSON.stringify(content, null, 2);
}

/** One request `tools[]` entry: function name, description, parameters schema. */
function ToolRow({ tool }: { tool: Record<string, unknown> }) {
    useTranslated('');
    const [open, setOpen] = useState(false);
    const fn = (tool.function && typeof tool.function === 'object' ? tool.function : {}) as Record<string, unknown>;
    const name = toSafeString(fn.name ?? '?');
    const description = toSafeString(fn.description ?? '');
    const parameters = fn.parameters !== undefined ? JSON.stringify(fn.parameters, null, 2) : '';
    return (
        <Stack xstyle={styles.tool}>
            <Button
                size="sm"
                variant="ghost"
                label={name}
                xstyle={styles.toolHead}
                onClick={() => setOpen(value => !value)}
                aria-expanded={open}
                tooltip={open ? translate('Collapse definition') : translate('Expand definition')}
            >
                <Text as="span" xstyle={styles.toolName}>{name}</Text>
                <Text as="span" xstyle={styles.toolDesc}>{description || translate('(no description)')}</Text>
            </Button>
            {open ? (
                <pre {...stylex.props(styles.toolContent)}>{description}{description && parameters ? '\n\n' : ''}{parameters}</pre>
            ) : null}
        </Stack>
    );
}

/** Recognize synthetic story projections, not ordinary tool calls or receipts. */
function readStoryPair(message: Record<string, unknown>, receipt: Record<string, unknown> | undefined) {
    if (message.role !== 'assistant' || message.content != null || message.reasoning != null
        || !Array.isArray(message.tool_calls) || message.tool_calls.length !== 1
        || receipt?.role !== 'tool' || receipt.content !== 'OK') return null;
    const call = message.tool_calls[0];
    if (call?.type !== 'function' || typeof call.id !== 'string' || !/^story_[\w-]{24}(?:_\d+)?$/.test(call.id)
        || receipt.tool_call_id !== call.id || typeof call.function?.arguments !== 'string') return null;
    const tool = call.function.name;
    try {
        const args = JSON.parse(call.function.arguments);
        const { kind, content, name } = args;
        if (typeof content !== 'string') return null;
        if (tool === 'story_preset' && (kind === 'system' || kind === 'user' || kind === 'assistant')) {
            return { tool, content, label: typeof name === 'string' ? name : ROLE_BADGE_LABELS[kind] ?? kind, badge: translate('Preset') };
        }
        if (Object.keys(args).some(key => key !== 'content' && key !== 'kind' && key !== 'name')
            || (name !== undefined && typeof name !== 'string')) return null;
        if (tool === 'story_history' && kind === undefined && name === undefined) {
            return { tool, content, label: translate('History summary') };
        }
        if (tool === 'story_continuation_input' && kind === 'user') {
            return { tool, content, label: translate('Current input') };
        }
        if (tool === 'submit_story') {
            if (kind === 'user') return { tool, content, label: translate('Player · Chat history') };
            if (kind === 'assistant') return { tool, content, label: translate('AI reply · Chat history') };
            if (kind === 'system') return { tool, content, label: translate('Narrator · Chat history') };
        }
    } catch {
        // Keep unrecognized argument shapes as ordinary request messages.
    }
    return null;
}

function messageRows(result: PromptInspectorResult) {
    const messages = (Array.isArray(result.request.messages) ? result.request.messages : []) as Array<Record<string, unknown> | null>;
    const pipeline = result.pipeline;
    const rows = [];
    for (let index = 0; index < messages.length; index++) {
        const message = messages[index] ?? {};
        const entry = result.entries[index] ?? null;
        const role = toSafeString(message.role ?? entry?.role ?? '?');
        const story = pipeline ? readStoryPair(message, messages[index + 1] ?? undefined) : null;
        const text = story?.content ?? contentToText(message.content ?? entry?.content);
        const toolCalls = message.tool_calls ?? entry?.tool_calls;
        const tools = story
            ? (story.tool === 'story_preset' ? '' : `${story.tool} · #${index + 1} OK`)
            : Array.isArray(toolCalls) ? JSON.stringify(toolCalls, null, 2) : '';
        const finalMessage = pipeline && index === messages.length - 1;
        const roundInstruction = Boolean(finalMessage && ((role === 'user' && pipeline.round === 0 && text.startsWith('{"input":{"id":"current-input",'))
            || (role === 'system' && text.startsWith(pipeline.fallback ? '[Reply pipeline] All pipeline steps are complete.' : `[Reply pipeline ${pipeline.round + 1}/${pipeline.total}] `))));
        const badge = story ? story.badge : ROLE_BADGE_LABELS[role] ?? role;
        const label = story?.label ?? (roundInstruction ? translate('Round instruction') : entry?.identifier ?? entry?.collection ?? '');
        const end = story ? index + 1 : index;
        const position = story ? `#${index}–#${end}` : `#${index}`;
        const pending = entry?.identifier != null && entry.identifier === result.pendingEntryIdentifier;
        rows.push({
            index, end, position, badge, label, text, tools, roundInstruction, pending,
            tokens: entry?.tokens,
            searchable: [role, badge, label, text, tools, story?.tool].join('\n').toLowerCase(),
        });
        index = end;
    }
    return rows;
}

function MessageRow({ row, filtered, isLast }: { row: ReturnType<typeof messageRows>[number]; filtered: boolean; isLast: boolean }) {
    useTranslated('');
    const [expanded, setExpanded] = useState<boolean | null>(null);
    const open = expanded ?? (filtered || row.roundInstruction);
    const preview = row.text || row.tools;
    return (
        <Stack
            as="li"
            className="prompt-inspector-item"
            xstyle={[
                styles.item,
                isLast && styles.itemLast,
                row.pending && styles.itemPending,
            ]}
        >
            <Button
                size="sm"
                variant="ghost"
                label={row.label || row.badge || row.position}
                xstyle={styles.itemHead}
                onClick={() => setExpanded(!open)}
                aria-expanded={open}
                tooltip={open ? translate('Collapse') : translate('Expand content')}
            >
                <AppIcon name={open ? 'chevron-down' : 'chevron-right'} xstyle={styles.itemChevron} />
                <Text as="span" xstyle={styles.itemIndex}>{row.position}</Text>
                <Text as="span" xstyle={styles.itemId}>{row.label || row.badge}</Text>
                {row.label && row.badge ? <Badge variant="neutral" label={row.badge} xstyle={styles.badge} /> : null}
                {row.pending ? <Badge className="prompt-inspector-badge-pending" variant="neutral" label={translate('Preview assembled')} xstyle={[styles.badge, styles.badgeHighlight]} /> : null}
                {row.tokens != null ? <Text as="span" xstyle={styles.itemTokens}>{formatTokens(row.tokens)}</Text> : null}
            </Button>
            {open
                ? <pre className={`prompt-inspector-item-content ${stylex.props(styles.itemContent).className ?? ''}`.trim()}>{row.text}{row.text && row.tools ? '\n\n' : ''}{row.tools}</pre>
                : preview.length > 0
                    ? <Stack className="prompt-inspector-item-preview" xstyle={styles.itemPreview}>{preview.length > 160 ? `${preview.slice(0, 160)}…` : preview}</Stack>
                    : null}
        </Stack>
    );
}

/**
 * The inspector body. Fetches via TanStack Query on mount and round/action
 * switches; keeps only transient UI state (open rows, copy feedback).
 */
function usePromptInspectorView(previewQuery: ReturnType<typeof usePromptPreviewQuery>, action: PreviewAction, lastPreview: { action: PreviewAction; data: PromptInspectorResult } | null, raw: boolean, query: string, setCopied: (value: string | null) => void, setLastPreview: (value: { action: PreviewAction; data: PromptInspectorResult } | null) => void) {
const snapshot = previewQuery.data ?? null;
if (snapshot?.kind === 'prompt-preview' && (lastPreview?.action !== action || lastPreview.data !== snapshot)) {
    setLastPreview({ action, data: snapshot });
}

const status: 'loading' | 'ready' | 'error' = previewQuery.isFetching
    ? 'loading'
    : previewQuery.isError
        ? 'error'
        : 'ready';
const errorText = previewQuery.error instanceof Error
    ? previewQuery.error.message
    : previewQuery.error
        ? String(previewQuery.error)
        : null;
const result = status === 'ready' && snapshot?.kind === 'prompt-preview' ? snapshot : null;
const empty = status === 'ready' && snapshot?.kind === 'prompt-preview-empty' ? snapshot : null;
const previous = result ?? (lastPreview?.action === action ? lastPreview.data : null);
const pipeline = previous?.pipeline ?? null;
const refreshPreview = () => {
    setCopied(null);
    void previewQuery.refetch();
};
const rows = useMemo(() => result && !raw ? messageRows(result) : [], [result, raw]);
const term = query.trim().toLowerCase();
const indexQuery = /^#?(\d+)$/.exec(term);
const index = indexQuery ? Number(indexQuery[1]) : -1;
const onlyIndex = Boolean(indexQuery && term.startsWith('#'));
const visibleRows = !term ? rows : rows.filter(row => (index >= row.index && index <= row.end)
    || (!onlyIndex && row.searchable.includes(term)));
const roundOptions = useMemo(() => {
    if (!pipeline) {
        return [];
    }
    const options = pipeline.rounds.map(entry => ({
        value: entry.index,
        label: translate('Round ${0}/${1} · ${2}')
            .replace('${0}', String(entry.index + 1))
            .replace('${1}', String(pipeline.total))
            .replace('${2}', entry.tool),
    }));
    options.push({ value: pipeline.total, label: translate('Fallback (if no usable final reply)') });
    return options;
}, [pipeline]);

    return { status, errorText, result, empty, previous, pipeline, refreshPreview, visibleRows, roundOptions, rows, term };
}

export function PromptInspector({ bridge }: { bridge: PromptInspectorBridge }) {
    useTranslated('');
    const [round, setRound] = useState(0);
    const [action, setAction] = useState<PreviewAction>('send');
    const actions = bridge.actions?.() ?? [];
    const [query, setQuery] = useState('');
    const [raw, setRaw] = useState(false);
    const [copied, setCopied] = useState<string | null>(null);
    const [lastPreview, setLastPreview] = useState<{ action: PreviewAction; data: PromptInspectorResult } | null>(null);
    const dialogRef = useRef<HTMLDialogElement>(null);
    const copyTimerRef = useRef<number | null>(null);
    const instanceId = useId();
    const previewQuery = usePromptPreviewQuery(bridge, round, action, instanceId);

    useEffect(() => {
        return () => {
            if (copyTimerRef.current !== null) {
                window.clearTimeout(copyTimerRef.current);
            }
        };
    }, []);

    const markCopied = (key: string) => {
        setCopied(key);
        if (copyTimerRef.current !== null) {
            window.clearTimeout(copyTimerRef.current);
        }
        copyTimerRef.current = window.setTimeout(() => setCopied(null), 1500);
    };

    const copyText = async (key: string, text: string) => {
        try {
            await navigator.clipboard.writeText(text);
            markCopied(key);
        } catch {
            markCopied(`${key}:failed`);
        }
    };

    const { status, errorText, result, empty, pipeline, refreshPreview, visibleRows, roundOptions, rows, term } = usePromptInspectorView(previewQuery, action, lastPreview, raw, query, setCopied, setLastPreview);

    return (
        <Dialog isOpen onOpenChange={open => { if (!open) bridge.close(); }} padding={0} width="auto" ref={dialogRef} className={`prompt-inspector-overlay ${stylex.props(styles.overlay).className ?? ''}`.trim()} aria-label={translate('Prompt preview')}>
            <Stack xstyle={styles.panel}>
                <Stack direction="horizontal" xstyle={styles.header}>
                    <Heading level={2} xstyle={styles.headerTitle}>{translate('View Prompt')}</Heading>
                    <Badge className="prompt-inspector-badge-preview" variant="neutral" label={translate('Preview (not sent)')} xstyle={[styles.badge, styles.badgeHighlight]} />
                    <Stack direction="horizontal" className="prompt-inspector-actions" xstyle={styles.actions}>
                        <Button
                            size="sm"
                            variant="ghost"
                            xstyle={styles.headerButton}
                            tooltip={translate('Reassemble from the current state')}
                            icon={<AppIcon name="rotate-right" />}
                            label={translate('Refresh')}
                            onClick={refreshPreview}
                        />
                        <Button
                            size="sm"
                            variant="ghost"
                            xstyle={styles.headerButton}
                            isDisabled={!result}
                            tooltip={translate('Copy the full request body JSON')}
                            icon={<AppIcon name="copy" />}
                            label={copied === 'json' ? translate('Copied') : copied === 'json:failed' ? translate('Copy failed') : translate('Copy JSON')}
                            onClick={() => result && void copyText('json', JSON.stringify(result.request, null, 2))}
                        />
                        <IconButton
                            size="sm"
                            variant="ghost"
                            xstyle={styles.headerButton}
                            label={translate('Close')}
                            aria-label={translate('Close')}
                            tooltip={translate('Close')}
                            icon={<AppIcon name="xmark" />}
                            onClick={() => bridge.close()}
                        />
                    </Stack>
                </Stack>
                {actions.length > 1 || pipeline || result?.model ? (
                    <Stack direction="horizontal" className="prompt-inspector-meta" xstyle={styles.meta}>
                        {actions.length > 1 ? (
                            <Selector
                                size="sm"
                                label={translate('Generation action')}
                                isLabelHidden
                                controlClassName={`text_pole prompt-inspector-round ${stylex.props(styles.roundSelect).className ?? ''}`.trim()}
                                value={action}
                                options={actions.map(value => ({
                                    value,
                                    label: value === 'send' ? translate('Send a message')
                                        : value === 'regenerate' ? translate('Regenerate reply') : translate('Continue reply'),
                                }))}
                                onChange={value => {
                                    setLastPreview(null);
                                    setRound(0);
                                    setAction(value as PreviewAction);
                                }}
                            />
                        ) : null}
                        {pipeline && roundOptions.length > 1 ? (
                            <label {...stylex.props(styles.metaLabel)}>
                                <Text as="span" xstyle={styles.metaLabelText}>{translate('Preview round')}</Text>
                                <Selector
                                    size="sm"
                                    label={translate('Pipeline rounds')}
                                    isLabelHidden
                                    controlClassName={`text_pole prompt-inspector-round ${stylex.props(styles.roundSelect).className ?? ''}`.trim()}
                                    value={String(round)}
                                    options={roundOptions.map(option => ({ value: String(option.value), label: option.label }))}
                                    onChange={value => {
                                        setRound(Number(value));
                                    }}
                                />
                            </label>
                        ) : null}
                        {result?.model ? <Text as="span" xstyle={styles.model} aria-label={translate('Target model')}>{result.model}</Text> : null}
                    </Stack>
                ) : null}

                {status === 'loading' ? (
                    <Stack xstyle={styles.status}>{translate('Assembling the preview…')}</Stack>
                ) : null}
                {status === 'error' ? (
                    <Stack xstyle={[styles.status, styles.statusError]}>
                        {translate('Preview failed:')}{errorText ?? translate('Unknown error')}
                        <Button size="sm" variant="ghost" label={translate('Retry')} onClick={refreshPreview} />
                    </Stack>
                ) : null}
                {empty ? (
                    <Stack xstyle={styles.status}>{translate(EMPTY_REASON_LABELS[empty.reason] ?? empty.reason)}</Stack>
                ) : null}

                {result ? (
                    <Stack xstyle={styles.body}>
                        {(result.warnings ?? []).length > 0 ? (
                            <Stack xstyle={styles.warnings}>
                                {result.warnings.map(warning => (
                                    <Stack key={warning} xstyle={styles.warning}>
                                        ⚠ {WARNING_LABELS[warning] ?? warning}
                                    </Stack>
                                ))}
                            </Stack>
                        ) : null}

                        <fieldset {...stylex.props(styles.views)} aria-label={translate('Preview view')}>
                            <Button size="sm" variant="ghost" xstyle={[styles.viewTabButton, !raw && styles.viewTabActive]} aria-pressed={!raw} label={translate('Messages')} onClick={() => setRaw(false)} />
                            <Button size="sm" variant="ghost" xstyle={[styles.viewTabButton, raw && styles.viewTabActive]} aria-pressed={raw} label={translate('Raw JSON')} onClick={() => setRaw(true)} />
                        </fieldset>

                        {raw
                            ? <pre className={`prompt-inspector-raw ${stylex.props(styles.rawPre).className ?? ''}`.trim()}>{JSON.stringify(result.request, null, 2)}</pre>
                            : <MessageView result={result} rows={visibleRows} filtered={Boolean(term)} total={rows.length} query={query} setQuery={setQuery} />}
                    </Stack>
                ) : null}
            </Stack>
        </Dialog>
    );
}

function MessageView({ result, rows, filtered, total, query, setQuery }: {
    result: PromptInspectorResult;
    rows: ReturnType<typeof messageRows>;
    filtered: boolean;
    total: number;
    query: string;
    setQuery: (query: string) => void;
}) {
    return <>
        <RequestDetails request={result.request} />

        {result.pipeline?.fallback ? (
            <Stack className="prompt-inspector-pipeline-note" xstyle={styles.pipelineNote}>
                {translate('The fallback request is sent without tools.')}
            </Stack>
        ) : null}
        {result.pipeline?.control ? (
            <Stack xstyle={styles.pipelineNote}>
                {result.pipeline.control.instruction}
                {result.pipeline.control.presets?.map(({ role, content }) => <Stack key={`${role}:${content}`}>{role}: {content}</Stack>)}
            </Stack>
        ) : null}

        <Stack direction="horizontal" xstyle={styles.toolbar}>
            <Heading level={3} xstyle={styles.toolbarTitle}>{translate('Request order')} <small {...stylex.props(styles.toolbarCount)}>{filtered ? `${rows.length} / ${total}` : total}</small></Heading>
            <TextInput
                type="search"
                size="sm"
                label={translate('Search messages')}
                isLabelHidden
                controlClassName={`text_pole prompt-inspector-search ${stylex.props(styles.searchInput).className ?? ''}`.trim()}
                value={query}
                placeholder={translate('Search content, tool, or #index')}
                onChange={setQuery}
            />
        </Stack>
        {rows.length ? (
            <Stack as="ul" xstyle={styles.messages} aria-label={translate('Message list')}>
                {rows.map((row, idx) => <MessageRow key={`${row.index}:${filtered}`} row={row} filtered={filtered} isLast={idx === rows.length - 1} />)}
            </Stack>
        ) : <Stack xstyle={styles.status}>{filtered ? translate('No matching messages.') : translate('No messages in this request.')}</Stack>}

        {(result.summarized ?? []).length > 0 ? (
            <Stack xstyle={styles.dropped}>
                <Stack xstyle={styles.droppedTitle}>
                    {translate('Summarized turns (${0} turns; original text is not in the prompt)').replace('${0}', String(result.summarized.length))}
                </Stack>
                {result.summarized.map(entry => (
                    <Stack direction="horizontal" key={entry.summaryId} xstyle={styles.droppedItem}>
                        <Badge variant="neutral" label={translate('Summary')} xstyle={styles.badge} />
                        <Text as="span" xstyle={styles.itemId}>{entry.identifier}</Text>
                        <Badge variant="neutral" label={translate('Covers ${0} messages').replace('${0}', String(entry.coveredCount))} xstyle={styles.badge} />
                        {entry.manual ? <Badge variant="neutral" label={translate('Handwritten')} xstyle={styles.badge} /> : null}
                        {entry.stale ? <Badge className="prompt-inspector-badge-pending" variant="neutral" label={translate('Stale')} xstyle={[styles.badge, styles.badgeHighlight]} /> : null}
                        <Text as="span" xstyle={styles.droppedPreview}>{entry.text.slice(0, 80)}{entry.text.length > 80 ? '…' : ''}</Text>
                    </Stack>
                ))}
            </Stack>
        ) : null}

        {result.dropped.length > 0 ? (
            <Stack xstyle={styles.dropped}>
                <Stack xstyle={styles.droppedTitle}>
                    {translate('⚠ Messages dropped by the budget (${0} dropped; not in the prompt)').replace('${0}', String(result.dropped.length))}
                </Stack>
                {result.dropped.map(entry => (
                    <Stack direction="horizontal" key={entry.identifier} xstyle={styles.droppedItem}>
                        <Badge variant="neutral" label={ROLE_BADGE_LABELS[entry.role ?? ''] ?? entry.role ?? '?'} xstyle={styles.badge} />
                        <Text as="span" xstyle={styles.itemId}>{entry.identifier}</Text>
                        {entry.hasMedia ? <Badge variant="neutral" label={translate('Has attachment')} xstyle={styles.badge} /> : null}
                        <Text as="span" xstyle={styles.droppedPreview}>{entry.content.slice(0, 80)}{entry.content.length > 80 ? '…' : ''}</Text>
                    </Stack>
                ))}
            </Stack>
        ) : null}
    </>;
}

function RequestDetails({ request }: { request: PromptInspectorResult['request'] }) {
    const tools = Array.isArray(request.tools) ? request.tools : [];
    return (
        <Collapsible defaultIsOpen={false} trigger={translate('Request details')} xstyle={styles.params}>
            <Stack xstyle={styles.paramsGrid}>
                {PARAM_KEYS.filter(({ key }) => request[key] !== undefined).map(({ key, label }) => (
                    <Stack direction="horizontal" key={key} className="prompt-inspector-param" xstyle={styles.param}>
                        <Text as="span" xstyle={styles.paramKey}>{label}</Text>
                        <Text as="span" xstyle={styles.paramValue}>{formatParamValue(request[key])}</Text>
                    </Stack>
                ))}
            </Stack>
            {tools.length > 0 ? (
                <Stack xstyle={styles.tools}>
                    <Stack xstyle={styles.paramsTitle}>{translate('Tool definitions (${0})').replace('${0}', String(tools.length))}</Stack>
                    {tools.map((tool) => {
                        const toolObj = (tool ?? {}) as { function?: { name?: string }; name?: string };
                        const toolKey = toolObj.function?.name ?? toolObj.name ?? JSON.stringify(toolObj);
                        return <ToolRow key={toolKey} tool={tool ?? {}} />;
                    })}
                </Stack>
            ) : null}
        </Collapsible>
    );
}
