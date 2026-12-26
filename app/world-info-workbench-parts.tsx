import { Button, Heading, IconButton, Stack, Text } from '@astryxdesign/core';
import { AppIcon } from '@/components/icons/AppIcon';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { worldInfoWorkbenchStyles as s } from '@/styles/world-info-workbench.styles';
import { TagChipInput } from '@/components/fields/TagChipInput';
import { FieldSwitch } from '@/components/fields/FieldSwitch';

import type { WorldInfoCommands } from './lib/workspace/commands';
import { translate, useTranslated } from './lib/i18n/index.ts';

import type { WorldInfoReactEntrySummary } from './world-info-workbench-types';
import { splitKeywordInput, keywordChips, MAX_KEYWORD_CHIPS } from './world-info-workbench-fields';

export function SectionHeader({ icon, title }: { icon: string; title: string }) {
    return (
        <Stack as="header" direction="horizontal" xstyle={s.editorSectionHeader}>
            <AppIcon name={icon} xstyle={s.sectionIcon} />
            <Heading level={4} xstyle={s.editorSectionTitle}>{title}</Heading>
            <Stack as="span" direction="horizontal" xstyle={s.sectionRule} aria-hidden="true" />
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
        <Stack xstyle={s.field}>
            <Text as="span" xstyle={s.fieldLabel}>{label}</Text>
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
        </Stack>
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
    const rootRef = useRef<HTMLElement>(null);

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
        <Stack ref={rootRef} xstyle={s.menuWrap} role="presentation" onKeyDown={onMenuKeyDown}>
            <IconButton
                type="button"
                variant="ghost"
                size="sm"
                className="menu_button"
                xstyle={[s.button, s.buttonGhost, s.buttonIcon]}
                label={translate('More book actions')}
                tooltip={translate('More book actions')}
                icon={<AppIcon name={'fa-ellipsis'} xstyle={s.buttonIconSlot} />}
                aria-haspopup="menu"
                aria-expanded={open}
                data-world-info-react-menu-trigger="book-actions"
                onClick={() => setOpen(value => !value)}
            />
            {/* Menu items close the menu themselves via run(); the container only
                needs programmatic focus for the wrapper's Escape handling. */}
            {open ? (
                <Stack xstyle={s.menu} role="menu" tabIndex={-1}>
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        label={translate('Refresh')}
                        xstyle={s.menuItem}
                        role="menuitem"
                        data-world-info-react-action="refresh"
                        isDisabled={!canRefresh}
                        onClick={() => run(() => commands.refreshWorld())}
                    >
                        <AppIcon name={'fa-arrows-rotate'} xstyle={s.menuItemIcon} />
                        {translate('Refresh')}
                    </Button>
                    {hasBook ? <>
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        label={translate('Rename')}
                        xstyle={s.menuItem}
                        role="menuitem"
                        data-world-info-react-action="rename"
                        onClick={() => run(() => commands.renameWorld())}
                    >
                        <AppIcon name={'fa-pencil'} xstyle={s.menuItemIcon} />
                        {translate('Rename')}
                    </Button>
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        label={translate('Duplicate')}
                        xstyle={s.menuItem}
                        role="menuitem"
                        data-world-info-react-action="duplicate"
                        onClick={() => run(() => commands.duplicateWorld())}
                    >
                        <AppIcon name={'fa-copy'} xstyle={s.menuItemIcon} />
                        {translate('Duplicate')}
                    </Button>
                    <Stack xstyle={s.menuSeparator} aria-hidden="true" />
                    {([
                        ['backfill-memos', 'Fill titles', 'Fill empty titles from the primary keyword', 'fa-notes-medical', 'backfillMemos'],
                        ['apply-sorting', 'Apply order', 'Write the current order into the Order field', 'fa-arrow-down-9-1', 'applyCurrentSorting'],
                    ] as const).map(([action, labelKey, tooltipKey, icon, method]) => {
                        const label = translate(labelKey);
                        return (
                            <Button
                                key={action}
                                type="button"
                                variant="ghost"
                                size="sm"
                                label={label}
                                xstyle={s.menuItem}
                                role="menuitem"
                                data-world-info-react-action={action}
                                tooltip={translate(tooltipKey)}
                                onClick={() => run(() => commands[method]())}
                            >
                                <AppIcon name={icon} xstyle={s.menuItemIcon} />
                                {label}
                            </Button>
                        );
                    })}
                    <Stack xstyle={s.menuSeparator} aria-hidden="true" />
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        label={translate('Delete world book')}
                        xstyle={[s.menuItem, s.menuDanger]}
                        role="menuitem"
                        data-world-info-react-action="delete"
                        isDisabled={!canDelete}
                        onClick={() => run(() => commands.deleteWorld())}
                    >
                        <AppIcon name={'fa-trash-can'} xstyle={s.menuItemIcon} />
                        {translate('Delete world book')}
                    </Button>
                    </> : null}
                </Stack>
            ) : null}
        </Stack>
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
        <Stack as="span" xstyle={s.entryRowContent}>
            <Stack as="span" direction="horizontal" xstyle={s.entryTitleRow}>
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
                <Text as="span" xstyle={s.entryTitle}>{entry.title}</Text>
                {entry.constant ? (
                    <Text as="span" xstyle={s.constantBadge}>{translate('Always')}</Text>
                ) : null}
                <Stack as="span" direction="horizontal" xstyle={s.entryMetaRight}>
                    <Text as="span" xstyle={s.metaTag}>#{entry.order ?? 0}</Text>
                    {showProbability ? (
                        <Text as="span" xstyle={[s.metaTag, s.metaTagAccent]}>{entry.probability}%</Text>
                    ) : null}
                </Stack>
            </Stack>
            <Stack as="span" direction="horizontal" xstyle={s.entryChips}>
                {entry.constant ? (
                    <Text as="span" xstyle={[s.chip, s.chipMuted]}>{translate('Always injected')}</Text>
                ) : shownChips.length > 0 ? (
                    <>
                        {shownChips.map(chip => (
                            <Text as="span" key={chip} xstyle={s.chip}>{chip}</Text>
                        ))}
                        {overflowCount > 0 ? (
                            <Text as="span" xstyle={[s.chip, s.chipMore]}>+{overflowCount}</Text>
                        ) : null}
                    </>
                ) : (
                    <Text as="span" xstyle={[s.chip, s.chipMuted]}>{translate('No keywords')}</Text>
                )}
            </Stack>
        </Stack>
    );
}

