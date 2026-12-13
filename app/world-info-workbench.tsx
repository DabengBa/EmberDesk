import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useForm } from '@tanstack/react-form';
import { z } from 'zod';
import * as stylex from '@stylexjs/stylex';
import type { CompiledStyles } from '@stylexjs/stylex';
import {
    buildWorldInfoPanelFormDefaults,
    countRegexKeywords,
    getWorldInfoPanelStatus,
} from './lib/world-info-workbench-helpers';
import { worldInfoWorkbenchStyles as s } from '@/styles/world-info-workbench.styles';
import { TagChipInput } from '@/components/fields/TagChipInput';
import { FieldSwitch } from '@/components/fields/FieldSwitch';
import { FieldCheck } from '@/components/fields/FieldCheck';
import { SegmentedControl } from '@/components/fields/SegmentedControl';
import { FieldSelect, FieldTextArea, FieldTextInput } from '@/components/fields/FieldInputs';
import type { WorldInfoCommands } from './compat/workspace-commands';
import { translate, useTranslated } from './compat/i18n.js';
import { customTokenizer } from '../public/scripts/world-info-keywords.js';
import { disposeLocalDialogScope } from './components/local-dialogs/LocalDialog';
import { WorldInfoGlobalSelector } from './components/panels/WorldInfoGlobalSelector';
import type { WorldInfoSelectorRuntime } from './components/panels/world-info-selector-types';

function splitKeywordInput(input: string): string[] {
    const tokens: string[] = [];
    const { term } = customTokenizer({ _type: 'custom_call', term: input }, undefined, item => tokens.push(item.text));
    return [...tokens, term];
}

function parseFiniteNumber(value: string): number | undefined {
    if (value.trim() === '') {
        return undefined;
    }

    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
}

export interface WorldInfoReactWorldOption {
    value: string;
    label: string;
    selected?: boolean;
}

export interface WorldInfoReactSortOption {
    value: string;
    label: string;
    hidden?: boolean;
}

export interface WorldInfoReactEntrySummary {
    uid: string;
    title: string;
    disabled?: boolean;
    constant?: boolean;
    keywordsSummary?: string;
    positionLabel?: string;
    order?: number;
    hasSecondaryKeys?: boolean;
    probability?: number;
    useProbability?: boolean;
    group?: string;
    sticky?: number | null;
    cooldown?: number | null;
    delay?: number | null;
}

export interface WorldInfoWorkbenchEntryDetail {
    uid: string;
    comment: string;
    content: string;
    key: string[];
    keysecondary: string[];
    constant: boolean;
    selective: boolean;
    selectiveLogic: number;
    disable: boolean;
    order: number;
    position: number;
    role: number;
    depth: number;
    probability: number;
    useProbability: boolean;
    ignoreBudget: boolean;
    excludeRecursion: boolean;
    preventRecursion: boolean;
    delayUntilRecursion: number;
    sticky: number | null;
    cooldown: number | null;
    delay: number | null;
    group: string;
    groupOverride: boolean;
    groupWeight: number;
    scanDepth: number | null;
    caseSensitive: boolean | null;
    matchWholeWords: boolean | null;
    useGroupScoring: boolean | null;
    automationId: string;
    outletName: string;
    matchCharacterDescription: boolean;
    matchCharacterDepthPrompt: boolean;
    matchScenario: boolean;
    matchCreatorNotes: boolean;
    characterFilterNames: string[];
    characterFilterTags: string[];
    characterFilterExclude: boolean;
    triggers: string[];
    vectorized?: boolean;
    positionLabel?: string;
}

export interface WorldInfoWorkspacePanelState {
    selectorRuntime?: WorldInfoSelectorRuntime;
    globalSelectorPresent?: boolean;
    editorSelectorPresent?: boolean;
    selectorsSeparated?: boolean;
    importMenuPresent?: boolean;
    importBusy?: boolean;
    dropTargetPresent?: boolean;
    worldNames?: WorldInfoReactWorldOption[];
    selectedWorldName?: string;
    selectedWorldIndex?: string;
    entryCount?: number;
    entrySummaries?: WorldInfoReactEntrySummary[];
    searchQuery?: string;
    sortValue?: string;
    sortOptions?: WorldInfoReactSortOption[];
    canCreateEntry?: boolean;
    exportMenuPresent?: boolean;
    createWorldMenuPresent?: boolean;
    refreshMenuPresent?: boolean;
    renameMenuPresent?: boolean;
    duplicateMenuPresent?: boolean;
    deleteMenuPresent?: boolean;
    globalActiveNames?: string[];
    globalActiveCount?: number;
    scanDepth?: number | null;
    selectedEntryUid?: string;
    selectedEntry?: WorldInfoWorkbenchEntryDetail | null;
    hasEditorWorld?: boolean;
}

export type WorkspacePanelStatus = 'idle' | 'loading' | 'empty' | 'success' | 'error';

const worldInfoPanelFormSchema = z.object({
    selectedWorldIndex: z.string(),
    searchQuery: z.string(),
    sortValue: z.string(),
});

const POSITION_OPTIONS = [
    { value: 0, label: translate('World book') },
    { value: 4, label: translate('By depth') },
] as const;

const MAX_KEYWORD_CHIPS = 4;

/** Split a joined keyword summary back into chip tokens for list display. */
function keywordChips(entry: WorldInfoReactEntrySummary): string[] {
    if (entry.constant) {
        return [];
    }
    const raw = String(entry.keywordsSummary ?? '').trim();
    if (!raw || raw === 'No keywords') {
        return [];
    }
    return raw.split(',').map(part => part.trim()).filter(Boolean);
}

type StyleArg = null | undefined | boolean | CompiledStyles;

function buttonClass(...styles: StyleArg[]): string {
    return `menu_button ${stylex.props(...styles).className ?? ''}`;
}

function iconClass(faIcon: string, ...styles: StyleArg[]): string {
    return `fa-solid ${faIcon} ${stylex.props(...styles).className ?? ''}`;
}

