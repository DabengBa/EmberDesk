import { Stack } from '@astryxdesign/core';
import * as stylex from '@stylexjs/stylex';
import { characterListStyles } from '@/styles/character-contract.styles';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { AppIcon } from '@/components/icons/AppIcon';

interface EmptyBlockProps {
    text: string;
    message: string;
    showClearFilters?: boolean;
    onClearFilters?: () => void;
}

export function CharacterLibraryEmptyBlock({
    text,
    message,
    showClearFilters = false,
    onClearFilters,
}: EmptyBlockProps) {
    useTranslated('');
    return (
        <Stack className="character_list_empty empty_block flex-container flexFlowColumn alignItemsCenter justifyCenter gap10p" xstyle={characterListStyles.rowEmpty}>
            <Stack className="empty_block_text">{text}</Stack>
            <Stack className="empty_block_message" xstyle={characterListStyles.rowEmptyMessage}>{message}</Stack>
            {showClearFilters ? (
                <button type="button" className={`menu_button clear_character_filters ${stylex.props(characterListStyles.clearFilters).className ?? ''}`}  onClick={onClearFilters}>{translate('Clear filters')}</button>
            ) : null}
        </Stack>
    );
}


export function CharacterLibraryBackBlock({ onBack }: { onBack?: () => void }) {
    return (
        <button
            type="button"
            className="bogus_folder_select bogus_folder_select_back flex-container wide100p alignitemsflexstart"
            id="BogusFolderBack"
            {...{ tagid: 'back' }}
            onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onBack?.();
            }}
            onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    event.stopPropagation();
                    onBack?.();
                }
            }}
        >
            <Stack direction="horizontal" className="avatar flex alignitemscenter textAlignCenter" xstyle={[characterListStyles.inlineAvatar, characterListStyles.bogusFolderAvatar]}>
                <AppIcon name="arrow-left" size="lg" className="bogus_folder_icon" />
            </Stack>
            <Stack direction="horizontal" className="bogus_folder_back_placeholder flex alignitemscenter textAlignCenter" xstyle={characterListStyles.backPlaceholder}>
                Back
            </Stack>
        </button>
    );
}
