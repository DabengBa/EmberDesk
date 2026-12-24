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
    return (
        <div {...stylex.props(authoringStyles.section, authoringStyles.sectionFirst)} data-react-authoring-section="basics">
            <div {...stylex.props(authoringStyles.heroRow)}>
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
                    <span {...stylex.props(authoringStyles.heroAvatarOverlay)} aria-hidden="true">
                        <i className="fa-solid fa-camera" />
                    </span>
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
                <div {...stylex.props(authoringStyles.heroMain)}>
                    <div {...stylex.props(authoringStyles.heroNameField)} data-react-authoring-field="name">
                        <div {...stylex.props(authoringStyles.heroNameRow)}>
                        <label htmlFor="authoring-character-name">{translate('Name')}</label>
                        {!isCreateMode ? (
                            <span {...stylex.props(authoringStyles.footerStatus, authoringStyles.heroSaveStatus)} aria-live="polite">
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
                            </span>
                        ) : null}
                        {!isCreateMode || tokenTotal ? (
                            <span
                                data-character-token-count=""
                                {...stylex.props(authoringStyles.metaChip, authoringStyles.heroTokenChip, dirty ? authoringStyles.metaChipStale : null)}
                            >
                                {!isCreateMode && <span {...stylex.props(authoringStyles.heroStatusSeparator)} aria-hidden="true">·</span>}{' '}
                                <span {...stylex.props(authoringStyles.heroTokenValue)} title={tokenPending ? translate('Calculating...') : dirty
                                    ? `${tokenTotal} ${translate('Tokens at last save; recount on next save')}`
                                    : `${tokenTotal} ${translate('Tokens at last save')} (${tokenPermanent} ${translate('Permanent tokens')})`}>
                                    <span {...stylex.props(tokenPending && authoringStyles.heroTokenPending)}>{tokenPending ? '···' : dirty ? `~${tokenTotal}` : tokenTotal}</span>{' '}{translate('tok')}
                                </span>{' '}
                            </span>
                        ) : null}
                        </div>
                        <input id="authoring-character-name" {...stylex.props(authoringStyles.heroNameInput, authoringStyles.control)} value={nameValue} placeholder={translate('Character name')} aria-invalid={fieldErrors.name ? 'true' : 'false'} onChange={event => updateDraft({ name: event.target.value })} />
                        {fieldErrors.name ? <small role="alert" {...stylex.props(authoringStyles.fieldWarning)}>{fieldErrors.name}</small> : null}
                    </div>
                    <div {...stylex.props(authoringStyles.heroMetaRow)}>
                        <button
                            type="button"
                            {...stylex.props(authoringStyles.heroMetaToggle, draft.favorite ? authoringStyles.heroMetaToggleActive : null)}
                            aria-pressed={Boolean(draft.favorite)}
                            aria-label={translate("Favorite")}
                            title={translate("Toggle favorite")}
                            data-react-authoring-field="favorite"
                            onClick={() => updateDraft({ favorite: !draft.favorite })}
                        >
                            <i className={`fa-${draft.favorite ? 'solid' : 'regular'} fa-star`} aria-hidden="true" />
                            {translate('Favorite')}
                        </button>
                        <button
                            type="button"
                            {...stylex.props(authoringStyles.heroMetaToggle)}
                            data-react-authoring-field="tags"
                            aria-label={translate('Manage tags')}
                            onClick={() => setTagManagerOpen(true)}
                        >
                            <i className="fa-solid fa-tag" aria-hidden="true" />
                            <span>{translate('Tags')} · {(Array.isArray(draft.tags) ? draft.tags : []).length}</span>
                            {isFieldDirty('tags') ? <span {...stylex.props(authoringStyles.dirtyDot)} title={translate('Unsaved change')} /> : null}
                        </button>
                    </div>
                </div>
            </div>
            <div {...stylex.props(authoringStyles.worldBooks)} data-react-authoring-field="characterWorld">
                <div {...stylex.props(authoringStyles.worldBookBlock)}>
                    <span title={translate('Travels with card')}><AuthoringFieldLabel text="Primary world book" dirty={isFieldDirty('characterWorld')} /></span>
                    <div {...stylex.props(authoringStyles.fieldInputRow)}>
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
                        <button
                            type="button"
                            className={`menu_button ${stylex.props(authoringStyles.toolAction, authoringStyles.fieldRowAction).className ?? ''}`}
                            data-react-authoring-action="openBoundWorldInfo"
                            disabled={!boundWorldInfoBookName || isActionPending}
                            title={boundWorldInfoBookName
                                ? translate('Open bound World Info book')
                                : translate('No bound world book to open')}
                            aria-label={boundWorldInfoBookName
                                ? translate('Open bound World Info book')
                                : translate('No bound world book to open')}
                            onClick={() => void commands?.openBoundWorldInfo?.(characterToolActionPayload)}
                        >
                            <i className="fa-solid fa-book-open" aria-hidden="true" />
                        </button>
                    </div>
                    {stringDraft('characterWorld').trim() && worldNames.length > 0 && !worldNames.includes(stringDraft('characterWorld').trim()) ? (
                        <small {...stylex.props(authoringStyles.fieldWarning, authoringStyles.worldWarning)}>{translate("No world file with this name — the link will be ignored.")}</small>
                    ) : null}
                </div>
                <div {...stylex.props(authoringStyles.worldBookBlock)}>
                    <span title={translate('Local only')}><AuthoringFieldLabel text="Auxiliary books" /></span>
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
                        <div {...stylex.props(chipInputStyles.box, authoringStyles.auxBox)}>
                            {auxBooks.map(name => (
                                <span key={name} {...stylex.props(chipInputStyles.chip)}>
                                    <span {...stylex.props(authoringStyles.auxChipName)} title={name}>{name}</span>
                                    <button
                                        type="button"
                                        {...stylex.props(chipInputStyles.chipRemove)}
                                        aria-label={translate("Remove auxiliary book ${0}").replace('${0}', name)}
                                        onClick={() => applyAuxBooks(auxBooks.filter(book => book !== name))}
                                    >
                                        ×
                                    </button>
                                </span>
                            ))}
                        </div>
                    ) : null}
                </div>
            </div>
        </div>
    );
}