function SectionHeader({ icon, title }: { icon: string; title: string }) {
    return (
        <header {...stylex.props(s.editorSectionHeader)}>
            <i className={iconClass(icon, s.sectionIcon)} aria-hidden="true" />
            <h4 {...stylex.props(s.editorSectionTitle)}>{title}</h4>
            <span {...stylex.props(s.sectionRule)} aria-hidden="true" />
        </header>
    );
}

function KeywordField({
    label,
    values,
    field,
    onCommit,
    onPendingChange,
}: {
    label: string;
    values: string[];
    field: string;
    onCommit: (values: string[]) => void;
    onPendingChange: (pending: string) => void;
}) {
    useTranslated('');
    return (
        <div {...stylex.props(s.field)}>
            <span {...stylex.props(s.fieldLabel)}>{label}</span>
            <TagChipInput
                values={values}
                placeholder={translate('Type a keyword and press Enter')}
                inputAriaLabel={translate('${0} (press Enter or comma to add)').replace('${0}', label)}
                removeAriaLabel={keyword => translate('Remove keyword ${0}').replace('${0}', keyword)}
                inputProps={{ 'data-world-info-react-field': field }}
                splitInput={splitKeywordInput}
                onCommit={onCommit}
                onPendingChange={onPendingChange}
            />
        </div>
    );
}

/**
 * Overflow menu for secondary book-level actions (rename, duplicate, and the
 * maintenance pair). Keeps the command bar compact; items mount on open only
 * since commands ride React props, not delegated document handlers.
 */
function BookActionsMenu({
    commands,
    runCommand,
    hasBook,
    canRefresh,
    canDelete,
}: {
    commands: WorldInfoCommands;
    runCommand: (command: () => Promise<unknown> | unknown) => void;
    hasBook: boolean;
    canRefresh: boolean;
    canDelete: boolean;
}) {
    useTranslated('');
    const [open, setOpen] = useState(false);
    const rootRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) {
            return;
        }
        const onPointerDown = (event: MouseEvent) => {
            if (!rootRef.current?.contains(event.target as Node)) {
                setOpen(false);
            }
        };
        document.addEventListener('mousedown', onPointerDown);
        return () => {
            document.removeEventListener('mousedown', onPointerDown);
        };
    }, [open]);

    const onMenuKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
            event.stopPropagation();
            setOpen(false);
            rootRef.current?.querySelector<HTMLElement>('[data-world-info-react-menu-trigger]')?.focus();
        }
    };

    const run = (command: () => Promise<unknown> | unknown) => {
        setOpen(false);
        rootRef.current?.querySelector<HTMLElement>('[data-world-info-react-menu-trigger]')?.focus();
        runCommand(command);
    };

    return (
        <div ref={rootRef} {...stylex.props(s.menuWrap)} role="presentation" onKeyDown={onMenuKeyDown}>
            <button
                type="button"
                className={buttonClass(s.button, s.buttonGhost, s.buttonIcon)}
                title={translate('More book actions')}
                aria-label={translate('More book actions')}
                aria-haspopup="menu"
                aria-expanded={open}
                data-world-info-react-menu-trigger="book-actions"
                onClick={() => setOpen(value => !value)}
            >
                <i className={iconClass('fa-ellipsis', s.buttonIconSlot)} aria-hidden="true" />
            </button>
            {/* Menu items close the menu themselves via run(); the container only
                needs programmatic focus for the wrapper's Escape handling. */}
            {open ? (
                <div {...stylex.props(s.menu)} role="menu" tabIndex={-1}>
                    <button
                        type="button"
                        {...stylex.props(s.menuItem)}
                        role="menuitem"
                        data-world-info-react-action="refresh"
                        disabled={!canRefresh}
                        onClick={() => run(() => commands.refreshWorld())}
                    >
                        <i className={iconClass('fa-arrows-rotate', s.menuItemIcon)} aria-hidden="true" />
                        {translate('Refresh')}
                    </button>
                    {hasBook ? <>
                    <button
                        type="button"
                        {...stylex.props(s.menuItem)}
                        role="menuitem"
                        data-world-info-react-action="rename"
                        onClick={() => run(() => commands.renameWorld())}
                    >
                        <i className={iconClass('fa-pencil', s.menuItemIcon)} aria-hidden="true" />
                        {translate('Rename')}
                    </button>
                    <button
                        type="button"
                        {...stylex.props(s.menuItem)}
                        role="menuitem"
                        data-world-info-react-action="duplicate"
                        onClick={() => run(() => commands.duplicateWorld())}
                    >
                        <i className={iconClass('fa-copy', s.menuItemIcon)} aria-hidden="true" />
                        {translate('Duplicate')}
                    </button>
                    <div {...stylex.props(s.menuSeparator)} aria-hidden="true" />
                    <button
                        type="button"
                        {...stylex.props(s.menuItem)}
                        role="menuitem"
                        data-world-info-react-action="backfill-memos"
                        title={translate('Fill empty titles from the primary keyword')}
                        onClick={() => run(() => commands.backfillMemos())}
                    >
                        <i className={iconClass('fa-notes-medical', s.menuItemIcon)} aria-hidden="true" />
                        {translate('Fill titles')}
                    </button>
                    <button
                        type="button"
                        {...stylex.props(s.menuItem)}
                        role="menuitem"
                        data-world-info-react-action="apply-sorting"
                        title={translate('Write the current order into the Order field')}
                        onClick={() => run(() => commands.applyCurrentSorting())}
                    >
                        <i className={iconClass('fa-arrow-down-9-1', s.menuItemIcon)} aria-hidden="true" />
                        {translate('Apply order')}
                    </button>
                    <div {...stylex.props(s.menuSeparator)} aria-hidden="true" />
                    <button
                        type="button"
                        {...stylex.props(s.menuItem, s.menuDanger)}
                        role="menuitem"
                        data-world-info-react-action="delete"
                        disabled={!canDelete}
                        onClick={() => run(() => commands.deleteWorld())}
                    >
                        <i className={iconClass('fa-trash-can', s.menuItemIcon)} aria-hidden="true" />
                        {translate('Delete world book')}
                    </button>
                    </> : null}
                </div>
            ) : null}
        </div>
    );
}

