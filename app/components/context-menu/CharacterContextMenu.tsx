import { Stack } from '@astryxdesign/core';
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
        <Stack as="ul" xstyle={characterOverlayStyles.contextMenuList}>
            <Stack as="li" xstyle={characterOverlayStyles.contextMenuRow}><button id="character_context_menu_favorite" className={stylex.props(characterOverlayStyles.contextMenuButton).className}>{useTranslated('Favorite')}</button></Stack>
            <Stack as="li" xstyle={characterOverlayStyles.contextMenuRow}><button id="character_context_menu_tag" className={stylex.props(characterOverlayStyles.contextMenuButton).className}>{useTranslated('Tag')}</button></Stack>
            <Stack as="li" xstyle={characterOverlayStyles.contextMenuRow}><button id="character_context_menu_duplicate" className={stylex.props(characterOverlayStyles.contextMenuButton).className}>{useTranslated('Duplicate')}</button></Stack>
            <Stack as="li" xstyle={characterOverlayStyles.contextMenuRow}><button id="character_context_menu_delete" className={`${stylex.props(characterOverlayStyles.contextMenuButton, characterOverlayStyles.contextMenuDelete).className ?? ''}`}>{useTranslated('Delete')}</button></Stack>
        </Stack>
    );
}
