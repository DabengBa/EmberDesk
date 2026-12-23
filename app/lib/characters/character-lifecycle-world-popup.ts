import { loadWorkspacePanelsModule } from '../workspace/panels-bridge.ts';
import toastr from '../notifications.ts';
import {
    Popup,
    POPUP_TYPE,
    charSetAuxWorlds,
    charUpdatePrimaryWorld,
    getCharaFilename,
    getCurrentCharacterAuthoringMode,
    getCurrentCharacterAuthoringSource,
    getCharacterWorldDraftIdentity,
    noop,
    state,
    unshallowCharacter,
} from './character-lifecycle-context.ts';

export async function openCharacterWorldPopup() {
    const storedChid = typeof document !== 'undefined' && document
        ? document.getElementById('set_character_world')?.dataset.chid
        : undefined;
    const chid = storedChid === '-1' ? -1 : storedChid ? storedChid : undefined;
    const creating = state.menu_type === 'create';
    if (!creating && chid === undefined) {
        toastr.error('Does not have an Id for this character in world select menu.');
        return;
    }
    const draft = creating ? state.create_save : null;
    let draftIdentity: unknown;
    let character = creating ? null : state.characters[chid as string | number];
    const avatar = character?.avatar;
    const stale = () => new Error('Character changed. Close this dialog and reopen it.');
    const guard = () => {
        if (getCharacterWorldDraftIdentity?.() !== draftIdentity) throw stale();
        if (creating) {
            if (state.menu_type !== 'create' || getCurrentCharacterAuthoringMode() !== 'create' || state.create_save !== draft || getCharacterWorldDraftIdentity() !== draftIdentity) throw stale();
        } else {
            const current = state.characters[chid as string | number];
            if (state.menu_type === 'create' || String(state.this_chid) !== String(chid) || !avatar || current?.avatar !== avatar || getCurrentCharacterAuthoringSource() !== current) throw stale();
            character = current;
        }
    };
    try {
        draftIdentity = getCharacterWorldDraftIdentity?.();
        if (creating) {
            if (draftIdentity == null) throw new Error('Character draft identity is unavailable. Close this dialog and reopen it.');
        }
        guard();
        if (!creating) {
            await unshallowCharacter(String(chid));
            guard();
        }
        const fileName = creating ? '' : getCharaFilename(chid);
        const workspacePanels = await loadWorkspacePanelsModule();
        guard();
        const host = document.createElement('div');
        const existingCharLore = state.world_info.charLore?.find((entry: { name?: string }) => entry.name === fileName);
        const props = {
            characterName: (creating ? draft.name : character?.data?.name) || 'Nameless',
            primaryWorld: (creating ? draft.world : character?.data?.extensions?.world) || '',
            auxWorlds: [...(creating ? draft.extra_books ?? [] : existingCharLore?.extraBooks ?? [])],
            worldNames: [...state.world_names],
            onPrimaryChange: async (name: string) => { guard(); await charUpdatePrimaryWorld(name); guard(); },
            onAuxChange: async (names: string[]) => { guard(); charSetAuxWorlds(fileName, names); },
        };
        const popup = new Popup(host, POPUP_TYPE.TEXT, '', { allowVerticalScrolling: true });
        let cleanup: () => void = noop;
        try {
            const publish = workspacePanels.publishCharacterWorldInfoEditorProps as (host: HTMLElement, props: Record<string, unknown>, onClose: () => void) => () => void;
            cleanup = publish(host, props, () => { void popup.completeCancelled(); });
            await popup.show();
        } finally {
            cleanup();
        }
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        toastr.error(message);
    }
}