function EntryRowContent({
    entry,
    enabledOverride,
    onToggleEnabled,
}: {
    entry: WorldInfoReactEntrySummary;
    enabledOverride?: boolean;
    onToggleEnabled: (uid: string, enabled: boolean) => void;
}) {
    useTranslated('');
    const chips = keywordChips(entry);
    const shownChips = chips.slice(0, MAX_KEYWORD_CHIPS);
    const overflowCount = chips.length - shownChips.length;
    const showProbability = entry.useProbability !== false && Number(entry.probability ?? 100) < 100;
    const enabled = enabledOverride ?? !entry.disabled;

    return (
        <span {...stylex.props(s.entryRowContent)}>
            <span {...stylex.props(s.entryTitleRow)}>
                <FieldSwitch
                    checked={enabled}
                    sx={enabled ? [s.entrySwitch, s.entrySwitchOn] : s.entrySwitch}
                    title={enabled ? translate('Click to disable this entry') : translate('Click to enable this entry')}
                    ariaLabel={enabled
                            ? translate('Disable entry ${0}').replace('${0}', entry.title)
                            : translate('Enable entry ${0}').replace('${0}', entry.title)}
                    attrs={{ 'data-world-info-react-entry-toggle': entry.uid }}
                    onToggle={(next, event) => {
                        event.stopPropagation();
                        onToggleEnabled(entry.uid, next);
                    }}
                />
                <span {...stylex.props(s.entryTitle)}>{entry.title}</span>
                {entry.constant ? (
                    <span {...stylex.props(s.constantBadge)}>{translate('Always')}</span>
                ) : null}
                <span {...stylex.props(s.entryMetaRight)}>
                    <span {...stylex.props(s.metaTag)}>#{entry.order ?? 0}</span>
                    {showProbability ? (
                        <span {...stylex.props(s.metaTag, s.metaTagAccent)}>{entry.probability}%</span>
                    ) : null}
                </span>
            </span>
            <span {...stylex.props(s.entryChips)}>
                {entry.constant ? (
                    <span {...stylex.props(s.chip, s.chipMuted)}>{translate('Always injected')}</span>
                ) : shownChips.length > 0 ? (
                    <>
                        {shownChips.map(chip => (
                            <span key={chip} {...stylex.props(s.chip)}>{chip}</span>
                        ))}
                        {overflowCount > 0 ? (
                            <span {...stylex.props(s.chip, s.chipMore)}>+{overflowCount}</span>
                        ) : null}
                    </>
                ) : (
                    <span {...stylex.props(s.chip, s.chipMuted)}>{translate('No keywords')}</span>
                )}
            </span>
        </span>
    );
}

function EntryEditor({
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
    runCommand: (command: () => Promise<unknown> | unknown) => void;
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
            <div {...stylex.props(s.editor, s.editorEmpty)} data-world-info-react-editor="empty">
                <i className={iconClass('fa-pen-to-square', s.emptyIcon)} aria-hidden="true" />
                <p>{emptyMessage}</p>
                {worldName && canCreateEntry ? (
                    <button
                        type="button"
                        className={buttonClass(s.button, s.buttonPrimary)}
                        data-world-info-react-action="new-entry-editor"
                        onClick={() => runCommand(() => commands.createEntry())}
                    >
                        <i className={iconClass('fa-plus', s.buttonIconSlot)} aria-hidden="true" />
                        {translate('Create the first entry')}
                    </button>
                ) : null}
            </div>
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
        <div {...stylex.props(s.editor)} data-world-info-react-editor="active" data-world-info-react-entry-uid={entry.uid}>
            {onBack ? (
                <button
                    type="button"
                    className={buttonClass(s.button, s.buttonGhost)}
                    data-world-info-react-action="back-to-list"
                    onClick={() => { if (isSaveBlocked()) { flush(); return; } onBack(); }}
                >
                    <i className={iconClass('fa-arrow-left', s.buttonIconSlot)} aria-hidden="true" />
                    {translate('Back to entry list')}
                </button>
            ) : null}

            <section {...stylex.props(s.editorSection)} data-world-info-react-section="basic">
                <SectionHeader icon="fa-id-card" title={translate('Basic info')} />
                <label {...stylex.props(s.field)}>
                    <span {...stylex.props(s.fieldLabel)}>{translate('Title')}</span>
                    <FieldTextInput
                        ref={titleInputRef}
                        value={draft.comment}
                        data-world-info-react-field="comment"
                        onChange={event => debounceFields({ comment: event.target.value })}
                        onBlur={() => { if (timerRef.current) flush(); }}
                    />
                </label>
                <div {...stylex.props(s.switchRow)}>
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
                </div>
            </section>

            <section {...stylex.props(s.editorSection)} data-world-info-react-section="trigger">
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
                            <p {...stylex.props(s.callout)} data-world-info-react-regex-hint>
                                <i className={iconClass('fa-circle-info', s.calloutIcon)} aria-hidden="true" />
                                <span>{translate('Keywords include ${0} regular expressions (/pattern/flags take effect directly)').replace('${0}', String(regexKeywordCount))}</span>
                            </p>
                        ) : null}
                    </>
                ) : (
                    <p {...stylex.props(s.callout)}>
                        <i className={iconClass('fa-circle-info', s.calloutIcon)} aria-hidden="true" />
                        <span>{translate('Always-injected entries skip keyword matching.')}</span>
                    </p>
                )}
            </section>

            <section {...stylex.props(s.editorSection)} data-world-info-react-section="content">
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
            </section>

            <section {...stylex.props(s.editorSection)} data-world-info-react-section="placement">
                <SectionHeader icon="fa-location-crosshairs" title={translate('Injection position')} />
                <div {...stylex.props(s.placementGrid)}>
                    <div {...stylex.props(s.field)}>
                        <span {...stylex.props(s.fieldLabel)}>{translate('Position')}</span>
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
                    </div>
                    <label {...stylex.props(s.field)}>
                        <span {...stylex.props(s.fieldLabel)}>{translate('Depth')}</span>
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
                        <span {...stylex.props(s.fieldLabel)}>{translate('Order')}</span>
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
                        <span {...stylex.props(s.fieldLabel)}>{translate('Trigger chance')}</span>
                        <span {...stylex.props(s.probWrap)}>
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
                            <span {...stylex.props(s.probUnit)} aria-hidden="true">%</span>
                        </span>
                    </label>
                </div>
            </section>

        </div>
        <footer {...stylex.props(s.statusBar)} data-world-info-react-section="ops">
            <button
                type="button"
                className={buttonClass(s.button, s.buttonGhost)}
                data-world-info-react-action="move-copy-entry"
                onClick={() => { if (isSaveBlocked()) { flush(); return; } void commands.moveOrCopyEntry(entry.uid); }}
            >
                <i className={iconClass('fa-folder-tree', s.buttonIconSlot)} aria-hidden="true" />
                {translate('Move / copy')}
            </button>
            <button
                type="button"
                className={buttonClass(s.button, s.buttonDanger)}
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
                <i className={iconClass('fa-trash-can', s.buttonIconSlot)} aria-hidden="true" />
                {translate('Delete')}
            </button>
            <span {...stylex.props(s.statusMeta)} aria-live="polite">
                <span
                    {...stylex.props(s.statusDot, saveState === 'error' ? s.statusDotError : draft.disable ? s.statusDotOff : draft.constant ? s.statusDotConstant : null)}
                    aria-hidden="true"
                />
                UID {entry.uid} · {translate('${0} characters').replace('${0}', String((draft.content ?? '').length))}
                {keywordPending || saveState !== 'idle' ? (
                    <span {...stylex.props(saveState === 'error' ? s.saveStateError : null)}>
                        {' · '}{saveState === 'error' ? saveError || translate('Save failed') : keywordPending ? translate('Unsaved change') : saveState === 'saving' ? translate('Saving…') : translate('Saved')}
                    </span>
                ) : null}
            </span>
            {saveState === 'error' && !saveError ? (
                <button
                    type="button"
                    className={buttonClass(s.button, s.buttonGhost)}
                    data-world-info-react-action="retry-save"
                    onClick={() => saveFields(pendingFieldsRef.current)}
                >
                    {translate('Retry saving')}
                </button>
            ) : null}
        </footer>
    </>);
}

