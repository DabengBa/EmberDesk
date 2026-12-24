import { Stack } from '@astryxdesign/core';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useForm } from '@tanstack/react-form';
import * as stylex from '@stylexjs/stylex';
import { buildWorldInfoPanelFormDefaults, getWorldInfoPanelStatus } from './lib/world-info-workbench-helpers';
import { worldInfoWorkbenchStyles as s } from '@/styles/world-info-workbench.styles';
import { FieldCheck } from '@/components/fields/FieldCheck';
import { FieldSelect, FieldTextInput } from '@/components/fields/FieldInputs';
import type { WorldInfoCommands } from './lib/workspace/commands';
import { translate, useTranslated } from './lib/i18n/index.ts';
import { disposeLocalDialogScope } from './components/local-dialogs/LocalDialog';
import { WorldInfoGlobalSelector } from './components/panels/WorldInfoGlobalSelector';

import { BookActionsMenu, EntryRowContent } from './world-info-workbench-parts';
import { buttonClass, iconClass, worldInfoPanelFormSchema } from './world-info-workbench-fields';
import { EntryEditor } from './world-info-workbench-entry-editor';
import type { WorldInfoWorkspacePanelState, WorkspacePanelStatus } from './world-info-workbench-types';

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
        mutationFn: async (command: () => unknown) => {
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

    const runBulkCommand = (command: (uids: string[]) => unknown) => {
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
            <fieldset disabled={operationBusy} {...stylex.props(s.contents)}>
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

                <Stack as="header" xstyle={s.bookHeader} data-world-info-react-header="editor-book">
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
                </Stack>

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
