import { Stack } from '@astryxdesign/core';
import * as stylex from '@stylexjs/stylex';
import { characterListStyles, tagStyles } from '@/styles/character-contract.styles';
import { AppIcon } from '@/components/icons/AppIcon';

interface CharacterLibraryFolderRowProps {
    id: string | number;
    name: string;
    count: number;
    hiddenCount?: number;
    iconClass?: string;
    color?: string;
    color2?: string;
    isUseless?: boolean;
    onOpen?: (id: string | number) => void;
}

export function CharacterLibraryFolderRow({
    id,
    name,
    count,
    hiddenCount = 0,
    iconClass = 'fa-folder',
    color,
    color2,
    isUseless = false,
    onOpen,
}: CharacterLibraryFolderRowProps) {
    const counter = `${count} ${count !== 1 ? 'characters' : 'character'}`;
    const className = `bogus_folder_select entity_block flex-container wide100p alignitemsflexstart${isUseless ? ' useless' : ''} ${stylex.props(characterListStyles.row, characterListStyles.rowShell, isUseless && characterListStyles.uselessRow, isUseless && characterListStyles.rowHidden).className ?? ''}`;

    return (
        <button
            type="button"
            className={className}
            id={`BogusFolder${id}`}
            data-tagid={String(id)}
            {...{ tagid: String(id) }}
            onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onOpen?.(id);
            }}
            onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    event.stopPropagation();
                    onOpen?.(id);
                }
            }}
        >
            <div
                className={`avatar flex alignitemscenter textAlignCenter ${stylex.props(characterListStyles.rowAvatar, characterListStyles.avatarDiv, characterListStyles.inlineAvatar, characterListStyles.bogusFolderAvatar).className ?? ''}`}
                title={`[Folder] ${name}`}
                style={{
                    backgroundColor: color,
                    color: color2,
                }}
            >
                <AppIcon name={iconClass} size="lg" className="bogus_folder_icon" />
            </div>
            <Stack className="flex-container wide100pLess70px character_select_container" xstyle={characterListStyles.rowContent}>
                <Stack direction="horizontal" className="wide100p character_name_block" xstyle={characterListStyles.nameBlock}>
                    <span className={`ch_name ${stylex.props(characterListStyles.name, characterListStyles.rowName).className ?? ''}`} title={`[Folder] ${name}`}>{name}</span>
                    <small className={`ch_additional_info bogus_folder_counter ${stylex.props(characterListStyles.additionalInfo, characterListStyles.nameLastChild).className ?? ''}`}>{counter}</small>
                </Stack>
                <Stack as="small" direction="horizontal" className="character_name_block_sub_line bogus_folder_hidden_counter" xstyle={characterListStyles.subLine}>
                    {hiddenCount > 0 ? `${hiddenCount} hidden` : ''}
                </Stack>
                <Stack direction="horizontal" className={`bogus_folder_avatars_block avatars_inline avatars_inline_small tags tags_inline ${stylex.props(characterListStyles.rowInlineTags, tagStyles.tagsInline, characterListStyles.inlineAvatarStrip, characterListStyles.inlineAvatarSmall, characterListStyles.bogusFolderAvatarBlock).className ?? ''}`} />
            </Stack>
        </button>
    );
}
