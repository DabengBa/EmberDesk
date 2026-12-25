import { Button, Stack, Text } from '@astryxdesign/core';
import { AppIcon } from '@/components/icons/AppIcon';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { countRegexKeywords } from './lib/world-info-workbench-helpers';
import { worldInfoWorkbenchStyles as s } from '@/styles/world-info-workbench.styles';
import { FieldTextArea, FieldTextInput } from '@/components/fields/FieldInputs';
import { SegmentedControl } from '@/components/fields/SegmentedControl';
import type { WorldInfoCommands } from './lib/workspace/commands';
import { translate, useTranslated } from './lib/i18n/index.ts';

import { KeywordField, SectionHeader } from './world-info-workbench-parts';
import { POSITION_OPTIONS, parseFiniteNumber } from './world-info-workbench-fields';
import type { WorldInfoWorkbenchEntryDetail } from './world-info-workbench-types';

export function EntryEditor({
    entry: incomingEntry,
    worldName,
    commands,
    onBack,
    onDirtyChange,
    onKeywordPendingChange,
    isSaveBlocked,
    runCommand,
    canCreateEntry = false,
    emptyMessage = translate('Select an entry to start editing'),
}: {
    entry: WorldInfoWorkbenchEntryDetail | null;
    worldName: string;
    commands: WorldInfoCommands;
    onBack?: () => void;
    onDirtyChange: (dirty: boolean) => void;
    onKeywordPendingChange: (pending: boolean) => void;
    isSaveBlocked: () => boolean;
    runCommand: (command: () => unknown) => void;
    canCreateEntry?: boolean;
    emptyMessage?: string;
}) {
    useTranslated('');
    const [draft, setDraft] = useState(incomingEntry);
    const [draftEntry, setDraftEntry] = useState(incomingEntry);
    const [pendingFields, setPendingFields] = useState<Record<string, unknown>>({});
    const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
    const [saveError, setSaveError] = useState('');
    const [keywordPending, setKeywordPending] = useState(false);
    const saveSeqRef = useRef(0);
    const titleInputRef = useRef<HTMLInputElement>(null);
    // Handlers need the latest pending fields synchronously; UI reads the
    // mirrored state so no ref is touched while rendering.
    const pendingFieldsRef = useRef(pendingFields);
    const flushedUidRef = useRef(incomingEntry?.uid);
    const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const inFlightRef = useRef(0);
    const latestSucceededRef = useRef(false);
    // A missing detail with the same selection is not proof of deletion. Keep
    // the editor, including its draft, until the session changes selection.
    const entry = incomingEntry ?? draftEntry;
    const entryUid = entry?.uid;
    const focusTitleOnOpen = Boolean(onBack);
    const regexKeywordCount = countRegexKeywords(draft?.key ?? []);

    // Sync draft in render (not an effect) so the editor fields mount in the
    // same commit that delivers the entry — a downstream focus effect must not
    // find an unmounted input on its animation frame.
    if (draftEntry !== entry) {
        const sameEntry = draftEntry?.uid === entry?.uid;
        if (!sameEntry) {
            setPendingFields({});
            setSaveState('idle');
        }
        setDraftEntry(entry);
        setDraft(entry ? { ...entry, ...(sameEntry ? pendingFields : {}) } as WorldInfoWorkbenchEntryDetail : null);
    }

    const updatePendingFields = (next: Record<string, unknown>) => {
        pendingFieldsRef.current = next;
        setPendingFields(next);
    };

    // Replacing the entry is an external sync: invalidate stale writes and
    // clear the timer belonging to the previous session after commit.
    useLayoutEffect(() => {
        if (flushedUidRef.current === entryUid) return;
        flushedUidRef.current = entryUid;
        pendingFieldsRef.current = {};
        clearTimeout(timerRef.current);
        timerRef.current = undefined;
        ++saveSeqRef.current;
    }, [entryUid]);

    useEffect(() => {
        if (!entryUid || !focusTitleOnOpen) {
            return undefined;
        }

        const frame = requestAnimationFrame(() => titleInputRef.current?.focus());
        return () => cancelAnimationFrame(frame);
    }, [entryUid, focusTitleOnOpen]);

    useEffect(() => () => clearTimeout(timerRef.current), []);

    if (!entry || !draft) {
        return (
            <Stack xstyle={[s.editor, s.editorEmpty]} data-world-info-react-editor="empty">
                <AppIcon name={'fa-pen-to-square'} className={stylex.props(s.emptyIcon).className} />
                <Text as="p">{emptyMessage}</Text>
                {worldName && canCreateEntry ? (
                    <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        label={translate('Create the first entry')}
                        className="menu_button"
                        xstyle={[s.button, s.buttonPrimary]}
                        data-world-info-react-action="new-entry-editor"
                        onClick={() => runCommand(() => commands.createEntry())}
                    >
                        <AppIcon name={'fa-plus'} className={stylex.props(s.buttonIconSlot).className} />
                        {translate('Create the first entry')}
                    </Button>
                ) : null}
            </Stack>
        );
    }

    const markFields = (fields: Record<string, unknown>) => {
        setDraft(current => current ? { ...current, ...fields } as WorldInfoWorkbenchEntryDetail : current);
        updatePendingFields({ ...pendingFieldsRef.current, ...fields });
        ++saveSeqRef.current;
        latestSucceededRef.current = false;
        onDirtyChange(true);
        setSaveState('saving');
    };

    const flush = () => {
        clearTimeout(timerRef.current);
        timerRef.current = undefined;
        if (!Object.keys(pendingFieldsRef.current).length) return;
        const seq = ++saveSeqRef.current;
        const fields = { ...pendingFieldsRef.current };
        latestSucceededRef.current = false;
        inFlightRef.current++;
        setSaveError('');
        setSaveState('saving');
        Promise.resolve().then(() => commands.updateEntryFields(entry.uid, fields, worldName))
            .then(result => {
                if (seq === saveSeqRef.current) {
                    latestSucceededRef.current = result !== false;
                    if (result === false) setSaveState('error');
                }
            })
            .catch(error => {
                if (seq === saveSeqRef.current) {
                    setSaveError(error instanceof Error && error.message.includes('HTTP 409') ? error.message : '');
                    setSaveState('error');
                }
            })
            .finally(() => {
                inFlightRef.current--;
                if (inFlightRef.current === 0 && latestSucceededRef.current) {
                    updatePendingFields({});
                    onDirtyChange(false);
                    setSaveState('saved');
                }
            });
    };

    const saveFields = (fields: Record<string, unknown>) => {
        markFields(fields);
        flush();
    };
    const debounceFields = (fields: Record<string, unknown>) => {
        markFields(fields);
        clearTimeout(timerRef.current);
        timerRef.current = setTimeout(flush, 400);
    };

    return (<>
        <Stack xstyle={s.editor} data-world-info-react-editor="active" data-world-info-react-entry-uid={entry.uid}>
            {onBack ? (
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    label={translate('Back to entry list')}
                    className="menu_button"
                    xstyle={[s.button, s.buttonGhost]}
                    data-world-info-react-action="back-to-list"
                    onClick={() => { if (isSaveBlocked()) { flush(); return; } onBack(); }}
                >
                    <AppIcon name={'fa-arrow-left'} className={stylex.props(s.buttonIconSlot).className} />
                    {translate('Back to entry list')}
                </Button>
            ) : null}

            <Stack as="section" xstyle={s.editorSection} data-world-info-react-section="basic">
                <SectionHeader icon="fa-id-card" title={translate('Basic info')} />
                <label {...stylex.props(s.field)}>
                    <Text as="span" xstyle={s.fieldLabel}>{translate('Title')}</Text>
                    <FieldTextInput
                        ref={titleInputRef}
                        value={draft.comment}
                        data-world-info-react-field="comment"
                        onChange={event => debounceFields({ comment: event.target.value })}
                        onBlur={() => { if (timerRef.current) flush(); }}
                    />
                </label>
                <Stack xstyle={s.switchRow}>
                    <SegmentedControl<boolean>
                        ariaLabel={translate('Trigger mode')}
                        attrs={{ 'data-world-info-react-field': 'constant' }}
                        value={Boolean(draft.constant)}
                        options={[
                            { value: false, label: translate('Triggered by keywords') },
                            { value: true, label: translate('Always injected (constant)') },
                        ]}
                        onSelect={value => saveFields({ constant: value })}
                    />
                </Stack>
            </Stack>

            <Stack as="section" xstyle={s.editorSection} data-world-info-react-section="trigger">
                <SectionHeader icon="fa-key" title={translate('When to trigger')} />
                {!draft.constant ? (
                    <>
                        <KeywordField
                            label={translate('Primary keywords')}
                            values={draft.key ?? []}
                            field="key"
                            onCommit={values => saveFields({ key: values })}
                            onPendingChange={value => {
                                const pending = Boolean(value.trim());
                                onKeywordPendingChange(pending);
                                setKeywordPending(pending);
                            }}
                        />

                        {regexKeywordCount > 0 ? (
                            <Stack as="p" direction="horizontal" xstyle={s.callout} data-world-info-react-regex-hint>
                                <AppIcon name={'fa-circle-info'} className={stylex.props(s.calloutIcon).className} />
                                <Text as="span">{translate('Keywords include ${0} regular expressions (/pattern/flags take effect directly)').replace('${0}', String(regexKeywordCount))}</Text>
                            </Stack>
                        ) : null}
                    </>
                ) : (
                    <Stack as="p" direction="horizontal" xstyle={s.callout}>
                        <AppIcon name={'fa-circle-info'} className={stylex.props(s.calloutIcon).className} />
                        <Text as="span">{translate('Always-injected entries skip keyword matching.')}</Text>
                    </Stack>
                )}
            </Stack>

            <Stack as="section" xstyle={s.editorSection} data-world-info-react-section="content">
                <SectionHeader icon="fa-align-left" title={translate('Injected content')} />
                <FieldTextArea
                    sx={s.content}
                    aria-label={translate('Injected content')}
                    value={draft.content}
                    data-world-info-react-field="content"
                    rows={12}
                    onChange={event => debounceFields({ content: event.target.value })}
                    onBlur={() => { if (timerRef.current) flush(); }}
                />
            </Stack>

            <Stack as="section" xstyle={s.editorSection} data-world-info-react-section="placement">
                <SectionHeader icon="fa-location-crosshairs" title={translate('Injection position')} />
                <Stack xstyle={s.placementGrid}>
                    <Stack xstyle={s.field}>
                        <Text as="span" xstyle={s.fieldLabel}>{translate('Position')}</Text>
                        <SegmentedControl<number>
                            ariaLabel={translate('Injection position')}
                            attrs={{ 'data-world-info-react-field': 'position' }}
                            value={draft.position}
                            options={POSITION_OPTIONS}
                            fallbackLabel={entry.positionLabel
                                ? translate('${0} (retired)').replace('${0}', entry.positionLabel)
                                : translate('Retired position ${0}').replace('${0}', String(draft.position))}
                            onSelect={value => saveFields({ position: value })}
                        />
                    </Stack>
                    <label {...stylex.props(s.field)}>
                        <Text as="span" xstyle={s.fieldLabel}>{translate('Depth')}</Text>
                        <FieldTextInput
                            type="number"
                            value={draft.position === 4 ? draft.depth : ''}
                            placeholder={draft.position === 4 ? undefined : '—'}
                            disabled={draft.position !== 4}
                            data-world-info-react-field="depth"
                            onChange={event => {
                                const value = parseFiniteNumber(event.target.value);
                                if (value !== undefined) {
                                    debounceFields({ depth: value });
                                }
                            }}
                            onBlur={() => { if (timerRef.current) flush(); }}
                        />
                    </label>
                    <label {...stylex.props(s.field)}>
                        <Text as="span" xstyle={s.fieldLabel}>{translate('Order')}</Text>
                        <FieldTextInput
                            type="number"
                            value={draft.order}
                            data-world-info-react-field="order"
                            onChange={event => {
                                const value = parseFiniteNumber(event.target.value);
                                if (value !== undefined) {
                                    debounceFields({ order: value });
                                }
                            }}
                            onBlur={() => { if (timerRef.current) flush(); }}
                        />
                    </label>
                    <label {...stylex.props(s.field)}>
                        <Text as="span" xstyle={s.fieldLabel}>{translate('Trigger chance')}</Text>
                        <Stack as="span" direction="horizontal" xstyle={s.probWrap}>
                            <FieldTextInput
                                sx={s.probInput}
                                type="number"
                                min={0}
                                max={100}
                                value={draft.probability}
                                data-world-info-react-field="probability"
                                onChange={event => {
                                    const value = parseFiniteNumber(event.target.value);
                                    if (value !== undefined) {
                                        debounceFields({ probability: value, useProbability: true });
                                    }
                                }}
                                onBlur={() => { if (timerRef.current) flush(); }}
                            />
                            <Text as="span" xstyle={s.probUnit} aria-hidden="true">%</Text>
                        </Stack>
                    </label>
                </Stack>
            </Stack>

        </Stack>
        <Stack as="footer" direction="horizontal" xstyle={s.statusBar} data-world-info-react-section="ops">
            <Button
                type="button"
                variant="ghost"
                size="sm"
                label={translate('Move / copy')}
                className="menu_button"
                xstyle={[s.button, s.buttonGhost]}
                data-world-info-react-action="move-copy-entry"
                onClick={() => { if (isSaveBlocked()) { flush(); return; } void commands.moveOrCopyEntry(entry.uid); }}
            >
                <AppIcon name={'fa-folder-tree'} className={stylex.props(s.buttonIconSlot).className} />
                {translate('Move / copy')}
            </Button>
            <Button
                type="button"
                variant="ghost"
                size="sm"
                label={translate('Delete')}
                className="menu_button"
                xstyle={[s.button, s.buttonDanger]}
                data-world-info-react-action="delete-entry"
                onClick={() => {
                    if (isSaveBlocked()) { flush(); return; }
                    void Promise.resolve(commands.bulkDeleteEntries([entry.uid])).then(deleted => {
                        if (deleted) {
                            onBack?.();
                        }
                    });
                }}
            >
                <AppIcon name={'fa-trash-can'} className={stylex.props(s.buttonIconSlot).className} />
                {translate('Delete')}
            </Button>
            <Stack as="span" direction="horizontal" xstyle={s.statusMeta} aria-live="polite">
                <Stack
                    as="span"
                    direction="horizontal"
                    xstyle={[s.statusDot, saveState === 'error' ? s.statusDotError : draft.disable ? s.statusDotOff : draft.constant ? s.statusDotConstant : undefined]}
                    aria-hidden="true"
                />
                UID {entry.uid} · {translate('${0} characters').replace('${0}', String((draft.content ?? '').length))}
                {keywordPending || saveState !== 'idle' ? (
                    <Text as="span" xstyle={saveState === 'error' ? s.saveStateError : undefined}>
                        {' · '}{saveState === 'error' ? saveError || translate('Save failed') : keywordPending ? translate('Unsaved change') : saveState === 'saving' ? translate('Saving…') : translate('Saved')}
                    </Text>
                ) : null}
            </Stack>
            {saveState === 'error' && !saveError ? (
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    label={translate('Retry saving')}
                    className="menu_button"
                    xstyle={[s.button, s.buttonGhost]}
                    data-world-info-react-action="retry-save"
                    onClick={() => saveFields(pendingFieldsRef.current)}
                >
                    {translate('Retry saving')}
                </Button>
            ) : null}
        </Stack>
    </>);
}
