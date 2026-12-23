import { createWorkspaceShellPanelResult, getInstalledWorkspaceDrawerService, workspaceChildSlotHostIds } from '../workspace-drawer-domain.ts';
import {
    clearDraftCharacterTags,
    publishCharacterAuthoring,
    queueReactCharacterAuthoringRemount,
    resetCharacterSearch,
    select_rm_characters,
    select_rm_create,
    setMenuType,
    state,
} from './character-lifecycle-context.ts';
import { select_selected_character, showWorkspaceChildSlotContent } from './character-lifecycle-navigation.ts';

async function openCharacterDrawer() {
    const drawer = getInstalledWorkspaceDrawerService();
    if (!drawer) throw new Error('Workspace drawer service is not installed');
    await drawer.open(workspaceChildSlotHostIds.characterLibrary);
}

export async function openWorkspaceShellCharacterLibrary() {
    await openCharacterDrawer();
    if (state.menu_type !== 'characters') {
        state.selected_button = 'characters';
        setMenuType('characters');
        showWorkspaceChildSlotContent('rm_characters_block');
    }
    return createWorkspaceShellPanelResult('characterLibrary', true);
}

export async function openWorkspaceShellCharacterAuthoring() {
    await openCharacterDrawer();
    const hasSelectedCharacter = state.this_chid !== undefined && state.characters[state.this_chid];
    state.selected_button = hasSelectedCharacter ? 'character_edit' : 'create';
    setMenuType(state.selected_button);
    if (hasSelectedCharacter) {
        select_selected_character(state.this_chid, { switchMenu: false });
    } else {
        select_rm_create({ switchMenu: false });
    }
    showWorkspaceChildSlotContent('rm_ch_create_block');
    return createWorkspaceShellPanelResult('characterAuthoring', await publishCharacterAuthoring());
}

export function runCharacterNavigation(action: string) {
    if (action === 'create') {
        state.selected_button = 'create';
        select_rm_create();
        queueReactCharacterAuthoringRemount();
        if (typeof document !== 'undefined' && document) {
            for (const heading of document.getElementById('rm_button_selected_ch')?.querySelectorAll(':scope > h2') ?? []) {
                heading.textContent = '';
            }
        }
        clearDraftCharacterTags();
        return;
    }

    if (action === 'current' && state.this_chid !== undefined && state.characters[state.this_chid]) {
        state.selected_button = 'character_edit';
        select_selected_character(state.this_chid);
    } else {
        state.selected_button = 'characters';
        select_rm_characters();
    }
    if (action === 'current') {
        resetCharacterSearch?.();
        const searchInput = typeof document !== 'undefined' && document
            ? document.getElementById(['character', 'search', 'bar'].join('_'))
            : null;
        if (searchInput && (typeof HTMLInputElement === 'function' ? searchInput instanceof HTMLInputElement : 'value' in searchInput)) {
            const input = searchInput as unknown as { value: string };
            if (input.value !== '') {
                input.value = '';
                searchInput.dispatchEvent(new Event('input', { bubbles: true }));
            }
        }
        state.accountStorage.setItem('SelectedNavTab', 'rm_button_selected_ch');
    } else if (action === 'characters') {
        state.accountStorage.setItem('SelectedNavTab', 'rm_button_characters');
    }
}
