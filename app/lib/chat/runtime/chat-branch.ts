import toastr from '../../notifications.ts';
import {
    setOptionsMenuBranchVisibility as setOptionsMenuBranchVisibilityOwner,
} from '../../../components/options-menu/options-menu-state.ts';
import { chat, chat_metadata } from '../../../stores/chat-store.ts';
import { characters, this_chid, getCurrentChatId } from '../../characters/workspace-characters.ts';
import { getRequestHeaders } from '../../request-context.ts';
import { getUniqueName } from '../../utils/index.ts';
import { CHAT_MEMORY_METADATA_KEY, filterMemoryForBranch, getChatMemoryMetadata } from '../memory/chat-memory-core.ts';
import { getChatSessionVersion, saveChat, openCharacterChatLegacy as openCharacterChat } from '../chat-ops-service.ts';

const branchNameToken = 'Checkpoint #';

const setOptionsMenuBranchVisibility = (show: boolean): boolean => setOptionsMenuBranchVisibilityOwner(show);

/**
 * Gets the names of existing chats for the current character.
 */
async function getExistingChatNames(): Promise<string[]> {
    if (this_chid === undefined) {
        return [];
    }

    const character = characters[Number(this_chid)];
    if (!character) {
        return [];
    }

    const response = await fetch('/api/characters/chats', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ avatar_url: character.avatar, simple: true }),
    });

    if (response.ok) {
        const data: Record<string, { file_name: string }> = await response.json();
        const chats = Object.values(data).map(x => x.file_name.replace('.jsonl', ''));
        return [...chats];
    }

    return [];
}

function getMainChatName(): string | null {
    if (chat_metadata) {
        if (chat_metadata.main_chat) {
            return chat_metadata.main_chat;
        } else if (this_chid !== undefined && characters[Number(this_chid)]?.chat && characters[Number(this_chid)].chat.includes(branchNameToken)) {
            const tokenIndex = characters[Number(this_chid)].chat.lastIndexOf(branchNameToken);
            chat_metadata.main_chat = characters[Number(this_chid)].chat.substring(0, tokenIndex).trim();
            return chat_metadata.main_chat;
        }
    }
    return null;
}

const branchButtonDisplays = new WeakMap<HTMLElement, string>();

/**
 * Toggles the "Back to parent chat" option based on whether the current chat is a branch.
 */
export function showBranchChatButtons(): void {
    let show = false;
    try {
        show = Boolean(chat_metadata.main_chat);
        // React projects the state; only update the DOM when it is unavailable.
        if (setOptionsMenuBranchVisibility(show)) {
            return;
        }
    } catch {
        show = false;
    }
    const button = document.getElementById('option_back_to_main');
    if (!button) return;
    if (!show) {
        if (button.style.display !== 'none') branchButtonDisplays.set(button, button.style.display);
        button.style.display = 'none';
        return;
    }
    if (button.style.display === 'none') button.style.display = branchButtonDisplays.get(button) ?? '';
    if (getComputedStyle(button).display === 'none') {
        const probe = document.createElement(button.tagName);
        document.body.appendChild(probe);
        button.style.display = getComputedStyle(probe).display === 'none' ? 'block' : getComputedStyle(probe).display;
        probe.remove();
    }
}

// Export is used by Timelines extension. Do not remove.
export async function createBranch(mesId: number): Promise<string | undefined> {
    if (!chat.length) {
        toastr.warning('The chat is empty.', 'Branch creation failed');
        return;
    }

    if (mesId < 0 || mesId >= chat.length) {
        toastr.warning('Invalid message ID.', 'Branch creation failed');
        return;
    }

    const sourceChat = chat;
    const sourceCharacter = this_chid !== undefined ? characters[Number(this_chid)] : undefined;
    const sourceAvatar = sourceCharacter?.avatar;
    const sourceName = sourceCharacter?.chat;
    const sourceSession = getChatSessionVersion();
    const isCurrent = (): boolean => {
        const current = this_chid !== undefined ? characters[Number(this_chid)] : undefined;
        return getChatSessionVersion() === sourceSession && chat === sourceChat
            && current?.avatar === sourceAvatar && current?.chat === sourceName;
    };
    const lastMes = chat[mesId];
    const mainChatName = getCurrentChatId() ?? '';
    const newMetadata: Record<string, any> = { main_chat: mainChatName };
    // Carry over only the memory entries whose covered messages survive into
    // the branch snapshot — orphaned summaries must not leak across chats.
    const branchMemory = filterMemoryForBranch(getChatMemoryMetadata(chat_metadata), chat, Number(mesId));
    if (branchMemory) {
        newMetadata[CHAT_MEMORY_METADATA_KEY] = branchMemory;
    }

    function buildBranchName(name: string, i: number): string {
        // Strip off existing suffixes, then build new name
        let cleanName = name.replace(/ - Branch #\d+$/, '');
        // Strip off legacy old name prefix too
        cleanName = cleanName.replace(/^Branch #\d+ - /, '');
        return `${cleanName} - Branch #${i}`;
    }
    const existingChats = await getExistingChatNames();
    if (!isCurrent()) return;
    const name = getUniqueName(mainChatName, (x: string) => existingChats.includes(x), { nameBuilder: buildBranchName });
    if (!name) {
        console.error('Could not generate a unique branch name.');
        toastr.error('Could not generate a unique branch name.', 'Branch creation failed');
        return;
    }

    const branchChatSnapshot = structuredClone(chat.slice(0, Number(mesId) + 1));

    if (await saveChat({ chatName: name, withMetadata: newMetadata, mesId, chatData: branchChatSnapshot } as any) !== true || !isCurrent()) return;
    // append to branches list if it exists
    // otherwise create it
    if (typeof lastMes.extra !== 'object' || lastMes.extra === null) {
        lastMes.extra = {};
    }
    if (!Array.isArray(lastMes.extra.branches)) {
        lastMes.extra.branches = [];
    }
    lastMes.extra.branches.push(name);
    return name;
}

export async function backToMainChat(): Promise<string | null> {
    const mainChatName = getMainChatName();
    const allChats = await getExistingChatNames();

    if (mainChatName && allChats.includes(mainChatName)) {
        await openCharacterChat(mainChatName);
        return mainChatName;
    }

    return null;
}

/**
 * Creates a new branch from the message with the given ID
 */
export async function branchChat(mesId: number): Promise<string | null> {
    if (this_chid === undefined) {
        toastr.info('No character selected.', 'Create Branch');
        return null;
    }

    const fileName = await createBranch(mesId);
    if (!fileName) {
        return null;
    }

    await openCharacterChat(fileName);

    return fileName;
}

export function initBranchUI(): void {
    document.addEventListener('click', async event => {
        const rawTarget = event.target as Node | null;
        const target = (rawTarget?.nodeType === 3 ? rawTarget.parentElement : rawTarget) as Element | null;
        const button = target?.closest?.('.mes_create_branch');
        if (!button) return;
        const mesId = button.closest('.mes')?.getAttribute('mesid');
        if (mesId != null) {
            await branchChat(Number(mesId));
        }
    });
}
