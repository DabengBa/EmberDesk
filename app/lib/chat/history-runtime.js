import { name1 } from '/react/login/workspace/prompt-runtime.js';
import toastr from '/scripts/notifications.js';
import { closeOptionsMenu } from '/react/login/workspace/options-menu-state.js';
import { openChatMemory, closeChatMemory, openWireLog, closeWireLog } from '/react/login/workspace/auxiliary-panels.js';
import { is_send_press } from '/react/login/workspace/generation-compat.js';
import { characters, this_chid, getThumbnailUrl, getCurrentChatId } from '/react/login/workspace/characters.js';
import * as chatDomain from '/scripts/chat-domain.js';
import { projectHistoryChats, restoreChatRecoveryDraft } from '/react/login/workspace/chat.js';
import { backToMainChat } from '/scripts/chat-branch.js';
import { debounce, sortMoments, timestampToMoment, download, flashHighlight } from '/scripts/utils.js';
import { debounce_timeout } from '/scripts/constants.js';
import { feature_settings } from '/scripts/feature-settings.js';
import { openFileAttachmentPicker } from '/scripts/chats.js';
import { getCurrentUserHandle } from '/scripts/user.js';
import { fixToastrForDialogs } from '/scripts/popup.js';
import { renderTemplateAsync, renderTemplateFragment } from '/scripts/templates.js';
import { getContext } from '/scripts/st-context.js';
import { event_types, eventSource } from '/scripts/events.js';
import { createChatHistoryCommands } from '/scripts/chat-history-commands.js';
import { animation_duration } from '/react/login/workspace/motion.js';
import { installWorkspaceInteractionCommands, runHistoryRowCommand as dispatchHistoryRowCommand } from '/scripts/workspace-interaction-commands.js';
import { createChatBackupRestore } from '/scripts/chat-backups.js';
import { createDetachedCharacterChat, fetchChatHistory, getChatSessionVersion, openCharacterChat, saveChatConditional, suspendCurrentChatSaveForDelete } from '/scripts/chat-ops-service.js';
import { getRequestHeaders } from '/scripts/request-context.js';
import {
    chatRecovery,
    deleteHistoryChatConditional,
    delChat,
    importCharacterChat,
    doNewChat,
    renameChat,
    closeCurrentChat,
    newAssistantChat,
} from './session-runtime.js';
import { canRegenerateLastReply, regenerateLastReply, continueLastReply } from '../generation/runtime.js';
import { openMessageDelete } from '../../components/main-chat/main-chat-runtime.js';
import { buildWorkspaceRoutePath } from '../../stores/workspace-session-store';

const chatHistoryOperations = chatDomain.createHistoryOperations({
    getCharacterState: () => ({ characters, thisChid: this_chid }),
    getRequestHeaders: (...args) => getRequestHeaders(...args),
    getThumbnailUrl: (...args) => getThumbnailUrl(...args),
});

const { getHistoryPanelRuntime } = chatDomain;

const pastChatsPresenter = chatDomain.createPastChatsPresenter({
    notifyError: message => toastr.error(message),
    getCurrentChatDetails: chatHistoryOperations.getCurrentChatDetails,
    getSelectChatListBridge: getHistoryPanelRuntime,
    debounce: (...args) => debounce(...args),
    refreshChatBackupsBrowser: () => window.dispatchEvent(new Event('emberdesk:chat-backups-refresh')),
    getSelectChatPresentation: () => getHistoryPanelRuntime().presentation(),
});

export function installHistoryCommands() {
    // Resolve the live session ports after the workspace modules have loaded.
    const { runHistoryRowCommand, runOptionsMenuCommand } = createChatHistoryCommands({
        openHistory: () => getHistoryPanelRuntime().presentation()?.open(),
        closeHistory: () => getHistoryPanelRuntime().presentation()?.close(),
        closeOptionsMenu,
        getTarget: () => ({ avatar: characters[this_chid]?.avatar, chat: getCurrentChatId(), session: getChatSessionVersion(), account: getCurrentUserHandle() }),
        hasCharacter: () => this_chid !== undefined,
        isSending: () => Boolean(is_send_press),
        getAnimationDuration: () => animation_duration,
        getUserName: () => name1,
        delChat, openCharacterChat, renameChat, saveChatConditional, suspendCurrentChatSaveForDelete, displayPastChats,
        renderTemplateAsync, renderTemplateFragment, doNewChat, continueLastReply, canRegenerateLastReply,
        createNewChatPath: async () => {
            const target = await createDetachedCharacterChat();
            return target ? buildWorkspaceRoutePath(target) : null;
        },
        openMessageDelete, regenerateLastReply, closeCurrentChat, newAssistantChat,
        openChatMemoryPanel, openWireLogPanel, backToMainChat, openFileAttachmentPicker, importCharacterChat,
    });
    installWorkspaceInteractionCommands({ runHistoryRowCommand, runOptionsMenuCommand });
}

