import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button, Dialog, IconButton, Stack, Text, TextArea } from '@astryxdesign/core';
import * as stylex from '@stylexjs/stylex';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { getCurrentChatId } from '../../lib/characters/workspace-characters';
import type { AuthoringCommands } from '../../lib/workspace/commands';
import { authoringStyles } from '../../styles/workspace-panels.styles.js';
import {
  describeTextReplaceFailure, recoveredAreaStatus, textReplaceCardFields, textReplaceChatFields, textReplaceWorldFields,
  type AppliedAreas, type ReplaceIntent, type TextReplaceMatch, type TextReplaceResult,
} from './text-replace-model';
import { TextReplaceCheckRow, TextReplaceMatchRow } from './CharacterAuthoringTextReplaceParts';
import { AppIcon } from '@/components/icons/AppIcon';

export function CharacterAuthoringTextReplaceDialog({
    commands,
    payload,
    onClose,
}: {
    commands?: AuthoringCommands;
    payload?: Record<string, unknown>;
    onClose: (applied: false | AppliedAreas, keepOpen?: boolean, worldName?: string | null) => unknown;
}) {
    useTranslated('');
    const [query, setQuery] = useState('');
    const [replacement, setReplacement] = useState('');
    const [caseSensitive, setCaseSensitive] = useState(false);
    const [wholeWord, setWholeWord] = useState(false);
    const [regex, setRegex] = useState(false);
    const [cardArea, setCardArea] = useState(true);
    const [worldArea, setWorldArea] = useState(true);
    const [hasCurrentChat] = useState(() => Boolean(getCurrentChatId()));
    const [chatArea, setChatArea] = useState(hasCurrentChat);
    const [cardFields, setCardFields] = useState<Set<string>>(() => new Set(textReplaceCardFields.map(field => field.id)));
    const [worldFields, setWorldFields] = useState<Set<string>>(() => new Set(textReplaceWorldFields.map(field => field.id)));
    const [chatFields, setChatFields] = useState<Set<string>>(() => new Set(textReplaceChatFields.map(field => field.id)));
    const [expandedScopes, setExpandedScopes] = useState<Record<string, boolean>>({});
    const scopeId = useId();
    const [busy, setBusy] = useState<'' | 'preview' | 'apply'>('');
    const [error, setError] = useState('');
    const [preview, setPreview] = useState<TextReplaceResult | null>(null);
    const [applyResult, setApplyResult] = useState<TextReplaceResult | null>(null);
    const [excluded, setExcluded] = useState<Set<string>>(() => new Set());

    const [uncertain, setUncertain] = useState<{ intent?: ReplaceIntent; applied?: AppliedAreas } | null>(null);
    const [completed, setCompleted] = useState<AppliedAreas>({});
    const [finalizing, setFinalizing] = useState(false);
    const overlayRef = useRef<HTMLDivElement>(null);


    useEffect(() => {
        const background = Array.from(document.body.children).filter((element): element is HTMLElement =>
            element instanceof HTMLElement && element !== overlayRef.current && !element.inert,
        );
        background.forEach(element => { element.inert = true; });
        return () => { background.forEach(element => { element.inert = false; }); };
    }, []);

    const toggleField = useCallback((set: Set<string>, setter: (next: Set<string>) => void, id: string, checked: boolean) => {
        const next = new Set(set);
        if (checked) {
            next.add(id);
        } else {
            next.delete(id);
        }
        setter(next);
    }, []);

    const requestSignature = useMemo(() => JSON.stringify({
        areas: { card: cardArea, worldBook: worldArea, chats: chatArea ? 'current' : 'off' },
        cardFields: [...cardFields].sort(),
        worldFields: [...worldFields].sort(),
        chatFields: [...chatFields].sort(),
        query,
        replacement,
        options: { caseSensitive, wholeWord, regex },
    }), [cardArea, worldArea, chatArea, cardFields, worldFields, chatFields, query, replacement, caseSensitive, wholeWord, regex]);
    const [previewSignature, setPreviewSignature] = useState<string | null>(null);

    const buildRequest = useCallback(() => ({
        ...payload,
        areas: { card: cardArea, worldBook: worldArea, chats: chatArea ? 'current' : 'off' },
        cardFields: [...cardFields],
        worldFields: [...worldFields],
        chatFields: [...chatFields],
        query,
        replacement,
        options: { caseSensitive, wholeWord, regex },
        excluded: [...excluded],
    }), [payload, cardArea, worldArea, chatArea, cardFields, worldFields, chatFields, query, replacement, caseSensitive, wholeWord, regex, excluded]);

    const previewAreas = preview?.areas;
    const worldTitle = previewAreas?.worldBook?.embedded ? translate('Embedded world book') : translate('World book');
    const matchGroups: { key: string; title: string; matches: TextReplaceMatch[] }[] = preview ? [
        { key: 'card', title: translate('Character fields'), matches: previewAreas?.card?.matches ?? [] },
        { key: 'worldBook', title: [worldTitle, previewAreas?.worldBook?.name].filter(Boolean).join(' · '), matches: previewAreas?.worldBook?.matches ?? [] },
        { key: 'chats', title: [translate('Current chat'), previewAreas?.chats?.fileName].filter(Boolean).join(' · '), matches: previewAreas?.chats?.matches ?? [] },
    ].filter(group => group.matches.length > 0) : [];

    const effectiveOccurrences = preview && previewSignature === requestSignature
        ? matchGroups.reduce((sum, group) => sum + group.matches
            .filter(match => !excluded.has(String(match.path ?? '')))
            .reduce((inner, match) => inner + (match.occurrences ?? 0), 0), 0)
        : null;
    const previewStale = preview != null && previewSignature !== requestSignature;


    const requestPreview = useCallback(async () => {
        setBusy('preview');
        setError('');
        setPreview(null);

        try {
            const result = await commands?.previewTextReplace?.(buildRequest()) as TextReplaceResult | undefined;
            if (result?.ok) {
                setPreview(result);
                setPreviewSignature(requestSignature);
            } else {
                setError(describeTextReplaceFailure(result));
            }
        } catch {
            setError(translate('Preview request failed'));
        } finally {
            setBusy('');
        }
    }, [commands, buildRequest, requestSignature]);

    const requestApply = async () => {
        const remaining = effectiveOccurrences ?? 0;
        if (remaining <= 0 || !preview?.previewVersions || busy) {
            return;
        }

        setBusy('apply');
        setError('');
        try {
            const result = await commands?.applyTextReplace?.({
                ...buildRequest(), previewVersions: preview.previewVersions, worldName: previewAreas?.worldBook?.name,
            }) as TextReplaceResult | undefined;
            if (result?.outcomeUnknown || result?._coordination && (
                result.reason === 'network_error' || result.reason === 'empty_response' || result.reason === 'replacement_not_claimed'
                || result.outcomeUnknown === undefined && Number(result.status) >= 500)) {
                setUncertain({ intent: result._coordination, applied: result.applied });
            } else if (result && (result.ok || Object.values(result.applied ?? {}).some(Boolean))) {
                setApplyResult(result);
            }
            if (result?.reason === 'preview_stale') setPreviewSignature(null);
            if (!result?.ok) setError(describeTextReplaceFailure(result));
        } catch {
            setUncertain({});
        } finally {
            setBusy('');
        }
    };

    const toggleExclude = useCallback((path: string, exclude: boolean) => {

        setExcluded(current => {
            const next = new Set(current);
            if (exclude) {
                next.add(path);
            } else {
                next.delete(path);
            }
            return next;
        });
    }, []);

    const areaStatusNotes: string[] = [];
    if (preview) {
        if (previewAreas?.card?.status === 'unchanged') {
            areaStatusNotes.push(translate('Character fields: no matches'));
        }
        if (previewAreas?.worldBook?.status === 'unchanged') {
            areaStatusNotes.push(translate('World book: no matches'));
        }
        if (previewAreas?.worldBook?.status === 'unbound') {
            areaStatusNotes.push(translate('No world book is bound and the card has no embedded world book'));
        }
        if (previewAreas?.worldBook?.status === 'missing') {
            areaStatusNotes.push(translate('Bound world book “${0}” was not found').replace('${0}', previewAreas.worldBook.name ?? ''));
        }
        if (previewAreas?.chats?.status === 'unchanged') {
            areaStatusNotes.push(translate('Current chat: no matches'));
        }
        if (previewAreas?.chats?.status === 'missing') {
            areaStatusNotes.push(translate('The current chat storage could not be found'));
        }
    }

    const refreshResult = async (keepOpen = false) => {
        if (busy || finalizing || uncertain) return;
        setFinalizing(true);
        setError('');
        try {
            const applied = applyResult?.applied ?? {};
            const result = await onClose(Object.values(applied).some(Boolean) ? applied : false, keepOpen, previewAreas?.worldBook?.name);
            if (result && typeof result === 'object' && 'ok' in result && result.ok === false) {
                setError(describeTextReplaceFailure(result as TextReplaceResult));
                return;
            }
            if (keepOpen) {
                setCompleted(previous => ({
                    card: previous.card || applied.card,
                    worldBook: previous.worldBook || applied.worldBook,
                    chat: previous.chat || applied.chat,
                }));
                if (applied.card) setCardArea(false);
                if (applied.worldBook) setWorldArea(false);
                if (applied.chat) setChatArea(false);
                setApplyResult(null);
                setPreview(null);

            }
        } catch {
            setError(translate('Character refresh failed. Retry before closing.'));
        } finally {
            setFinalizing(false);
        }
    };

    const checkStatus = async () => {
        if (!uncertain?.intent || finalizing) return;
        setFinalizing(true);
        setError('');
        try {
            const status = await commands?.queryReplaceIntentOutcome?.(uncertain.intent);
            const areas = status?.areas ?? {};
            const applied = {
                card: uncertain.applied?.card || areas.card === 'committed',
                worldBook: uncertain.applied?.worldBook || areas.worldBook === 'committed',
                chat: uncertain.applied?.chat || areas.chat === 'committed',
            };
            if (!status || Object.values(areas).includes('unknown')
                || (status.outcome !== 'completed' && !Object.keys(areas).length)) {
                setUncertain({ ...uncertain, applied });
                return;
            }
            setUncertain(null);
            const anyApplied = Object.values(applied).some(Boolean);
            if (anyApplied) {
                const failed = Object.values(areas).includes('not_committed');
                setApplyResult({
                    applied,
                    ok: status.outcome === 'completed' && !failed,
                    areas: { card: recoveredAreaStatus(areas.card), worldBook: recoveredAreaStatus(areas.worldBook), chats: recoveredAreaStatus(areas.chat) },
                });
            } else {
                setPreviewSignature(null);
                setError(translate('Nothing was replaced. Preview again before applying.'));
            }
        } catch {
            // Status could not be read; keep the original intent and draft protected.
        } finally {
            setFinalizing(false);
        }
    };

    const handleClose = () => refreshResult();
    const canRetryRemaining = applyResult?.ok === false && !!(
        cardArea && !applyResult.applied?.card || worldArea && !applyResult.applied?.worldBook || chatArea && !applyResult.applied?.chat
    );

    return createPortal(
        <Stack
            ref={overlayRef}
            xstyle={authoringStyles.modalOverlay}
            role="presentation"
            onMouseDown={(event) => {
                event.stopPropagation();
                if (event.target === event.currentTarget) {
                    void handleClose();
                }
            }}
            onMouseUp={event => event.stopPropagation()}
            onClick={event => event.stopPropagation()}
            onKeyDown={(event) => {
                if (event.key === 'Escape') {
                    event.stopPropagation();
                    void handleClose();
                }
            }}
        >
            <Dialog isOpen isInline onOpenChange={open => { if (!open) void handleClose(); }} aria-label={translate('Find and replace')} padding={0} {...stylex.props(authoringStyles.modalCard, authoringStyles.replaceModalCard)}>
                <Stack direction="horizontal" xstyle={[authoringStyles.modalHead, authoringStyles.replaceHead]}>
                    <Text as="span" xstyle={authoringStyles.modalTitle}>{translate('Find and replace')}</Text>

                    <IconButton
                        type="button"
                        size="sm"
                        variant="ghost"
                        xstyle={authoringStyles.iconAction}
                        label={translate('Close')}
                        tooltip={translate('Close')}
                        isDisabled={busy !== '' || finalizing || !!uncertain}
                        icon={<AppIcon name="xmark" />}
                        onClick={() => void handleClose()}
                    />
                </Stack>
                {uncertain ? (
                    <Stack xstyle={authoringStyles.replaceBody}>
                        <output {...stylex.props(authoringStyles.replaceResultBox)}>
                            {translate('The replacement outcome is not yet known.')}
                            {uncertain.applied?.card ? <Text as="span">✓ {translate('Character card updated')}</Text> : null}
                            {uncertain.applied?.worldBook ? <Text as="span">✓ {translate('World book updated')}</Text> : null}
                            {uncertain.applied?.chat ? <Text as="span">✓ {translate('Current chat updated')}</Text> : null}
                        </output>
                        <Stack direction="horizontal" xstyle={authoringStyles.replaceFooter}>
                            <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="menu_button"
                                isDisabled={finalizing || !uncertain.intent}
                                label={finalizing ? translate('Loading…') : translate('Check replacement status')}
                                onClick={() => void checkStatus()}
                            />
                        </Stack>
                    </Stack>
                ) : applyResult ? (
                    <Stack xstyle={authoringStyles.replaceBody}>
                        <Stack xstyle={authoringStyles.replaceResultBox}>
                            {([
                                { updated: applyResult.applied?.card, area: applyResult.areas?.card, label: 'Character card updated' },
                                { updated: applyResult.applied?.worldBook, area: applyResult.areas?.worldBook, label: 'World book updated' },
                                { updated: applyResult.applied?.chat, area: applyResult.areas?.chats, label: 'Current chat updated' },
                            ] as const).map(({ updated, area, label }) => updated ? (
                                <Stack key={label} direction="horizontal" xstyle={authoringStyles.replaceSuccessRow}>
                                    <Text as="span" aria-hidden="true" xstyle={authoringStyles.replaceSuccessIcon}>✓</Text>
                                    <Text as="span">
                                        {translate(label)}
                                        {area?.occurrences == null ? '' : ` · ${translate('${0} occurrences').replace('${0}', String(area.occurrences))}`}
                                        {area?.boundCharacterCount && area.boundCharacterCount > 1 ? ` ${translate('(also affects ${0} cards)').replace('${0}', String(area.boundCharacterCount))}` : ''}
                                    </Text>
                                </Stack>
                            ) : null)}
                            {applyResult.areas?.card?.status === 'failed' ? <Stack xstyle={authoringStyles.replaceErrorText}>✗ {translate('Character card write failed:')}{applyResult.areas.card.reason ?? ''}</Stack> : null}
                            {applyResult.areas?.worldBook?.status === 'failed' ? <Stack xstyle={authoringStyles.replaceErrorText}>✗ {translate('World book write failed:')}{applyResult.areas.worldBook.reason ?? ''}</Stack> : null}
                            {applyResult.areas?.chats?.status === 'failed' ? <Stack xstyle={authoringStyles.replaceErrorText}>✗ {translate('Chat write failed:')}{applyResult.areas.chats.reason ?? ''}</Stack> : null}
                            {!applyResult.ok && ([
                                { selected: cardArea, area: 'card', label: 'Character card not attempted' },
                                { selected: worldArea, area: 'worldBook', label: 'World book not attempted' },
                                { selected: chatArea, area: 'chats', label: 'Current chat not attempted' },
                            ] as const).map(({ selected, area, label }) => selected && applyResult.areas?.[area]?.status === 'skipped'
                                ? <Stack key={area}>{translate(label)}</Stack> : null)}
                            {applyResult.ok && !error && !applyResult.applied?.card && !applyResult.applied?.worldBook && !applyResult.applied?.chat
                                && applyResult.areas?.card?.status !== 'failed'
                                && applyResult.areas?.worldBook?.status !== 'failed'
                                && applyResult.areas?.chats?.status !== 'failed' ? (
                                    <Stack>{translate('No matches needed writing.')}</Stack>
                                ) : null}
                            {(applyResult.warnings ?? []).map((warning) => (
                                <Stack key={`${warning.code ?? 'warning'}:${warning.name ?? ''}`} xstyle={authoringStyles.replaceWarningText}>
                                    {warning.code === 'shared_world_book'
                                        ? translate('World book “${0}” is shared by ${1} character cards').replace('${0}', String(warning.name ?? '')).replace('${1}', String(warning.characters ?? 0))
                                        : warning.code === 'world_book_projection_failed'
                                            ? translate('Writing the compatibility file for world book “${0}” failed and is queued for repair').replace('${0}', String(warning.name ?? ''))
                                            : translate('Warning: ${0}').replace('${0}', String(warning.code ?? ''))}
                                </Stack>
                            ))}
                        </Stack>
                        {error ? <Stack xstyle={authoringStyles.replaceErrorText}>{error}</Stack> : null}

                        <Stack direction="horizontal" xstyle={authoringStyles.replaceFooter}>
                            {canRetryRemaining ? (
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    className="menu_button"
                                    isDisabled={finalizing}
                                    label={translate('Review remaining areas')}
                                    onClick={() => void refreshResult(true)}
                                />
                            ) : null}
                            <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="menu_button"
                                xstyle={authoringStyles.saveButton}
                                isDisabled={busy !== '' || finalizing}
                                label={finalizing ? translate('Loading…') : translate('Done')}
                                onClick={() => void handleClose()}
                            />
                        </Stack>
                    </Stack>
                ) : (
                    <Stack xstyle={authoringStyles.replaceBody}>
                        <Stack xstyle={authoringStyles.replaceFieldRow}>
                            <Stack xstyle={authoringStyles.replaceField}>
                                <label htmlFor={`${scopeId}-find`} {...stylex.props(authoringStyles.fieldLabel)}>{translate('Find')}</label>
                                <Stack direction="horizontal" xstyle={authoringStyles.replaceInputShell}>
                                    <TextArea
                                        id={`${scopeId}-find`}
                                        size="sm"
                                        label={translate('Find')}
                                        isLabelHidden
                                        rows={1}
                                        value={query}
                                        isDisabled={busy !== ''}
                                        hasAutoFocus
                                        placeholder={regex ? translate('Regular expression (supports capture references like $1)') : translate('Text to find')}
                                        controlClassName={stylex.props(authoringStyles.replaceQueryInput, authoringStyles.replaceInputInner).className}
                                        onChange={setQuery}
                                    />
                                    <Stack direction="horizontal" xstyle={authoringStyles.replaceOptions}>
                                        {([
                                            ['Aa', 'Case sensitive', caseSensitive, setCaseSensitive],
                                            ['ab', 'Whole word', wholeWord, setWholeWord],
                                            ['.*', 'Regex', regex, setRegex],
                                        ] as const).map(([icon, label, pressed, setPressed]) => (
                                            <Button
                                                key={label}
                                                type="button"
                                                size="sm"
                                                variant="ghost"
                                                aria-label={translate(label)}
                                                tooltip={translate(label)}
                                                aria-pressed={pressed}
                                                isDisabled={busy !== ''}
                                                onClick={() => setPressed(!pressed)}
                                                xstyle={[authoringStyles.replaceOption, pressed && authoringStyles.replaceOptionActive]}
                                                label={icon}
                                            />
                                        ))}
                                    </Stack>
                                </Stack>
                            </Stack>
                            <label {...stylex.props(authoringStyles.replaceField)}>
                                <Text as="span" xstyle={authoringStyles.fieldLabel}>{translate('Replace with')}</Text>
                                <TextArea
                                    size="sm"
                                    label={translate('Replace with')}
                                    isLabelHidden
                                    rows={1}
                                    value={replacement}
                                    isDisabled={busy !== ''}
                                    placeholder={translate('Replacement text (may be empty)')}
                                    controlClassName={stylex.props(authoringStyles.replaceInputShell, authoringStyles.replaceQueryInput).className}
                                    onChange={setReplacement}
                                />
                            </label>
                        </Stack>
                        <Stack xstyle={authoringStyles.replaceScopeBlock}>
                            {([
                                { key: 'card', label: 'Character fields', active: cardArea, setActive: setCardArea, fields: textReplaceCardFields, selected: cardFields, setSelected: setCardFields },
                                { key: 'worldBook', label: 'World book', active: worldArea, setActive: setWorldArea, fields: textReplaceWorldFields, selected: worldFields, setSelected: setWorldFields },
                                { key: 'chat', label: 'Current chat', active: chatArea, setActive: setChatArea, fields: textReplaceChatFields, selected: chatFields, setSelected: setChatFields },
                            ] as const).map(({ key, label, active, setActive, fields, selected, setSelected }) => {
                                const expanded = !!expandedScopes[key];
                                const detailId = `${scopeId}-${key}`;
                                const summary = key === 'chat' && selected.size > 0
                                    ? fields.filter(field => selected.has(field.id)).map(field => translate(field.id === 'mes' ? 'Body' : field.labelKey)).join(' · ')
                                    : translate(selected.size === fields.length ? 'All ${0} fields' : '${0} fields selected').replace('${0}', String(selected.size));
                                return (
                                    <Stack key={key}>
                                        <Stack direction="horizontal" xstyle={authoringStyles.replaceScopeRow}>
                                            <TextReplaceCheckRow checked={active} label={<strong>{translate(label)}{completed[key] ? ' ✓' : ''}</strong>}
                                                disabled={busy !== '' || !!completed[key] || (key === 'chat' && !hasCurrentChat)} onChange={setActive} />
                                            {active ? (
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="ghost"
                                                    aria-expanded={expanded}
                                                    aria-controls={detailId}
                                                    label={summary}
                                                    onClick={() => setExpandedScopes(current => ({ ...current, [key]: !current[key] }))}
                                                    xstyle={authoringStyles.replaceScopeBadge}
                                                >
                                                    {summary} <Text as="span" type="inherit" aria-hidden="true">{expanded ? '▴' : '▾'}</Text>
                                                </Button>
                                            ) : null}
                                        </Stack>
                                        <Stack id={detailId} hidden={!active || !expanded} xstyle={!active || !expanded ? authoringStyles.textReplaceHidden : null}>
                                            <Stack direction="horizontal" xstyle={[authoringStyles.replaceChecksRow, authoringStyles.replaceChecksNested]}>
                                                {fields.map(field => (
                                                    <TextReplaceCheckRow key={field.id} checked={selected.has(field.id)}
                                                        label={translate(field.id === 'tags' ? 'Tags (deduplicated after replacement)' : field.labelKey)}
                                                        disabled={busy !== '' || !!completed[key]}
                                                        onChange={checked => toggleField(selected, setSelected, field.id, checked)} />
                                                ))}
                                            </Stack>
                                        </Stack>
                                    </Stack>
                                );
                            })}
                        </Stack>
                        {error ? <Stack xstyle={authoringStyles.replaceErrorText}>{error}</Stack> : null}
                        {preview ? (
                            <Stack xstyle={authoringStyles.replacePreviewBlock}>
                                {previewStale ? (
                                    <Stack xstyle={authoringStyles.replaceWarningText}>{translate('Parameters changed. Preview again before applying.')}</Stack>
                                ) : null}
                                <Stack xstyle={authoringStyles.fieldLabel}>
                                    {translate('${0} matches').replace('${0}', String(effectiveOccurrences ?? 0))}
                                </Stack>
                                {previewAreas?.worldBook?.boundCharacterCount && previewAreas.worldBook.boundCharacterCount > 1 ? (
                                    <Stack xstyle={authoringStyles.replaceWarningText}>
                                        {translate('World book “${0}” is shared by ${1} character cards')
                                            .replace('${0}', String(previewAreas.worldBook.name ?? ''))
                                            .replace('${1}', String(previewAreas.worldBook.boundCharacterCount))}
                                    </Stack>
                                ) : null}
                                {areaStatusNotes.map((note) => (
                                    <Stack key={note} xstyle={authoringStyles.replaceMutedText}>{note}</Stack>
                                ))}
                                {(preview.warnings ?? []).filter(warning => warning.code !== 'shared_world_book').map((warning) => (
                                    <Stack key={`${warning.code ?? 'warning'}:${warning.name ?? ''}`} xstyle={authoringStyles.replaceWarningText}>{translate('Warning: ${0}').replace('${0}', String(warning.code ?? ''))}</Stack>
                                ))}
                                {matchGroups.length ? (
                                    <Stack xstyle={authoringStyles.replaceMatchList}>
                                        {matchGroups.map(group => (
                                            <Stack key={group.key}>
                                                <Stack xstyle={authoringStyles.replaceGroupTitle}>{group.title}</Stack>
                                                {group.matches.map((match, matchIndex) => (
                                                    <TextReplaceMatchRow
                                                        key={match.path ?? matchIndex}
                                                        match={match}
                                                        excluded={excluded.has(String(match.path ?? ''))}
                                                        disabled={busy !== ''}
                                                        onToggle={toggleExclude}
                                                    />
                                                ))}
                                            </Stack>
                                        ))}
                                    </Stack>
                                ) : null}
                            </Stack>
                        ) : null}
                        <Stack direction="horizontal" xstyle={authoringStyles.replaceFooter}>

                            <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="menu_button"
                                xstyle={authoringStyles.toolAction}
                                isDisabled={busy !== '' || !query.length}
                                label={busy === 'preview' ? translate('Previewing…') : translate('Preview')}
                                onClick={() => void requestPreview()}
                            />
                            {preview && !previewStale ? (
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    className="menu_button"
                                    xstyle={authoringStyles.saveButton}
                                    isDisabled={busy !== '' || !preview.previewVersions || !(effectiveOccurrences && effectiveOccurrences > 0)}
                                    label={busy === 'apply'
                                        ? translate('Applying…')
                                        : translate('Apply ${0} replacements').replace('${0}', String(effectiveOccurrences ?? 0))}
                                    onClick={() => void requestApply()}
                                />
                            ) : null}
                        </Stack>

                    </Stack>
                )}
            </Dialog>
        </Stack>,
        document.body,
    );
}
