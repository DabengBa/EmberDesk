import { useRef } from 'react';
import { Button, IconButton, Stack, Text, Tooltip } from '@astryxdesign/core';
import * as stylex from '@stylexjs/stylex';
import { translate } from '../../lib/i18n/index.ts';
import type { AuthoringCommands } from '../../lib/workspace/commands';

import { authoringStyles } from '../../styles/workspace-panels.styles.js';
import { chipInputStyles } from '../../styles/fields.styles.js';
import { AuthoringFieldLabel } from './AuthoringWorkspacePanelParts';

export function AuthoringWorkspacePanelBasics({
    draft,
    worldNames,
    auxBooks,
    nameValue,
    dirty,
    savePending,
    saveError,
    isCreateMode,
    isActionPending,
    tokenTotal,
    tokenPermanent,
    tokenPending,
    dirtyFieldSet,
    fieldErrors,
    avatarPreviewSrc,
    boundWorldInfoBookName,

    commands,
    characterToolActionPayload,
    updateDraft,
    applyAuxBooks,
    setAvatarPreviewOverride,
    setTagManagerOpen,
    isFieldDirty,
}: {
    draft: Record<string, unknown>;
    worldNames: string[];
    auxBooks: string[];
    nameValue: string;
    dirty: boolean;
    savePending: boolean;
    saveError: boolean;
    isCreateMode: boolean;
    isActionPending: boolean;
    tokenTotal: string;
    tokenPermanent: string;
    tokenPending: boolean;
    dirtyFieldSet: Set<string>;
    fieldErrors: Record<string, string>;
    avatarPreviewSrc: string;
    boundWorldInfoBookName: string | null;

    commands?: AuthoringCommands;
    characterToolActionPayload?: Record<string, unknown>;
    updateDraft: (patch: Record<string, unknown>) => void;
    applyAuxBooks: (next: string[]) => void;
    setAvatarPreviewOverride: (value: string | null) => void;
    setTagManagerOpen: (value: boolean) => void;
    isFieldDirty: (key: string) => boolean;
}) {
    const stringDraft = (key: string) => (typeof draft[key] === 'string' ? draft[key] as string : '');
    const tokenValueRef = useRef<HTMLSpanElement>(null);
    const tagCount = (Array.isArray(draft.tags) ? draft.tags : []).length;
    const tagsDirty = isFieldDirty('tags');
    return (
        <Stack xstyle={[authoringStyles.section, authoringStyles.sectionFirst]} data-react-authoring-section="basics">
            <Stack direction="horizontal" xstyle={authoringStyles.heroRow}>
                <label {...stylex.props(authoringStyles.heroAvatar)} title={translate("Change avatar")} data-react-authoring-field="avatar">
                    <input
                        type="button"
                        className={`avatar-upload-trigger ${stylex.props(authoringStyles.avatarUploadTrigger).className ?? ''}`}
                        aria-label={translate("Change character avatar")}
                        onClick={event => {
                            event.preventDefault();
                            document.getElementById('authoring-avatar-file')?.click();
                        }}
                    />
                    <img
                        {...stylex.props(authoringStyles.heroAvatarImg)}
                        src={avatarPreviewSrc}
                        alt={translate("Character avatar")}
                        onError={(event) => {
                            const img = event.currentTarget;
                            if (!img.dataset.fallbackApplied) {
                                img.dataset.fallbackApplied = 'true';
                                img.src = 'img/ai4.png';
                            }
                        }}
                    />
                    <Stack as="span" direction="horizontal" xstyle={authoringStyles.heroAvatarOverlay} aria-hidden="true">
                        <i className="fa-solid fa-camera" />
                    </Stack>
                    <input
                        id="authoring-avatar-file"
                        hidden
                        type="file"
                        accept="image/*"
                        aria-label={translate("Upload character avatar")}
                        onChange={async (event) => {
                            const file = event.currentTarget.files?.[0];
                            event.currentTarget.value = '';
                            if (file) {
                                const preview = await commands?.processAvatarFile?.(file);
                                if (!preview) return;
                                setAvatarPreviewOverride(preview);
                            }
                        }}
                    />
                </label>
                <Stack xstyle={authoringStyles.heroMain}>
                    <Stack xstyle={authoringStyles.heroNameField} data-react-authoring-field="name">
                        <Stack direction="horizontal" xstyle={authoringStyles.heroNameRow}>
                        <label htmlFor="authoring-character-name">{translate('Name')}</label>
                        {!isCreateMode ? (
                            <Stack as="span" direction="horizontal" data-react-authoring-save-status="" xstyle={[authoringStyles.footerStatus, authoringStyles.heroSaveStatus]} aria-live="polite">
                                <i
                                    {...stylex.props(
                                        authoringStyles.footerDot,
                                        authoringStyles.footerDotSuccess,
                                        saveError
                                            ? authoringStyles.footerDotError
                                            : savePending || dirty
                                                ? authoringStyles.footerDotBusy
                                                : null,
                                    )}
                                    aria-hidden="true"
                                />
                                {savePending
                                    ? translate('Saving…')
                                    : saveError
                                        ? translate('Save failed')
                                        : dirty
                                            ? translate('${0} unsaved').replace('${0}', String(dirtyFieldSet.size))
                                            : translate('Saved')}
                            </Stack>
                        ) : null}
                        {!isCreateMode || tokenTotal ? (
                            <>
                                <Stack
                                    as="span"
                                    direction="horizontal"
                                    data-character-token-count=""
                                    xstyle={[authoringStyles.metaChip, authoringStyles.heroTokenChip, dirty ? authoringStyles.metaChipStale : null]}
                                >
                                    {!isCreateMode && <Text as="span" xstyle={authoringStyles.heroStatusSeparator} aria-hidden="true">·</Text>}{' '}
                                    <Stack as="span" direction="horizontal" ref={tokenValueRef} tabIndex={0} xstyle={authoringStyles.heroTokenValue}>
                                        <Text as="span" xstyle={tokenPending ? authoringStyles.heroTokenPending : undefined}>{tokenPending ? '···' : dirty ? `~${tokenTotal}` : tokenTotal}</Text>{' '}{translate('tok')}
                                    </Stack>{' '}
                                </Stack>
                                <Tooltip
                                    anchorRef={tokenValueRef}
                                    content={tokenPending ? translate('Calculating...') : dirty
                                        ? `${tokenTotal} ${translate('Tokens at last save; recount on next save')}`
                                        : `${tokenTotal} ${translate('Tokens at last save')} (${tokenPermanent} ${translate('Permanent tokens')})`}
                                />
                            </>
                        ) : null}
                        </Stack>
                        <input id="authoring-character-name" {...stylex.props(authoringStyles.heroNameInput, authoringStyles.control)} value={nameValue} placeholder={translate('Character name')} aria-invalid={fieldErrors.name ? 'true' : 'false'} onChange={event => updateDraft({ name: event.target.value })} />
                        {fieldErrors.name ? <small role="alert" {...stylex.props(authoringStyles.fieldWarning)}>{fieldErrors.name}</small> : null}
                    </Stack>
                    <Stack direction="horizontal" xstyle={authoringStyles.heroMetaRow}>
                        <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            xstyle={[authoringStyles.heroMetaToggle, draft.favorite ? authoringStyles.heroMetaToggleActive : null]}
                            aria-pressed={Boolean(draft.favorite)}
                            tooltip={translate("Toggle favorite")}
                            data-react-authoring-field="favorite"
                            icon={<i className={`fa-${draft.favorite ? 'solid' : 'regular'} fa-star`} aria-hidden="true" />}
                            label={translate('Favorite')}
                            onClick={() => updateDraft({ favorite: !draft.favorite })}
                        />
                        <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            xstyle={authoringStyles.heroMetaToggle}
                            data-react-authoring-field="tags"
                            label={`${translate('Manage tags')} (${tagCount}${tagsDirty ? `, ${translate('Unsaved change')}` : ''})`}
                            onClick={() => setTagManagerOpen(true)}
                        >
                            <i className="fa-solid fa-tag" aria-hidden="true" />
                            <Text as="span">{translate('Tags')} · {tagCount}</Text>
                            {tagsDirty ? <Stack as="span" direction="horizontal" xstyle={authoringStyles.dirtyDot} aria-hidden="true" /> : null}
                        </Button>
                    </Stack>
                </Stack>
            </Stack>
            <Stack xstyle={authoringStyles.worldBooks} data-react-authoring-field="characterWorld">
                <Stack xstyle={authoringStyles.worldBookBlock}>
                    <Tooltip content={translate('Travels with card')}><Stack as="span" direction="horizontal" tabIndex={0}><AuthoringFieldLabel text="Primary world book" dirty={isFieldDirty('characterWorld')} /></Stack></Tooltip>
                    <Stack direction="horizontal" xstyle={authoringStyles.fieldInputRow}>
                        <select
                            className="text_pole"
                            {...stylex.props(authoringStyles.control, authoringStyles.fieldInput, authoringStyles.worldSelect)}
                            value={stringDraft('characterWorld')}
                            aria-label={translate("Bound World Info file")}
                            aria-invalid={Boolean(stringDraft('characterWorld').trim()) && worldNames.length > 0 && !worldNames.includes(stringDraft('characterWorld').trim()) ? 'true' : undefined}
                            onChange={(event) => {
                                const value = event.target.value;
                                if (value === '__create_new_world__') {
                                    void (async () => {
                                        const created = await commands?.createBoundWorldInfo?.(characterToolActionPayload) as string | false | null;
                                        if (typeof created === 'string' && created) {
                                            updateDraft({ characterWorld: created });
                                        }
                                    })();
                                } else {
                                    updateDraft({ characterWorld: value });
                                }
                            }}
                        >
                            <option value="">{translate("(no binding)")}</option>
                            {worldNames.map(name => (
                                <option key={name} value={name}>{name}</option>
                            ))}
                            {stringDraft('characterWorld').trim() && worldNames.length > 0 && !worldNames.includes(stringDraft('characterWorld').trim()) ? (
                                <option value={stringDraft('characterWorld')}>
                                    {translate("Not found")}: {stringDraft('characterWorld')}
                                </option>
                            ) : null}
                            <option value="__create_new_world__">{translate("+ Create new world book...")}</option>
                        </select>
                        <IconButton
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="menu_button"
                            xstyle={[authoringStyles.toolAction, authoringStyles.fieldRowAction]}
                            data-react-authoring-action="openBoundWorldInfo"
                            isDisabled={!boundWorldInfoBookName || isActionPending}
                            label={boundWorldInfoBookName
                                ? translate('Open bound World Info book')
                                : translate('No bound world book to open')}
                            tooltip={boundWorldInfoBookName
                                ? translate('Open bound World Info book')
                                : translate('No bound world book to open')}
                            icon={<i className="fa-solid fa-book-open" aria-hidden="true" />}
                            onClick={() => void commands?.openBoundWorldInfo?.(characterToolActionPayload)}
                        />
                    </Stack>
                    {stringDraft('characterWorld').trim() && worldNames.length > 0 && !worldNames.includes(stringDraft('characterWorld').trim()) ? (
                        <small {...stylex.props(authoringStyles.fieldWarning, authoringStyles.worldWarning)}>{translate("No world file with this name — the link will be ignored.")}</small>
                    ) : null}
                </Stack>
                <Stack xstyle={authoringStyles.worldBookBlock}>
                    <Tooltip content={translate('Local only')}><Stack as="span" direction="horizontal" tabIndex={0}><AuthoringFieldLabel text="Auxiliary books" /></Stack></Tooltip>
                    <select
                        className="text_pole"
                        {...stylex.props(authoringStyles.control, authoringStyles.auxBookSelect)}
                        value=""
                        aria-label={translate("Add auxiliary book")}
                        onChange={event => {
                            const name = event.target.value;
                            if (name) {
                                applyAuxBooks([...auxBooks, name]);
                            }
                        }}
                    >
                        <option value="">+ {translate('Add auxiliary book')}</option>
                        {worldNames
                            .filter(name => !auxBooks.includes(name) && name !== boundWorldInfoBookName)
                            .map(name => (
                                <option key={name} value={name}>{name}</option>
                            ))}
                    </select>
                    {auxBooks.length > 0 ? (
                        <Stack direction="horizontal" xstyle={[chipInputStyles.box, authoringStyles.auxBox]}>
                            {auxBooks.map(name => (
                                <Stack as="span" direction="horizontal" key={name} xstyle={chipInputStyles.chip}>
                                    <Tooltip content={name}><Text as="span" tabIndex={0} xstyle={authoringStyles.auxChipName}>{name}</Text></Tooltip>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        xstyle={chipInputStyles.chipRemove}
                                        aria-label={translate("Remove auxiliary book ${0}").replace('${0}', name)}
                                        label="×"
                                        onClick={() => applyAuxBooks(auxBooks.filter(book => book !== name))}
                                    />
                                </Stack>
                            ))}
                        </Stack>
                    ) : null}
                </Stack>
            </Stack>
        </Stack>
    );
}
