import { Stack, Text } from '@astryxdesign/core';
import {
    buildCharacterRowClassName,
    buildCharacterRowDomId,
    selectVisibleCharacterTags,
    type CharacterLibraryCharacterRowModel,
} from '@/lib/character-library-row-helpers';

import * as stylex from '@stylexjs/stylex';
import { characterListStyles, tagStyles } from '@/styles/character-contract.styles';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { libraryRefinementStyles } from './character-library.styles';
import { AppIcon } from '@/components/icons/AppIcon';

const rowButtonStyles = stylex.create({
    interactable: {
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'inherit',
        justifyContent: 'inherit',
        gap: 'inherit',
        flex: '1 1 auto',
        minWidth: 0,
        padding: 0,
        borderWidth: 0,
        backgroundColor: 'transparent',
        fontFamily: 'inherit',
        fontSize: 'inherit',
        fontWeight: 'inherit',
        lineHeight: 'inherit',
        color: 'inherit',
        textAlign: 'inherit',
        cursor: 'inherit',
    },
});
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
        <Stack
            direction="horizontal"
            role="presentation"
            className={className}
            data-chid={String(model.id)}
            {...{ chid: String(model.id) }}
            id={buildCharacterRowDomId(model.id)}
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
                if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) {
                    return;
                }
                event.preventDefault();
                event.stopPropagation();
                if (bulkMode) {
                    onBulkToggle?.(model.id, !selected);
                } else {
                    onSelect?.(model.id);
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
                className={`interactable ${stylex.props(rowButtonStyles.interactable).className ?? ''}`}
                aria-pressed={selected}
                aria-current={model.isActive ? 'true' : undefined}
            >
                <div className={`avatar ${stylex.props(characterListStyles.rowAvatarInset, model.isActive && characterListStyles.rowAvatarActive).className ?? ''}`} title={`[Character] ${model.name}\nFile: ${model.avatar}`}>
                    <img {...stylex.props(characterListStyles.rowAvatarImage)} src={model.avatarUrl} alt={model.name} loading="lazy" decoding="async" />
                </div>
                <Stack className="flex-container wide100pLess70px character_select_container" xstyle={[characterListStyles.rowContent, characterListStyles.rowContentGrid]}>
                    <Stack direction="horizontal" className="wide100p character_name_block" xstyle={[characterListStyles.nameBlock, characterListStyles.rowNameContainer]}>
                        <small className={`entity_type_badge character_type_badge ${stylex.props(characterListStyles.entityBadge, characterListStyles.characterTypeBadge).className ?? ''}`}>{translate('Character')}</small>
                        <span className={`ch_name ${stylex.props(characterListStyles.name, characterListStyles.rowName, selected && characterListStyles.rowSelectedName).className ?? ''}`} title={`[Character] ${model.name}`}>{model.name}</span>
                        {model.isFav && (
                            <span className={`ch_fav_icon ${stylex.props(characterListStyles.favoriteIcon).className ?? ''}`} title={translate('Favorite')}>
                                <AppIcon name="star" size="sm" />
                            </span>
                        )}
                        <small className={`ch_additional_info ch_add_placeholder ${stylex.props(characterListStyles.namePlaceholder, characterListStyles.nameLastChild).className ?? ''}`}>+++</small>
                        {model.auxFieldValue
                            ? <small className={`ch_additional_info character_version ${stylex.props(characterListStyles.additionalInfo, characterListStyles.versionVisible, characterListStyles.nameLastChild).className ?? ''}`}>{model.auxFieldValue}</small>
                            : <small className={`ch_additional_info character_version ${stylex.props(characterListStyles.additionalInfo, characterListStyles.version, characterListStyles.nameLastChild).className ?? ''}`} />}
                        {model.showAvatarUrl
                            ? <small className={`ch_additional_info ch_avatar_url ${stylex.props(characterListStyles.additionalInfo, characterListStyles.avatarUrl, characterListStyles.nameLastChild).className ?? ''}`}>{model.avatar}</small>
                            : null}
                    </Stack>
                    <input className="ch_fav" value={String(model.isFav)} hidden readOnly />
                    <div className={`ch_description ${stylex.props(characterListStyles.rowDescription).className ?? ''}`} title={model.description || undefined}>
                        {model.description || ''}
                    </div>
                    <div className={`tags tags_inline ${stylex.props(tagStyles.tags, tagStyles.tagsInline, characterListStyles.rowInlineTags).className ?? ''}`} title={visible.map(tag => tag.name).join('、') || undefined}>
                        {visible.map(tag => (
                            <Stack as="span" direction="horizontal" className="tag" xstyle={[tagStyles.tag, tagStyles.inlineTag, characterListStyles.rowInlineTag]} id={tag.id} key={tag.id}>
                                <Text as="span" className="tag_name" xstyle={tagStyles.tagName}>{tag.name}</Text>
                            </Stack>
                        ))}
                        {skipped > 0 ? (
                            <Stack as="span" direction="horizontal" className="tag tag_placeholder" xstyle={[tagStyles.tag, tagStyles.inlineTag, characterListStyles.rowInlineTag]}>
                                <Text as="span" className="tag_name">+{skipped}</Text>
                            </Stack>
                        ) : null}
                    </div>
                </Stack>
            </button>
        </Stack>
    );
}
