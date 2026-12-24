import { Heading, Stack } from '@astryxdesign/core';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import * as stylex from '@stylexjs/stylex';
import { worldInfoWorkbenchStyles as s } from '@/styles/world-info-workbench.styles';
import { TagChipInput } from '@/components/fields/TagChipInput';
import { FieldSwitch } from '@/components/fields/FieldSwitch';

import type { WorldInfoCommands } from './lib/workspace/commands';
import { translate, useTranslated } from './lib/i18n/index.ts';

import type { WorldInfoReactEntrySummary } from './world-info-workbench-types';
import { buttonClass, iconClass, splitKeywordInput, keywordChips, MAX_KEYWORD_CHIPS } from './world-info-workbench-fields';

export function SectionHeader({ icon, title }: { icon: string; title: string }) {
    return (
        <Stack as="header" xstyle={s.editorSectionHeader}>
            <i className={iconClass(icon, s.sectionIcon)} aria-hidden="true" />
            <Heading level={4} {...stylex.props(s.editorSectionTitle)}>{title}</Heading>
            <span {...stylex.props(s.sectionRule)} aria-hidden="true" />
        </Stack>
    );
}

export function KeywordField({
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
export function BookActionsMenu({
    commands,
    runCommand,
    hasBook,
    canRefresh,
    canDelete,
}: {
    commands: WorldInfoCommands;
    runCommand: (command: () => unknown) => void;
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

    const run = (command: () => unknown) => {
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

export function EntryRowContent({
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
