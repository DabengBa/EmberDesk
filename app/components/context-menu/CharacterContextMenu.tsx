import * as stylex from '@stylexjs/stylex';
import { characterOverlayStyles } from '@/styles/character-contract.styles';
import { useTranslated } from '../../lib/i18n/index.ts';
/**
 * Character context menu markup (React-owned inside #character_context_menu).
 * The shell keeps its hidden class and is positioned by BulkEditOverlay;
 * menu item buttons are bound by CharacterContextMenu's constructor.
 */
export function CharacterContextMenu() {
    return (
        <ul className={stylex.props(characterOverlayStyles.contextMenuList).className}>
            <li className={stylex.props(characterOverlayStyles.contextMenuRow).className}><button id="character_context_menu_favorite" className={stylex.props(characterOverlayStyles.contextMenuButton).className}>{useTranslated('Favorite')}</button></li>
            <li className={stylex.props(characterOverlayStyles.contextMenuRow).className}><button id="character_context_menu_tag" className={stylex.props(characterOverlayStyles.contextMenuButton).className}>{useTranslated('Tag')}</button></li>
            <li className={stylex.props(characterOverlayStyles.contextMenuRow).className}><button id="character_context_menu_duplicate" className={stylex.props(characterOverlayStyles.contextMenuButton).className}>{useTranslated('Duplicate')}</button></li>
            <li className={stylex.props(characterOverlayStyles.contextMenuRow).className}><button id="character_context_menu_delete" className={`${stylex.props(characterOverlayStyles.contextMenuButton, characterOverlayStyles.contextMenuDelete).className ?? ''}`}>{useTranslated('Delete')}</button></li>
        </ul>
    );
}
