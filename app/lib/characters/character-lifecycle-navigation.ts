import toastr from '../notifications.ts';
import { beginWorkspaceSessionScope, isWorkspaceAbortError } from '../workspace-session-scope.ts';
import { getRequestHeaders } from '../request-context.ts';
import {
    POPUP_TYPE,
    animation_duration,
    animation_easing,
    cancelTtsPlay,
    clearChat,
    closeWorkspaceChildSlotHost,
    callGenericPopup,
    emitCharacterEvent,
    getChat,
    getCharacters,
    getCharacterSource,
    checkEmbeddedWorld,
    persistMainChatMessageListScrollSnapshotBeforeClear,
    queueReactCharacterAuthoringRemount,
    renderTemplateFragment,
    saveSettingsDebounced,
    select_rm_characters,
    select_rm_create,
    setCharacterId,
    setCharacterName,
    setMenuType,
    setTemporaryChatStatus,
    setWorldInfoButtonClass,
    syncReactCharacterLibraryToolbarState,
    state,
    t,
    unshallowCharacter,
} from './character-lifecycle-context.ts';
import { setLegacyFormVersion } from './character-lifecycle-form.ts';
import { setCharacterSelectionVisibility, syncCharacterForm } from './character-lifecycle-shell-state.ts';

export function setLegacyCharacterShellVisibility(selector: string, visible: boolean) {
    const element = document.querySelector(selector);
    if (element instanceof HTMLElement) element.style.display = visible ? '' : 'none';
}

export function showWorkspaceChildSlotContent(selectedMenuId: string | null | undefined, { animate = false }: { animate?: boolean } = {}) {
    const id = String(selectedMenuId ?? '').replace('#', '');
    setLegacyCharacterShellVisibility('#result_info', false);
    setLegacyCharacterShellVisibility('#rm_button_selected_ch h2', id !== 'rm_ch_create_block');
    for (const menu of document.querySelectorAll('#right-nav-panel .right_menu')) {
        if (!(menu instanceof HTMLElement)) continue;
        const selected = id === menu.id;
        menu.style.display = selected ? (id === 'rm_characters_block' ? 'flex' : 'block') : 'none';
        if (!animate) {
            if (selected) menu.style.opacity = '1';
            continue;
        }
        menu.style.transition = selected ? `opacity ${animation_duration}ms ${animation_easing}` : 'none';
        menu.style.opacity = '0';
        if (selected) requestAnimationFrame(() => {
            if (menu.isConnected && menu.style.display !== 'none') menu.style.opacity = '1';
        });
    }
}

export function selectRightMenuWithAnimation(selectedMenuId: string | null | undefined) {
    showWorkspaceChildSlotContent(selectedMenuId, { animate: true });
}

export async function selectCharacterById(id: number | string, { switchMenu = true }: { switchMenu?: boolean } = {}) {
    if (state.characters[id] === undefined) {
        return;
    }

    if (state.isChatSaving) {
        toastr.info(t`Please wait until the chat is saved before switching characters.`, t`Your chat is still saving...`);
        return;
    }

    const isNarrowViewport = typeof window !== 'undefined' && Boolean(window.matchMedia?.('(max-width: 1000px)')?.matches);
    if (String(state.this_chid) !== String(id)) {
        if (!state.is_send_press) {
            const scope = beginWorkspaceSessionScope({ kind: 'character', id: String(id) });
            persistMainChatMessageListScrollSnapshotBeforeClear();
            await clearChat({ clearData: true });
            if (!scope.isCurrent()) return;
            setCharacterId(undefined);
            setCharacterName('');
            cancelTtsPlay();
            state.this_edit_mes_id = undefined;
            if (!isNarrowViewport) {
                state.selected_button = 'character_edit';
            }
            setCharacterId(id);
            state.chat_metadata = {};
            try {
                await getChat();
            } catch (error) {
                if (isWorkspaceAbortError(error) || !scope.isCurrent()) {
                    return;
                }
                throw error;
            }
            if (!scope.isCurrent()) return;
            if (isNarrowViewport) {
                closeWorkspaceChildSlotHost('right-nav-panel', { force: true });
            }
        }
    } else {
        if (isNarrowViewport) {
            closeWorkspaceChildSlotHost('right-nav-panel', { force: true });
            return;
        }
        if (switchMenu) {
            state.selected_button = 'character_edit';
        }
        await unshallowCharacter(state.this_chid);
        select_selected_character(state.this_chid, { switchMenu });
    }
}

