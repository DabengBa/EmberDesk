import { Button, CheckboxInput, Stack, Text } from '@astryxdesign/core';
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
            {selected ? <i aria-hidden="true" {...stylex.props(characterListStyles.rowSelectedCheck)} /> : null}
            {bulkMode ? (
                <Stack onClick={(event) => event.stopPropagation()}>
                    <CheckboxInput
                        size="sm"
                        className="bulk_select_checkbox"
                        label={translate('Select character for bulk edit')}
                        isLabelHidden
                        value={selected}
                        onChange={(checked, event) => {
                            event.stopPropagation();
                            onBulkToggle?.(model.id, checked);
                        }}
                    />
                </Stack>
            ) : null}
            {/* The bulk-mode checkbox must stay a sibling of this button: a
                focusable control inside a <button> is invalid HTML and gets
                flagged as nested-interactive. The button keeps the row's
                pressable semantics (aria-pressed) and its content; the
                wrapper div keeps the legacy .character_select event surface
                so clicks and key activations anywhere on the row behave the
                same as before. */}
            <Button
                type="button"
                variant="ghost"
                label={model.name}
                className="interactable"
                xstyle={libraryRefinementStyles.interactable}
                aria-pressed={selected}
                aria-current={model.isActive ? 'true' : undefined}
            >
                <Stack direction="horizontal" xstyle={libraryRefinementStyles.interactableContent}>
                    <Stack className="avatar" xstyle={[characterListStyles.rowAvatarInset, model.isActive && characterListStyles.rowAvatarActive]} {...{ title: `[Character] ${model.name}\nFile: ${model.avatar}` }}>
                        <img {...stylex.props(characterListStyles.rowAvatarImage)} src={model.avatarUrl} alt={model.name} loading="lazy" decoding="async" />
                    </Stack>
                    <Stack className="flex-container wide100pLess70px character_select_container" xstyle={[characterListStyles.rowContent, characterListStyles.rowContentGrid]}>
                        <Stack direction="horizontal" className="wide100p character_name_block" xstyle={[characterListStyles.nameBlock, characterListStyles.rowNameContainer]}>
                            <small {...stylex.props(characterListStyles.entityBadge, characterListStyles.characterTypeBadge)}>{translate('Character')}</small>
                            <Text as="span" className="ch_name" xstyle={[characterListStyles.name, characterListStyles.rowName, selected && characterListStyles.rowSelectedName]} {...{ title: `[Character] ${model.name}` }}>{model.name}</Text>
                            {model.isFav && (
                                <Text as="span" type="inherit" xstyle={characterListStyles.favoriteIcon} {...{ title: translate('Favorite') }}>
                                    <AppIcon name="star" size="sm" />
                                </Text>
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
                        <Text as="div" className="ch_description" xstyle={characterListStyles.rowDescription} {...{ title: model.description || undefined }}>
                            {model.description || ''}
                        </Text>
                        <Stack direction="horizontal" className="tags tags_inline" xstyle={[tagStyles.tags, tagStyles.tagsInline, characterListStyles.rowInlineTags]} {...{ title: visible.map(tag => tag.name).join('、') || undefined }}>
                            {visible.map(tag => (
                                <Stack as="span" direction="horizontal" className="tag" xstyle={[tagStyles.tag, tagStyles.inlineTag, characterListStyles.rowInlineTag]} id={tag.id} key={tag.id}>
                                    <Text as="span" className="tag_name" xstyle={tagStyles.tagName}>{tag.name}</Text>
                                </Stack>
                            ))}
                            {skipped > 0 ? (
                                <Stack as="span" direction="horizontal" className="tag tag_placeholder" xstyle={[tagStyles.tag, tagStyles.inlineTag, characterListStyles.rowInlineTag]}>
                                    <Text as="span" type="inherit" className="tag_name" xstyle={tagStyles.tagName}>+{skipped}</Text>
                                </Stack>
                            ) : null}
                        </Stack>
                    </Stack>
                </Stack>
            </Button>
        </Stack>
    );
}