export function EntriesEmptyState({
    selectedWorldName,
    activeSearchQuery,
    isNarrow,
    canCreateEntry,
    onClearSearch,
    onCreateEntry,
}: {
    selectedWorldName: string;
    activeSearchQuery: string;
    isNarrow: boolean;
    canCreateEntry: boolean;
    onClearSearch: () => void;
    onCreateEntry: () => void;
}) {
    useTranslated('');
    return (
        <Stack xstyle={s.empty} data-world-info-react-empty="entries">
            {selectedWorldName ? (
                activeSearchQuery ? (
                    <>
                        <AppIcon name={'fa-magnifying-glass'} xstyle={s.emptyBigIcon} />
                        <Text as="span">{translate('No entries match \u201c${0}\u201d').replace('${0}', activeSearchQuery)}</Text>
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            label={translate('Clear search')}
                            className="menu_button"
                            xstyle={[s.button, s.buttonGhost, s.emptyAction]}
                            data-world-info-react-action="clear-search"
                            onClick={onClearSearch}
                        >
                            {translate('Clear search')}
                        </Button>
                    </>
                ) : (
                    <>
                        <AppIcon name={'fa-feather-pointed'} xstyle={s.emptyBigIcon} />
                        <Text as="span">{translate('This world book has no entries yet')}</Text>
                        {isNarrow ? <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            label={translate('Create the first entry')}
                            className="menu_button"
                            xstyle={[s.button, s.buttonPrimary, s.emptyAction]}
                            data-world-info-react-action="new-entry-empty"
                            isDisabled={!canCreateEntry}
                            onClick={onCreateEntry}
                        >
                            <AppIcon name={'fa-plus'} xstyle={s.buttonIconSlot} />
                            {translate('Create the first entry')}
                        </Button> : null}
                    </>
                )
            ) : (
                <>
                    <AppIcon name={'fa-book-open'} xstyle={s.emptyBigIcon} />
                    <Text as="span">{translate('Select or create a world book first')}</Text>
                </>
            )}
        </Stack>
    );
}