export async function duplicateCharacter({ avatar = null, silent = false }: { avatar?: string | null; silent?: boolean } = {}) {
    let targetAvatar: string;
    if (avatar) {
        const character = state.characters.find((c: { avatar?: string }) => c.avatar === avatar);
        if (!character) {
            toastr.warning(t`Character not found: ${avatar}`);
            return '';
        }
        targetAvatar = avatar;
    } else {
        if (state.this_chid === undefined || !state.characters[state.this_chid]) {
            toastr.warning(t`You must first select a character to duplicate!`);
            return '';
        }
        targetAvatar = state.characters[state.this_chid].avatar;
    }

    if (!silent) {
        const confirmMessage = document.createElement('div');
        confirmMessage.append(await renderTemplateFragment('duplicateConfirm'));
        const confirm = await callGenericPopup(confirmMessage, POPUP_TYPE.CONFIRM);

        if (!confirm) {
            return '';
        }
    }

    const body = { avatar_url: targetAvatar };
    const response = await fetch('/api/characters/duplicate', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify(body),
    });

    if (!response.ok) {
        toastr.error(t`Failed to duplicate character`);
        return '';
    }

    toastr.success(t`Character Duplicated`);
    const data = await response.json();
    await emitCharacterEvent('CHARACTER_DUPLICATED', { oldAvatar: targetAvatar, newAvatar: data.path });
    await getCharacters();

    return data.path;
}

export { setCharacterSelectionVisibility } from './character-lifecycle-shell-state.ts';

export function select_selected_character(chid: number | string | undefined, { switchMenu = true }: { switchMenu?: boolean } = {}) {
    const character = chid !== undefined ? state.characters[chid] : undefined;
    if (!character) {
        if (switchMenu) {
            select_rm_characters();
        }
        return false;
    }

    setLegacyFormVersion({ avatar: character.avatar, version: character.canonical_card_version });
    setTemporaryChatStatus(false);
    if (document.getElementById('rm_print_characters_block')?.dataset.reactCharacterLibraryOwner === 'react') {
        void syncReactCharacterLibraryToolbarState();
    } else {
        document.getElementById('rm_print_characters_block')?.querySelectorAll('.character_select').forEach(row => row.classList.remove('is_active'));
        document.getElementById(`CharID${chid}`)?.classList.add('is_active');
    }

    select_rm_create({ switchMenu });
    if (switchMenu) setMenuType('character_edit');
    if (switchMenu) queueReactCharacterAuthoringRemount();
    syncCharacterForm(character);

    if (chid !== undefined) {
        document.querySelectorAll<HTMLElement>('.open_alternate_greetings').forEach(control => { control.dataset.chid = String(chid); });
    }
    const worldControl = document.getElementById('set_character_world');
    if (worldControl && chid !== undefined) worldControl.dataset.chid = String(chid);
    setWorldInfoButtonClass(chid);
    checkEmbeddedWorld(chid, { prompt: switchMenu });

    const nameContainer = document.getElementById('name_div');
    nameContainer?.classList.remove('displayBlock');
    nameContainer?.classList.add('displayNone');
    const renameButton = document.getElementById('renameCharButton');
    if (renameButton) renameButton.style.display = '';

    document.getElementById('form_create')?.setAttribute('actiontype', 'editcharacter');
    setCharacterSelectionVisibility('.form_create_bottom_buttons_block .chat_lorebook_button', true);
    const sourceAvailable = getCharacterSource(chid);
    const sourceControl = document.getElementById('character_source');
    if (!sourceAvailable) sourceControl?.setAttribute('disabled', 'disabled');
    else sourceControl?.removeAttribute('disabled');

    emitCharacterEvent('CHARACTER_EDITOR_OPENED', chid);
    saveSettingsDebounced();
}
