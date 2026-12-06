import * as stylex from '@stylexjs/stylex';
import { characterListStyles } from '@/styles/character-contract.styles';
import { t, translate, useTranslated } from '../../compat/i18n.js';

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
        <div className={`character_list_empty empty_block flex-container flexFlowColumn alignItemsCenter justifyCenter gap10p ${stylex.props(characterListStyles.rowEmpty).className ?? ''}`}>
            <div className="empty_block_text">{text}</div>
            <div className={`empty_block_message ${stylex.props(characterListStyles.rowEmptyMessage).className ?? ''}`}>{message}</div>
            {showClearFilters ? (
                <button type="button" className={`menu_button clear_character_filters ${stylex.props(characterListStyles.clearFilters).className ?? ''}`}  onClick={onClearFilters}>{translate('Clear filters')}</button>
            ) : null}
        </div>
    );
}

export function CharacterLibraryHiddenBlock({ hiddenCount }: { hiddenCount: number }) {
    const text = hiddenCount > 1
        ? t`${hiddenCount} characters hidden.`
        : t`${hiddenCount} character hidden.`;
    return (
        <div className={`character_list_hidden hidden_block ${stylex.props(characterListStyles.rowHiddenText).className ?? ''}`}>
            {text}
        </div>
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
            <div className={`avatar flex alignitemscenter textAlignCenter ${stylex.props(characterListStyles.inlineAvatar, characterListStyles.bogusFolderAvatar).className ?? ''}`}>
                <i className="bogus_folder_icon fa-solid fa-xl fa-right-from-bracket fa-flip-horizontal" />
            </div>
            <div className={`bogus_folder_back_placeholder flex alignitemscenter textAlignCenter ${stylex.props(characterListStyles.backPlaceholder).className ?? ''}`}>
                Back
            </div>
        </button>
    );
}
