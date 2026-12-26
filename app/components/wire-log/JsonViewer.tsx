import { Button, Stack, Text } from '@astryxdesign/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';

import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { wireLogStyles as styles } from './wire-log.styles';
import { serializeForClipboard } from './wire-log-helpers';

const COPY_FEEDBACK_MS = 1500;

/**
 * Collapsible pretty-printed JSON.
 *
 * Collapsing is per-path and stateless to the tree: the path string
 * (`$.request.body.messages[3]`) is the identity, so re-rendering with a new
 * value keeps the user's open sections.
 */

function previewOf(value: unknown): string {
    if (Array.isArray(value)) {
        return `Array(${value.length})`;
    }
    if (value && typeof value === 'object') {
        const keys = Object.keys(value as Record<string, unknown>);
        return `Object(${keys.length})`;
    }
    if (typeof value === 'string') {
        const flat = value.replace(/\s+/g, ' ');
        return flat.length > 60 ? `"${flat.slice(0, 60)}…"` : `"${flat}"`;
    }
    return String(value);
}

type JsonNodeProps = {
    value: unknown;
    path: string;
    label?: string;
    depth: number;
    collapsed: Set<string>;
    onToggle: (path: string) => void;
};

function JsonNode({ value, path, label, depth, collapsed, onToggle }: JsonNodeProps) {
    const isContainer = value !== null && typeof value === 'object';
    const prefix = label === undefined ? '' : `${label}: `;

    if (!isContainer) {
        return (
            <Stack direction="horizontal" xstyle={styles.jsonIndent(depth)}>
                <Text xstyle={styles.tableTerm}>{prefix}</Text>
                <Text>{serializeForClipboard(value)}</Text>
            </Stack>
        );
    }

    const isCollapsed = collapsed.has(path);
    const entries: Array<[string, unknown]> = Array.isArray(value)
        ? (value as unknown[]).map((item, index) => [String(index), item])
        : Object.entries(value as Record<string, unknown>);

    const openBrace = Array.isArray(value) ? '[' : '{';
    const closeBrace = Array.isArray(value) ? ']' : '}';

    return (
        <Stack>
            <Stack direction="horizontal" xstyle={styles.jsonIndent(depth)}>
                <Button
                    label={label ?? path}
                    variant="ghost"
                    xstyle={styles.disclosure}
                    aria-expanded={!isCollapsed}
                    onClick={() => onToggle(path)}
                >
                    <Text as="span" type="inherit" aria-hidden="true">{isCollapsed ? '▸' : '▾'}</Text>
                    <Text as="span" type="inherit" xstyle={styles.tableTerm}>{prefix}</Text>
                    <Text as="span" type="inherit">
                        {openBrace}
                        {isCollapsed ? ` ${previewOf(value)} ${closeBrace}` : ''}
                    </Text>
                </Button>
            </Stack>
            {isCollapsed ? null : (
                <>
                    {entries.map(([key, child]) => (
                        <JsonNode
                            key={`${path}.${key}`}
                            value={child}
                            path={`${path}.${key}`}
                            label={key}
                            depth={depth + 1}
                            collapsed={collapsed}
                            onToggle={onToggle}
                        />
                    ))}
                    <Stack xstyle={styles.jsonIndent(depth)}>{closeBrace}</Stack>
                </>
            )}
        </Stack>
    );
}export type JsonViewerProps = {
    value: unknown;
    /** Accessible name for the copy button, e.g. "请求体". */
    label?: string;
    /** Indentation depth of the root node. */
    depth?: number;
};

export function JsonViewer({ value, label = 'JSON', depth = 0 }: JsonViewerProps) {
    useTranslated('');
    const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
    const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
    const timerRef = useRef<number | null>(null);

    useEffect(() => () => {
        if (timerRef.current !== null) {
            window.clearTimeout(timerRef.current);
        }
    }, []);

    const toggle = useCallback((path: string) => {
        setCollapsed(current => {
            const next = new Set(current);
            if (next.has(path)) {
                next.delete(path);
            } else {
                next.add(path);
            }
            return next;
        });
    }, []);

    const markCopied = useCallback((state: 'copied' | 'failed') => {
        setCopyState(state);
        if (timerRef.current !== null) {
            window.clearTimeout(timerRef.current);
        }
        timerRef.current = window.setTimeout(() => setCopyState('idle'), COPY_FEEDBACK_MS);
    }, []);

    const copyJson = useCallback(async () => {
        const text = serializeForClipboard(value);
        try {
            await navigator.clipboard.writeText(text);
            markCopied('copied');
        } catch {
            markCopied('failed');
        }
    }, [markCopied, value]);

    const copyLabel = useTranslated(
        copyState === 'copied'
                    ? translate('Copied')
                    : copyState === 'failed'
                        ? translate('Copy failed')
                        : translate('Copy JSON'),
    );

    return (
        <Stack>
            <Stack xstyle={styles.cardHeader}>
                <Button
                    label={copyLabel}
                    size="sm"
                    xstyle={styles.button}
                    data-wire-log-copy={label}
                    onClick={() => { void copyJson(); }}
                />
            </Stack>
            <pre {...stylex.props(styles.codeBlock)} aria-label={`${label} JSON`}>
                <JsonNode
                    value={value}
                    path="$"
                    depth={depth}
                    collapsed={collapsed}
                    onToggle={toggle}
                />
            </pre>
        </Stack>
    );
}
