import {
    buildCharacterRowClassName,
    buildCharacterRowDomId,
    selectVisibleCharacterTags,
    type CharacterLibraryCharacterRowModel,
} from '@/lib/character-library-row-helpers';

import * as stylex from '@stylexjs/stylex';
import { characterListStyles, tagStyles } from '@/styles/character-contract.styles';
import { translate, useTranslated } from '@/compat/i18n.js';
import { libraryRefinementStyles } from './character-library.styles';
interface CharacterLibraryCharacterRowProps {
    model: CharacterLibraryCharacterRowModel;
    selected?: boolean;
    bulkMode?: boolean;
    onSelect?: (id: string | number) => void;
    onBulkToggle?: (id: string | number, checked: boolean) => void;
}

export function CharacterLibraryCharacterRow({
    model,
    selected = false,
    bulkMode = false,
    onSelect,
    onBulkToggle,
}: CharacterLibraryCharacterRowProps) {
    useTranslated('');
    const { visible, skipped } = selectVisibleCharacterTags(model.tags ?? [], {
        tagsDisplayLimit: model.tagsDisplayLimit ?? 50,
        shouldPrintTag: tag => Boolean(tag.forceVisible),
    });
    const className = [
        buildCharacterRowClassName({ isFav: model.isFav, isActive: model.isActive }).replace('alignitemsflexstart', 'alignitemscenter'),
        selected ? 'character_selected' : '',
        stylex.props(
            characterListStyles.row,
            characterListStyles.rowShell,
            model.isActive && characterListStyles.rowActive,
            selected && characterListStyles.rowSelected,
            libraryRefinementStyles.row,
            model.isActive && libraryRefinementStyles.currentRow,
        ).className,
    ].filter(Boolean).join(' ');

    return (
        <div
            className={className}
            data-chid={String(model.id)}
            {...{ chid: String(model.id) }}
            id={buildCharacterRowDomId(model.id)}
            role="presentation"
            aria-selected={selected}
            aria-checked={selected}
            tabIndex={-1}
            onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                if (bulkMode) {
                    onBulkToggle?.(model.id, !selected);
                    return;
                }
                onSelect?.(model.id);
            }}
            onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    event.stopPropagation();
                    if (bulkMode) {
                        onBulkToggle?.(model.id, !selected);
                    } else {
                        onSelect?.(model.id);
                    }
                }
            }}
        >
            {selected ? <i aria-hidden="true" className={`character-selected-check ${stylex.props(characterListStyles.rowSelectedCheck).className ?? ''}`} /> : null}
            {bulkMode ? (
                <input
                    type="checkbox"
                    className="bulk_select_checkbox"
                    aria-label="Select character for bulk edit"
                    checked={selected}
                    aria-checked={selected}
                    onChange={(event) => {
                        event.stopPropagation();
                        onBulkToggle?.(model.id, event.target.checked);
                    }}
                    onClick={(event) => event.stopPropagation()}
                />
            ) : null}
            {/* The bulk-mode checkbox must stay a sibling of this button: a
                focusable control inside a <button> is invalid HTML and gets
                flagged as nested-interactive. The button keeps the row's
                pressable semantics (aria-pressed) and its content; the
                wrapper div keeps the legacy .character_select event surface
                so clicks and key activations anywhere on the row behave the
                same as before. */}
            <button
                type="button"
                className="interactable"
                aria-pressed={selected}
                aria-current={model.isActive ? 'true' : undefined}
                style={{
                    display: 'flex',
                    flexDirection: 'row',
                    alignItems: 'inherit',
                    justifyContent: 'inherit',
                    gap: 'inherit',
                    flex: '1 1 auto',
                    minWidth: 0,
                    padding: 0,
                    border: 0,
                    background: 'none',
                    font: 'inherit',
                    color: 'inherit',
                    textAlign: 'inherit',
                    cursor: 'inherit',
                }}
            >
                <div className={`avatar ${stylex.props(characterListStyles.rowAvatarInset, model.isActive && characterListStyles.rowAvatarActive).className ?? ''}`} title={`[Character] ${model.name}\nFile: ${model.avatar}`}>
                    <img {...stylex.props(characterListStyles.rowAvatarImage)} src={model.avatarUrl} alt={model.name} loading="lazy" decoding="async" />
                </div>
                <div className={`flex-container wide100pLess70px character_select_container ${stylex.props(characterListStyles.rowContent, characterListStyles.rowContentGrid).className ?? ''}`}>
                    <div className={`wide100p character_name_block ${stylex.props(characterListStyles.nameBlock, characterListStyles.rowNameContainer).className ?? ''}`}>
                        <small className={`entity_type_badge character_type_badge ${stylex.props(characterListStyles.entityBadge, characterListStyles.characterTypeBadge).className ?? ''}`} >{translate('Character')}</small>
                        <span className={`ch_name ${stylex.props(characterListStyles.name, characterListStyles.rowName, selected && characterListStyles.rowSelectedName).className ?? ''}`} title={`[Character] ${model.name}`}>{model.name}</span>
                        {model.isFav && <i className={`ch_fav_icon fa-solid fa-star ${stylex.props(characterListStyles.favoriteIcon).className ?? ''}`} role="img" aria-label={translate('Favorite')} />}
                        <small className={`ch_additional_info ch_add_placeholder ${stylex.props(characterListStyles.namePlaceholder, characterListStyles.nameLastChild).className ?? ''}`}>+++</small>
                        {model.auxFieldValue
                            ? <small className={`ch_additional_info character_version ${stylex.props(characterListStyles.additionalInfo, characterListStyles.versionVisible, characterListStyles.nameLastChild).className ?? ''}`}>{model.auxFieldValue}</small>
                            : <small className={`ch_additional_info character_version ${stylex.props(characterListStyles.additionalInfo, characterListStyles.version, characterListStyles.nameLastChild).className ?? ''}`} />}
                        {model.showAvatarUrl
                            ? <small className={`ch_additional_info ch_avatar_url ${stylex.props(characterListStyles.additionalInfo, characterListStyles.avatarUrl, characterListStyles.nameLastChild).className ?? ''}`}>{model.avatar}</small>
                            : null}
                    </div>
                    <input className="ch_fav" value={String(model.isFav)} hidden readOnly />
                    <div className={`ch_description ${stylex.props(characterListStyles.rowDescription).className ?? ''}`} title={model.description || undefined}>
                        {model.description || ''}
                    </div>
                    <div className={`tags tags_inline ${stylex.props(tagStyles.tags, tagStyles.tagsInline, characterListStyles.rowInlineTags).className ?? ''}`} title={visible.map(tag => tag.name).join('、') || undefined}>
                        {visible.map(tag => (
                            <span className={`tag ${stylex.props(tagStyles.tag, tagStyles.inlineTag, characterListStyles.rowInlineTag).className ?? ''}`} id={tag.id} key={tag.id}>
                                <span className={`tag_name ${stylex.props(tagStyles.tagName).className ?? ''}`}>{tag.name}</span>
                            </span>
                        ))}
                        {skipped > 0 ? (
                            <span className={`tag tag_placeholder ${stylex.props(tagStyles.tag, tagStyles.inlineTag, characterListStyles.rowInlineTag).className ?? ''}`}>
                                <span className="tag_name">+{skipped}</span>
                            </span>
                        ) : null}
                    </div>
                </div>
            </button>
        </div>
    );
}