export function WorldInfoWorkbenchPanel({
    state,
    commands,
    shell,
}: {
    state?: unknown;
    commands: WorldInfoCommands;
    shell: (props: {
        status: WorkspacePanelStatus;
        recoveryActions: Array<{ id: string; label: string; disabled?: boolean; onClick: () => void }>;
        children: ReactNode;
    }) => ReactNode;
}) {
    const saveGuard = useRef({ dirty: false, keyword: false });
    const setSaveDirty = (dirty: boolean) => { saveGuard.current.dirty = dirty; };
    const setKeywordDirty = (keyword: boolean) => { saveGuard.current.keyword = keyword; };
    const isSaveBlocked = () => saveGuard.current.dirty || saveGuard.current.keyword;
    const [operationBusy, setOperationBusy] = useState(false);
    useEffect(() => {
        void commands.setSelectionBlocked?.(isSaveBlocked);
        void commands.setOperationListener?.(setOperationBusy);
        return () => { void commands.setSelectionBlocked?.(null); void commands.setOperationListener?.(null); };
    }, [commands]);
    useEffect(() => {
        const beforeUnload = (event: BeforeUnloadEvent) => {
            if (isSaveBlocked()) {
                event.preventDefault();
                event.returnValue = true;
            }
        };
        window.addEventListener('beforeunload', beforeUnload);
        return () => window.removeEventListener('beforeunload', beforeUnload);
    }, []);
    useEffect(() => () => disposeLocalDialogScope('world-info'), []);
    useTranslated('');
    const bridgeState = useMemo(
        () => (state && typeof state === 'object' ? state : {}) as WorldInfoWorkspacePanelState,
        [state],
    );
    const status = getWorldInfoPanelStatus(bridgeState);
    const formDefaults = useMemo(() => buildWorldInfoPanelFormDefaults(bridgeState), [bridgeState]);
    const worldInfoForm = useForm({
        defaultValues: formDefaults,
        validators: { onChange: worldInfoPanelFormSchema },
    });
    const worldInfoCommandMutation = useMutation({
        mutationFn: async (command: () => Promise<unknown> | unknown) => {
            await command();
        },
        retry: false,
    });
    const [mobileView, setMobileView] = useState<'list' | 'editor'>('list');
    const [listScrollTop, setListScrollTop] = useState(0);
    const [returnEntryUid, setReturnEntryUid] = useState('');
    const [isNarrow, setIsNarrow] = useState(false);
    const [multiSelectMode, setMultiSelectMode] = useState(false);
    const [selectedUids, setSelectedUids] = useState<ReadonlySet<string>>(new Set());
    // Optimistic entry-toggle state so the row switch repaints before the
    // post-command snapshot arrives; reconciled against entrySummaries below.
    const [enabledOverrides, setEnabledOverrides] = useState<ReadonlyMap<string, boolean>>(new Map());

    useEffect(() => {
        if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
            return undefined;
        }
        const media = window.matchMedia('(max-width: 768px)');
        const sync = () => setIsNarrow(Boolean(media.matches));
        sync();
        media.addEventListener?.('change', sync);
        return () => media.removeEventListener?.('change', sync);
    }, []);

    useEffect(() => {
        worldInfoForm.reset(formDefaults);
    }, [formDefaults, worldInfoForm]);

    const [previousEntryUid, setPreviousEntryUid] = useState(bridgeState.selectedEntryUid);
    if (previousEntryUid !== bridgeState.selectedEntryUid) {
        setPreviousEntryUid(bridgeState.selectedEntryUid);
        if (!bridgeState.selectedEntryUid) {
            setMobileView('list');
        }
    }

    const [previousWorldName, setPreviousWorldName] = useState(bridgeState.selectedWorldName);
    const [previousSummaries, setPreviousSummaries] = useState(bridgeState.entrySummaries);
    const worldChanged = previousWorldName !== bridgeState.selectedWorldName;
    const summariesChanged = previousSummaries !== bridgeState.entrySummaries;
    if (summariesChanged) setPreviousSummaries(bridgeState.entrySummaries);
    if (worldChanged) {
        setPreviousWorldName(bridgeState.selectedWorldName);
        setMultiSelectMode(false);
        setSelectedUids(new Set());
        setEnabledOverrides(new Map());
    }

    const worldNames = bridgeState.worldNames ?? [];
    const sortOptions = bridgeState.sortOptions ?? [];
    const entrySummaries = bridgeState.entrySummaries ?? [];
    const selectedWorldName = bridgeState.selectedWorldName || '';
    const activeSearchQuery = String(bridgeState.searchQuery ?? '').trim();
    const globalNames = bridgeState.globalActiveNames ?? [];

    const isBookGlobal = Boolean(selectedWorldName) && globalNames.includes(selectedWorldName);

    // A rapid second toggle can match the old snapshot before either save returns.
    // Only a new snapshot for this book can confirm a pending toggle.
    if (!worldChanged && summariesChanged && enabledOverrides.size > 0) {
        let reconciled: Map<string, boolean> | null = null;
        for (const summary of entrySummaries) {
            const uid = String(summary.uid);
            const override = enabledOverrides.get(uid);
            if (override !== undefined && !summary.disabled === override) {
                if (reconciled === null) reconciled = new Map(enabledOverrides);
                reconciled.delete(uid);
            }
        }
        if (reconciled !== null) setEnabledOverrides(reconciled);
    }
    const totalEntryCount = bridgeState.entryCount ?? entrySummaries.length;
    const toggleBookGlobal = () => {
        if (!selectedWorldName) {
            return;
        }
        worldInfoCommandMutation.mutate(() => commands.setGlobalWorlds(
            isBookGlobal
                ? globalNames.filter(name => name !== selectedWorldName)
                : [...globalNames, selectedWorldName],
        ));
    };
    const scanDepth = Number.isFinite(bridgeState.scanDepth) ? Number(bridgeState.scanDepth) : null;
    const commitScanDepth = (input: HTMLInputElement) => {
        const parsed = Math.floor(Number(input.value));
        const next = Number.isFinite(parsed) ? Math.min(Math.max(parsed, 0), 1000) : null;
        if (next === null || next === scanDepth) {
            input.value = scanDepth !== null ? String(scanDepth) : '';
            return;
        }
        input.value = String(next);
        worldInfoCommandMutation.mutate(() => commands.setScanDepth(next));
    };
    const recoveryActions: Array<{ id: string; label: string; disabled?: boolean; onClick: () => void }> = [];

    if (status === 'error' && bridgeState.refreshMenuPresent) {
        recoveryActions.push({
            id: 'refresh-world',
            label: translate('Refresh panel'),
            onClick: () => worldInfoCommandMutation.mutate(() => commands.refreshWorld()),
        });
    }

    const openEntry = (uid: string) => {
        const list = document.querySelector('[data-world-info-react-list-scroll]') as HTMLElement | null;
        if (list) {
            setListScrollTop(list.scrollTop);
        }
        setReturnEntryUid(uid);
        worldInfoCommandMutation.mutate(() => commands.openEntry(uid));
        if (isNarrow) {
            setMobileView('editor');
        }
    };

    const backToList = () => {
        worldInfoCommandMutation.mutate(() => commands.clearSelectedEntry());
        setMobileView('list');
        requestAnimationFrame(() => {
            const list = document.querySelector('[data-world-info-react-list-scroll]') as HTMLElement | null;
            if (list) {
                list.scrollTop = listScrollTop;
                const trigger = Array.from(document.querySelectorAll('[data-world-info-react-entry]'))
                    .find(element => element.getAttribute('data-world-info-react-entry') === returnEntryUid);
                if (trigger instanceof HTMLElement) {
                    trigger.querySelector('button')?.focus();
                } else {
                    list.focus();
                }
            }
        });
    };

    const clearSearch = () => {
        worldInfoForm.setFieldValue('searchQuery', '');
        worldInfoCommandMutation.mutate(() => commands.applySearchQuery(''));
    };

    const toggleEntrySelected = (uid: string) => {
        setSelectedUids(current => {
            const next = new Set(current);
            if (next.has(uid)) {
                next.delete(uid);
            } else {
                next.add(uid);
            }
            return next;
        });
    };

    const handleEntryClick = (uid: string) => {
        if (operationBusy || isSaveBlocked()) return;
        if (multiSelectMode) {
            toggleEntrySelected(uid);
            return;
        }
        openEntry(uid);
    };

    const toggleEntryEnabled = (uid: string, enabled: boolean) => {
        setEnabledOverrides(current => new Map(current).set(uid, enabled));
        worldInfoCommandMutation.mutate(
            () => commands.updateEntryFields(uid, { disable: !enabled }, selectedWorldName),
            {
                onError: () => setEnabledOverrides(current => {
                    if (!current.has(uid)) {
                        return current;
                    }
                    const next = new Map(current);
                    next.delete(uid);
                    return next;
                }),
            },
        );
    };

    const runBulkCommand = (command: (uids: string[]) => Promise<unknown> | unknown) => {
        const uids = [...selectedUids];
        if (uids.length === 0) {
            return;
        }
        setSelectedUids(new Set());
        worldInfoCommandMutation.mutate(() => command(uids));
    };

    const showListPane = !isNarrow || mobileView === 'list';
    const showEditorPane = !isNarrow || mobileView === 'editor';

    return shell({
        status,
        recoveryActions,
        children: (
            <fieldset disabled={operationBusy} style={{ display: 'contents' }}>
            <div
                {...stylex.props(s.root)}
                onClickCapture={event => {
                    if (isSaveBlocked() && !(event.target as Element).closest('[data-world-info-react-pane="editor"]')) {
                        event.preventDefault();
                        event.stopPropagation();
                    }
                }}
                data-world-info-react-workflow="workbench"
                data-world-info-react-mobile-view={mobileView}
                data-doc-id="feature.world_info_panel"
            >
                {worldInfoCommandMutation.isError ? <div role="alert" {...stylex.props(s.saveStateError)}>{worldInfoCommandMutation.error instanceof Error && worldInfoCommandMutation.error.message.includes('HTTP 409') ? worldInfoCommandMutation.error.message : translate('World Info action failed. Please try again.')}</div> : null}
                <div {...stylex.props(s.global)} data-world-info-react-global="summary">
                    <div {...stylex.props(s.globalField)}>
                        {bridgeState.selectorRuntime && <WorldInfoGlobalSelector runtime={bridgeState.selectorRuntime} />}
                    </div>
                    <div {...stylex.props(s.globalMeta)}>
                        <label {...stylex.props(s.scanDepthField)}>
                            <span {...stylex.props(s.scanDepthLabel)}>{translate('Scan depth')}</span>
                            <FieldTextInput
                                sx={s.scanDepthInput}
                                type="number"
                                min={0}
                                max={1000}
                                step={1}
                                key={scanDepth ?? 'unset'}
                                defaultValue={scanDepth ?? ''}
                                aria-label={translate('Scan depth')}
                                data-world-info-react-field="scan-depth"
                                onBlur={event => commitScanDepth(event.currentTarget)}
                                onKeyDown={event => {
                                    if (event.key === 'Enter') {
                                        event.currentTarget.blur();
                                    }
                                }}
                            />
                        </label>
                    </div>
                </div>

                <header {...stylex.props(s.bookHeader)} data-world-info-react-header="editor-book">
                    <div {...stylex.props(s.bookRow)}>
                        <i className={iconClass('fa-book-open', s.bookIcon)} aria-hidden="true" />
                        <worldInfoForm.Field name="selectedWorldIndex">
                            {field => (
                                <FieldSelect
                                    sx={[s.flexInput, s.bookSelect]}
                                    data-world-info-react-control="world-select"
                                    aria-label={translate('Select a world book to edit')}
                                    value={field.state.value}
                                    onChange={event => {
                                        if (isSaveBlocked()) {
                                            event.target.value = field.state.value;
                                            return;
                                        }
                                        const worldIndex = event.target.value;
                                        // The session remains authoritative while the book loads.
                                        // A draft made meanwhile can veto the switch.
                                        worldInfoCommandMutation.mutate(() => commands.selectWorld(worldIndex));
                                        setMobileView('list');
                                    }}
                                >
                                    <option value="">{translate('Select a world book…')}</option>
                                    {worldNames.map(world => (
                                        <option key={world.value} value={world.value}>{world.label}</option>
                                    ))}
                                </FieldSelect>
                            )}
                        </worldInfoForm.Field>

                        {selectedWorldName ? (
                            <button
                                type="button"
                                {...stylex.props(s.globalPill, isBookGlobal ? s.globalPillOn : null)}
                                role="switch"
                                aria-checked={isBookGlobal}
                                title={isBookGlobal ? translate('Disable global for this book') : translate('Enable this book globally')}
                                data-world-info-react-action="toggle-book-global"
                                onClick={toggleBookGlobal}
                            >
                                <i className="fa-solid fa-globe" aria-hidden="true" /> {translate('Global')}
                            </button>
                        ) : null}
                        <button
                            type="button"
                            className={buttonClass(s.button, s.buttonGhost, s.buttonIcon)}
                            data-world-info-react-action="new-world"
                            title={translate('New world book')}
                            aria-label={translate('New world book')}
                            onClick={() => worldInfoCommandMutation.mutate(() => commands.createWorld())}
                        >
                            <i className={iconClass('fa-plus', s.buttonIconSlot)} aria-hidden="true" />
                        </button>
                        <button
                            type="button"
                            className={buttonClass(s.button, s.buttonGhost, s.buttonIcon)}
                            data-world-info-react-action="import"
                            title={translate('Import world book')}
                            aria-label={translate('Import world book')}
                            disabled={Boolean(bridgeState.importBusy)}
                            onClick={() => worldInfoCommandMutation.mutate(() => commands.importWorld())}
                        >
                            <i className={iconClass('fa-file-import', s.buttonIconSlot)} aria-hidden="true" />
                        </button>
                        {selectedWorldName ? (
                                <button
                                    type="button"
                                    className={buttonClass(s.button, s.buttonGhost, s.buttonIcon)}
                                    data-world-info-react-action="export"
                                    title={translate('Export world book')}
                                    aria-label={translate('Export world book')}
                                    disabled={!bridgeState.exportMenuPresent}
                                    onClick={() => worldInfoCommandMutation.mutate(() => commands.exportWorld())}
                                >
                                    <i className={iconClass('fa-file-export', s.buttonIconSlot)} aria-hidden="true" />
                                </button>
                        ) : null}
                        <BookActionsMenu
                            key={selectedWorldName}
                            commands={commands}
                            runCommand={command => worldInfoCommandMutation.mutate(command)}
                            hasBook={Boolean(selectedWorldName)}
                            canRefresh={Boolean(bridgeState.refreshMenuPresent)}
                            canDelete={Boolean(bridgeState.deleteMenuPresent)}
                        />
                    </div>
                </header>

                <div {...stylex.props(s.body)} data-world-info-react-layout="split">
                    <div
                        {...stylex.props(s.pane, showListPane ? null : s.paneHidden)}
                        data-world-info-react-pane="list"
                        hidden={!showListPane}
                    >
                        <div {...stylex.props(s.listHead)}>
                            <div {...stylex.props(s.listHeadRow)}>
                                <span {...stylex.props(s.listHeadTitle)}>{translate('Entries')}</span>
                                {selectedWorldName ? (
                                    <span {...stylex.props(s.listHeadCount)} data-world-info-react-meta="list-count">
                                        {activeSearchQuery
                                ? translate('${0} of ${1} match').replace('${0}', String(entrySummaries.length)).replace('${1}', String(totalEntryCount))
                                : String(totalEntryCount)}
                                    </span>
                                ) : null}
                                {selectedWorldName ? <>
                                    <span {...stylex.props(s.spacer)} aria-hidden="true" />
                                    <button
                                        type="button"
                                        className={buttonClass(s.button, s.buttonPrimary, s.buttonIcon)}
                                        data-world-info-react-action="new-entry"
                                        title={translate('New entry')}
                                        aria-label={translate('New entry')}
                                        disabled={!bridgeState.canCreateEntry}
                                        onClick={() => worldInfoCommandMutation.mutate(() => commands.createEntry())}
                                    >
                                        <i className={iconClass('fa-plus', s.buttonIconSlot)} aria-hidden="true" />
                                    </button>
                                    <button
                                        type="button"
                                        className={buttonClass(s.button, s.buttonGhost, s.buttonIcon, multiSelectMode ? s.buttonGhostActive : null)}
                                        data-world-info-react-action="toggle-multi-select"
                                        title={translate('Multi-select')}
                                        aria-label={translate('Multi-select')}
                                        aria-pressed={multiSelectMode}
                                        onClick={() => {
                                            if (multiSelectMode) {
                                                setSelectedUids(new Set());
                                            }
                                            setMultiSelectMode(!multiSelectMode);
                                        }}
                                    >
                                        <i className={iconClass('fa-list-check', s.buttonIconSlot)} aria-hidden="true" />
                                    </button>
                                </> : null}
                            </div>
                            {selectedWorldName ? (
                                <div {...stylex.props(s.listHeadTools)}>
                                    <div {...stylex.props(s.searchWrap)}>
                                        <i className={iconClass('fa-magnifying-glass', s.searchIcon)} aria-hidden="true" />
                                        <worldInfoForm.Field name="searchQuery">
                                            {field => (
                                                <FieldTextInput
                                                    sx={s.searchInput}
                                                    type="search"
                                                    data-world-info-react-control="search"
                                                    aria-label={translate('Search entries')}
                                                    placeholder={translate('Search')}
                                                    value={field.state.value}
                                                    onChange={event => {
                                                        const searchQuery = event.target.value;
                                                        field.handleChange(searchQuery);
                                                        worldInfoCommandMutation.mutate(() => commands.applySearchQuery(searchQuery));
                                                    }}
                                                />
                                            )}
                                        </worldInfoForm.Field>
                                        {activeSearchQuery ? (
                                            <button
                                                type="button"
                                                className={buttonClass(s.button, s.searchClear)}
                                                title={translate('Clear search')}
                                                aria-label={translate('Clear search')}
                                                data-world-info-react-search-clear
                                                onClick={clearSearch}
                                            >
                                                <i className="fa-solid fa-xmark" aria-hidden="true" />
                                            </button>
                                        ) : null}
                                    </div>
                                    <worldInfoForm.Field name="sortValue">
                                        {field => (
                                            <FieldSelect
                                                sx={s.sortSelect}
                                                data-world-info-react-control="sort"
                                                aria-label={translate('Sort')}
                                                value={field.state.value}
                                                onChange={event => {
                                                    const sortValue = event.target.value;
                                                    field.handleChange(sortValue);
                                                    worldInfoCommandMutation.mutate(() => commands.applySortOption(sortValue));
                                                }}
                                            >
                                                {sortOptions.filter(option => !option.hidden).map(option => (
                                                    <option key={option.value} value={option.value}>{translate(option.label)}</option>
                                                ))}
                                            </FieldSelect>
                                        )}
                                    </worldInfoForm.Field>
                                </div>
                            ) : null}
                        </div>
                        {multiSelectMode ? (
                            <div {...stylex.props(s.multiBar)} data-world-info-react-multiselect-bar>
                                <span {...stylex.props(s.multiBarCount)} data-world-info-react-selected-count>
                                    <span {...stylex.props(s.pulseDot)} aria-hidden="true" />
                                    {translate('Selected ${0}').replace('${0}', String(selectedUids.size))}
                                </span>
                                <button
                                    type="button"
                                    className={buttonClass(s.button, s.buttonGhost)}
                                    data-world-info-react-action="multi-select-all"
                                    onClick={() => setSelectedUids(new Set(entrySummaries.map(entry => entry.uid)))}
                                >
                                    {translate('Select all')}
                                </button>
                                <button
                                    type="button"
                                    className={buttonClass(s.button, s.buttonGhost)}
                                    data-world-info-react-action="multi-select-clear"
                                    disabled={selectedUids.size === 0}
                                    onClick={() => setSelectedUids(new Set())}
                                >
                                    {translate('Clear')}
                                </button>
                                <span {...stylex.props(s.spacer)} aria-hidden="true" />
                                <button
                                    type="button"
                                    className={buttonClass(s.button, s.buttonGhost)}
                                    data-world-info-react-action="multi-enable"
                                    disabled={selectedUids.size === 0}
                                    onClick={() => runBulkCommand(uids => commands.bulkSetEntriesEnabled(uids, true))}
                                >
                                    <i className={iconClass('fa-toggle-on', s.buttonIconSlot)} aria-hidden="true" />
                                    {translate('Enable')}
                                </button>
                                <button
                                    type="button"
                                    className={buttonClass(s.button, s.buttonGhost)}
                                    data-world-info-react-action="multi-disable"
                                    disabled={selectedUids.size === 0}
                                    onClick={() => runBulkCommand(uids => commands.bulkSetEntriesEnabled(uids, false))}
                                >
                                    <i className={iconClass('fa-toggle-off', s.buttonIconSlot)} aria-hidden="true" />
                                    {translate('Disable')}
                                </button>
                                <button
                                    type="button"
                                    className={buttonClass(s.button, s.buttonDanger)}
                                    data-world-info-react-action="multi-delete"
                                    disabled={selectedUids.size === 0}
                                    onClick={() => runBulkCommand(uids => commands.bulkDeleteEntries(uids))}
                                >
                                    <i className={iconClass('fa-trash-can', s.buttonIconSlot)} aria-hidden="true" />
                                    {translate('Delete')}
                                </button>
                            </div>
                        ) : null}
                        <div
                            {...stylex.props(s.list)}
                            data-world-info-react-list-scroll
                            tabIndex={-1}
                        >
                            {entrySummaries.length > 0 ? entrySummaries.map(entry => (
                                <div
                                    key={entry.uid}
                                    {...stylex.props(
                                        s.entryRow,
                                        bridgeState.selectedEntryUid === entry.uid && !multiSelectMode ? s.entryRowSelected : null,
                                        (enabledOverrides.get(entry.uid) ?? !entry.disabled) ? null : s.entryRowDisabled,
                                        multiSelectMode && selectedUids.has(entry.uid) ? s.entryRowChecked : null,
                                    )}
                                    data-world-info-react-entry={entry.uid}
                                    data-world-info-react-selected={multiSelectMode && selectedUids.has(entry.uid) ? 'true' : undefined}
                                >
                                    <button
                                        type="button"
                                        {...stylex.props(s.entryAction)}
                                        aria-label={entry.title || `#${entry.uid}`}
                                        disabled={operationBusy}
                                        aria-current={!multiSelectMode && bridgeState.selectedEntryUid === entry.uid ? 'true' : undefined}
                                        aria-pressed={multiSelectMode ? selectedUids.has(entry.uid) : undefined}
                                        onClick={() => handleEntryClick(entry.uid)}
                                    />
                                    <span
                                        {...stylex.props(s.entryRail, bridgeState.selectedEntryUid === entry.uid && !multiSelectMode ? s.entryRailActive : null)}
                                        aria-hidden="true"
                                    />
                                    {multiSelectMode ? (
                                        <span {...stylex.props(s.entryRowInner)}>
                                            <FieldCheck checked={selectedUids.has(entry.uid)} />
                                            <EntryRowContent entry={entry} enabledOverride={enabledOverrides.get(entry.uid)} onToggleEnabled={toggleEntryEnabled} />
                                        </span>
                                    ) : (
                                        <EntryRowContent entry={entry} enabledOverride={enabledOverrides.get(entry.uid)} onToggleEnabled={toggleEntryEnabled} />
                                    )}
                                </div>
                            )) : (
                                <div {...stylex.props(s.empty)} data-world-info-react-empty="entries">
                                    {selectedWorldName ? (
                                        activeSearchQuery ? (
                                            <>
                                                <i className={iconClass('fa-magnifying-glass', s.emptyBigIcon)} aria-hidden="true" />
                                                <span>{translate('No entries match \u201c${0}\u201d').replace('${0}', activeSearchQuery)}</span>
                                                <button
                                                    type="button"
                                                    className={buttonClass(s.button, s.buttonGhost, s.emptyAction)}
                                                    data-world-info-react-action="clear-search"
                                                    onClick={clearSearch}
                                                >
                                                    {translate('Clear search')}
                                                </button>
                                            </>
                                        ) : (
                                            <>
                                                <i className={iconClass('fa-feather-pointed', s.emptyBigIcon)} aria-hidden="true" />
                                                <span>{translate('This world book has no entries yet')}</span>
                                                {isNarrow ? <button
                                                    type="button"
                                                    className={buttonClass(s.button, s.buttonPrimary, s.emptyAction)}
                                                    data-world-info-react-action="new-entry-empty"
                                                    disabled={!bridgeState.canCreateEntry}
                                                    onClick={() => worldInfoCommandMutation.mutate(() => commands.createEntry())}
                                                >
                                                    <i className={iconClass('fa-plus', s.buttonIconSlot)} aria-hidden="true" />
                                                    {translate('Create the first entry')}
                                                </button> : null}
                                            </>
                                        )
                                    ) : (
                                        <>
                                            <i className={iconClass('fa-book-open', s.emptyBigIcon)} aria-hidden="true" />
                                            <span>{translate('Select or create a world book first')}</span>
                                        </>
                                    )}
                                </div>
                            )}
                        </div>
                        {selectedWorldName && entrySummaries.length > 0 ? (
                            <div {...stylex.props(s.listFoot)}>{translate('Drag and drop a .json / .lorebook / .png file to import')}</div>
                        ) : null}
                    </div>
                    <div
                        {...stylex.props(s.pane, showEditorPane ? null : s.paneHidden)}
                        data-world-info-react-pane="editor"
                        hidden={!showEditorPane}
                        data-world-info-react-editor-visible={showEditorPane || undefined}
                    >
                        <EntryEditor
                            key={JSON.stringify([selectedWorldName, bridgeState.selectedEntryUid ?? ''])}
                            entry={bridgeState.selectedEntry ?? null}
                            worldName={selectedWorldName}
                            commands={commands}
                            onDirtyChange={setSaveDirty}
                            onKeywordPendingChange={setKeywordDirty}
                            isSaveBlocked={isSaveBlocked}
                            runCommand={command => worldInfoCommandMutation.mutate(command)}
                            canCreateEntry={totalEntryCount === 0 && bridgeState.canCreateEntry}
                            onBack={isNarrow && mobileView === 'editor' ? backToList : undefined}
                            emptyMessage={selectedWorldName
                                ? (totalEntryCount === 0 ? translate('This world book has no entries yet') : translate('Select an entry to start editing'))
                                : translate('Select or create a world book first')}
                        />
                    </div>
                </div>
            </div>
            </fieldset>
        ),
    });
}
