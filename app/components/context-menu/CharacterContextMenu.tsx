import { Button, Stack } from '@astryxdesign/core';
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
            <Stack as="li" xstyle={characterOverlayStyles.contextMenuRow}><Button variant="ghost" id="character_context_menu_favorite" xstyle={characterOverlayStyles.contextMenuButton} label={useTranslated('Favorite')} /></Stack>
            <Stack as="li" xstyle={characterOverlayStyles.contextMenuRow}><Button variant="ghost" id="character_context_menu_tag" xstyle={characterOverlayStyles.contextMenuButton} label={useTranslated('Tag')} /></Stack>
            <Stack as="li" xstyle={characterOverlayStyles.contextMenuRow}><Button variant="ghost" id="character_context_menu_duplicate" xstyle={characterOverlayStyles.contextMenuButton} label={useTranslated('Duplicate')} /></Stack>
            <Stack as="li" xstyle={characterOverlayStyles.contextMenuRow}><Button variant="ghost" id="character_context_menu_delete" xstyle={[characterOverlayStyles.contextMenuButton, characterOverlayStyles.contextMenuDelete]} label={useTranslated('Delete')} /></Stack>
        </Stack>
    );
}