export function installChatMemoryEvents() {
    eventSource.on(event_types.CHAT_CHANGED, closeChatMemoryPanel);
    eventSource.on(event_types.CHAT_CHANGED, () => void checkRubyOffer());
    document.addEventListener('emberdesk:ruby-open', () => void checkRubyOffer(true));
}

let rubyCheck = 0;
async function checkRubyOffer(manual = false) {
    const character = characters[this_chid];
    const chat = getCurrentChatId();
    const generation = ++rubyCheck;
    document.dispatchEvent(new CustomEvent('emberdesk:ruby-close'));
    if (!manual) document.dispatchEvent(new CustomEvent('emberdesk:ruby-status', { detail: { available: false } }));
    if (!character?.avatar || !chat) return;
    const locator = { avatar_url: character.avatar, file_name: chat.replace(/\.jsonl$/, '') };
    try {
        const response = await fetch('/api/chats/ruby', { method: 'POST', headers: getRequestHeaders(), body: JSON.stringify({ ...locator, action: 'status' }) });
        if (!response.ok) throw new Error((await response.json()).error || `HTTP ${response.status}`);
        const view = await response.json();
        if (generation !== rubyCheck) return;
        document.dispatchEvent(new CustomEvent('emberdesk:ruby-status', { detail: view }));
        if (view.available && (manual || !view.decided)) {
            document.dispatchEvent(new CustomEvent('emberdesk:ruby-show', { detail: { locator, view } }));
        } else if (manual && !view.available) toastr.info('当前聊天没有剧情分析配置。');
    } catch (error) {
        if (manual && generation === rubyCheck) toastr.error(String(error), '剧情分析（Ruby）');
    }
}

/**
 * Fetches the contents of character chat files.
 *
 * The group argument remains for extension compatibility, but retired group
 * callers must not issue requests to the retired endpoint.
 */
export async function getChatsFromFiles(data, isGroupChat) {
    return chatHistoryOperations.getChatsFromFiles(data, isGroupChat, characters[this_chid] ? this_chid : undefined);
}

const selectChatSearchCommand = (...args) => pastChatsPresenter.getSelectChatSearchCommand()(...args);

export async function displayPastChats(hightlightNames = []) {
    return pastChatsPresenter.displayPastChats(hightlightNames);
}

async function openChatMemoryPanel() {
    await openChatMemory({
        ...getContext().chatMemory,
        close: () => closeChatMemoryPanel(),
        onDraftDiscarded: () => toastr.warning('会话已切换或面板已关闭，未应用的设置草稿已丢弃，未写入其他会话。', '对话记忆'),
    });
}

function closeChatMemoryPanel() {
    closeChatMemory();
}

/**
 * Runtime bridge for the wire log overlay. The panel only needs the chat the
 * workspace is currently showing (so the viewer defaults to that session's
 * records) and a way to close itself.
 * @returns {object} Bridge object for the wire log panel
 */
function getWireLogPanelBridge() {
    return {
        getChatId: () => getCurrentChatId() ?? null,
        onConfigChange: ({ enabled, captureBody, maxFileBytes, retentionDays, redact }) => {
            feature_settings.wire_log = { enabled, captureBody, maxFileBytes, retentionDays, redact };
        },
        close: () => closeWireLogPanel(),
    };
}

async function openWireLogPanel() {
    await openWireLog(getWireLogPanelBridge());
}

function closeWireLogPanel() {
    closeWireLog();
}

export function installChatHistoryRuntime() {
    chatDomain.installHistoryPanelRuntime({
        load: async query => projectHistoryChats(
            await fetchChatHistory(query),
            (a, b) => sortMoments(timestampToMoment(a), timestampToMoment(b)),
            value => timestampToMoment(value).format('YYYY/MM/DD HH:mm'),
        ),
        command: dispatchHistoryRowCommand,
        save: () => saveChatConditional(),
        search: selectChatSearchCommand,
        highlight: row => flashHighlight(row, debounce_timeout.extended),
        afterClose() {
            fixToastrForDialogs();
            document.getElementById('options_button')?.focus();
        },
    }, {
        recovery: chatDomain.createHistoryRecoveryOperations({
            getAccount: getCurrentUserHandle,
            getSelectedIdentity: () => characters[this_chid],
            getDrafts: () => chatRecovery.drafts,
            getConditionalDelete: () => chatRecovery.conditionalDelete,
            delChat,
            deleteHistoryChatConditional,
            restoreDraft: (draft, account, send) => restoreChatRecoveryDraft(chatRecovery.drafts, account, draft.id, send),
            fetch,
            getRequestHeaders,
            writeDraftDownload: (fileName, content) => download(content, fileName, 'application/json'),
        }),
        restoreChatBackup: createChatBackupRestore({ importCharacterChat, displayPastChats }),
    });
}

export {
    chatHistoryOperations,
    pastChatsPresenter,
};
