import { name1 } from '../generation/prompt-runtime.ts';
import toastr from '../notifications.ts';
import { closeOptionsMenu } from '../../components/options-menu/options-menu-state.ts';
import { openChatMemory, closeChatMemory, openWireLog, closeWireLog } from '../workspace/auxiliary-panels.ts';
import { is_send_press } from '../generation/facade.ts';
import { characters, this_chid, getThumbnailUrl, getCurrentChatId } from '../characters/workspace-characters.ts';
import * as chatDomain from './index.ts';
import { projectHistoryChats, restoreChatRecoveryDraft } from './index.ts';
import { backToMainChat } from './runtime/chat-branch.ts';
import { debounce, sortMoments, timestampToMoment, download, flashHighlight } from '../utils/index.ts';
import { debounce_timeout } from '../constants.ts';
import { feature_settings } from '../settings/feature-settings.ts';
import { openFileAttachmentPicker } from './runtime/chats.ts';
import { getCurrentUserHandle } from '../user.ts';
import { fixToastrForDialogs } from '../dialogs/popup.ts';
import { renderTemplateAsync, renderTemplateFragment } from '../templates.ts';
import {
    getChatMemoryView,
    regenerateChatMemoryTurn,
    retryChatMemoryTurn,
    runImmediateMemoryConsolidation,
    setChatMemoryPinned,
    subscribeChatMemory,
    updateChatMemorySettings,
} from './memory/chat-memory-service.ts';
import { event_types, eventSource } from '../events.ts';
import { createChatHistoryCommands } from './runtime/chat-history-commands.ts';
import { animation_duration } from '../workspace-motion.ts';
import { installWorkspaceInteractionCommands, runHistoryRowCommand as dispatchHistoryRowCommand } from '../workspace/interaction-commands.ts';
import { createChatBackupRestore } from './runtime/chat-backups.ts';
import { createDetachedCharacterChat, fetchChatHistory, getChatSessionVersion, openCharacterChat, saveChatConditional, suspendCurrentChatSaveForDelete } from './chat-ops-service.ts';
import { getRequestHeaders } from '../request-context.ts';
import {
    chatRecovery,
    deleteHistoryChatConditional,
    delChat,
    importCharacterChat,
    doNewChat,
    renameChat,
    closeCurrentChat,
    newAssistantChat,
} from './session-runtime.ts';
import { canRegenerateLastReply, regenerateLastReply, continueLastReply } from '../generation/runtime.ts';
import { openMessageDelete } from '../../components/main-chat/main-chat-runtime.ts';
import { buildWorkspaceRoutePath } from '../../stores/workspace-session-store';
import type { WireLogConfig } from '../../components/wire-log/types';

function getSelectedCharacter() {
    return this_chid !== undefined ? characters[Number(this_chid)] : undefined;
}

const chatHistoryOperations = chatDomain.createHistoryOperations({
    getCharacterState: () => ({ characters, thisChid: this_chid }),
    getRequestHeaders: (...args: Parameters<typeof getRequestHeaders>) => getRequestHeaders(...args),
    getThumbnailUrl: (...args: Parameters<typeof getThumbnailUrl>) => getThumbnailUrl(...args),
});

const { getHistoryPanelRuntime } = chatDomain;

const pastChatsPresenter = chatDomain.createPastChatsPresenter({
    notifyError: (message: string) => toastr.error(message),
    getCurrentChatDetails: chatHistoryOperations.getCurrentChatDetails,
    getSelectChatListBridge: getHistoryPanelRuntime,
    debounce: (...args: Parameters<typeof debounce>) => debounce(...args),
    refreshChatBackupsBrowser: () => {
        if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('emberdesk:chat-backups-refresh'));
        }
    },
    getSelectChatPresentation: () => getHistoryPanelRuntime().presentation(),
});

export function installHistoryCommands() {
    // Resolve the live session ports after the workspace modules have loaded.
    const { runHistoryRowCommand, runOptionsMenuCommand } = createChatHistoryCommands({
        openHistory: () => getHistoryPanelRuntime().presentation()?.open?.(),
        closeHistory: () => getHistoryPanelRuntime().presentation()?.close(),
        closeOptionsMenu,
        getTarget: () => ({
            avatar: getSelectedCharacter()?.avatar,
            chat: getCurrentChatId(),
            session: getChatSessionVersion(),
            account: getCurrentUserHandle(),
        }),
        hasCharacter: () => this_chid !== undefined,
        isSending: () => Boolean(is_send_press),
        getAnimationDuration: () => animation_duration,
        getUserName: () => name1,
        delChat,
        openCharacterChat,
        renameChat: async (oldName: string, newName: string) => Boolean(await renameChat(oldName, newName)),
        saveChatConditional,
        suspendCurrentChatSaveForDelete,
        displayPastChats,
        renderTemplateAsync: async (name: string) => (await renderTemplateAsync(name)) ?? '',
        renderTemplateFragment,
        doNewChat,
        continueLastReply,
        canRegenerateLastReply,
        createNewChatPath: async () => {
            const target = await createDetachedCharacterChat();
            return target ? buildWorkspaceRoutePath(target) : null;
        },
        openMessageDelete, regenerateLastReply, closeCurrentChat, newAssistantChat,
        openChatMemoryPanel, openWireLogPanel, backToMainChat, openFileAttachmentPicker, importCharacterChat,
    });
    installWorkspaceInteractionCommands({
        runHistoryRowCommand: (command, ...args) => runHistoryRowCommand(String(command), ...args),
        runOptionsMenuCommand,
    });
}

export function installChatMemoryEvents() {
    eventSource.on(event_types.CHAT_CHANGED, closeChatMemoryPanel);
    eventSource.on(event_types.CHAT_CHANGED, () => void checkRubyPanel());
    if (typeof document !== 'undefined' && document) {
        document.addEventListener('emberdesk:ruby-open', () => void checkRubyPanel(true));
    }
}

let rubyCheck = 0;
async function checkRubyPanel(manual = false) {
    const character = getSelectedCharacter();
    const chat = getCurrentChatId();
    const generation = ++rubyCheck;
    if (typeof document !== 'undefined' && document) {
        document.dispatchEvent(new CustomEvent('emberdesk:ruby-close'));
        if (!manual) document.dispatchEvent(new CustomEvent('emberdesk:ruby-status', { detail: { available: false } }));
    }
    if (!character?.avatar || !chat) return;
    const locator = { avatar_url: character.avatar, file_name: chat.replace(/\.jsonl$/, '') };
    try {
        const response = await fetch('/api/chats/ruby', { method: 'POST', headers: getRequestHeaders(), body: JSON.stringify({ ...locator, action: 'status' }) });
        if (!response.ok) {
            const payload = await response.json() as { error?: string };
            throw new Error(payload.error || `HTTP ${response.status}`);
        }
        const view = await response.json() as { available?: boolean };
        if (generation !== rubyCheck) return;
        if (typeof document !== 'undefined' && document) {
            document.dispatchEvent(new CustomEvent('emberdesk:ruby-status', { detail: view }));
            if (view.available && manual) {
                document.dispatchEvent(new CustomEvent('emberdesk:ruby-show', { detail: { locator, view } }));
            } else if (manual && !view.available) toastr.info('当前聊天没有剧情分析配置。');
        }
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
export async function getChatsFromFiles(data: Parameters<typeof chatHistoryOperations.getChatsFromFiles>[0], isGroupChat?: boolean) {
    return chatHistoryOperations.getChatsFromFiles(data, isGroupChat, getSelectedCharacter() ? this_chid : undefined);
}

const selectChatSearchCommand = (...args: Parameters<ReturnType<typeof pastChatsPresenter.getSelectChatSearchCommand>>) =>
    pastChatsPresenter.getSelectChatSearchCommand()(...args);

export async function displayPastChats(hightlightNames: string[] = []) {
    return pastChatsPresenter.displayPastChats(hightlightNames);
}

async function openChatMemoryPanel() {
    const normalizeRole = (role: string): 'system' | 'user' | 'assistant' =>
        (role === 'user' || role === 'assistant' ? role : 'system');
    await openChatMemory({
        getView: () => {
            const view = getChatMemoryView();
            if (!view) return null;
            return {
                ...view,
                history: view.history.map(item => ({
                    ...item,
                    turnKey: item.turnKey ?? undefined,
                    error: item.error ?? undefined,
                })),
                turns: view.turns.map(turn => ({
                    ...turn,
                    key: turn.key ?? '',
                    summary: turn.summary ? { ...turn.summary, text: turn.summary.text ?? '' } : null,
                })),
                settings: { ...view.settings, role: normalizeRole(view.settings.role) },
                globalSettings: { ...view.globalSettings, role: normalizeRole(view.globalSettings.role) },
            };
        },
        subscribe: subscribeChatMemory,
        updateSettings: async overrides => await updateChatMemorySettings(overrides),
        regenerate: regenerateChatMemoryTurn,
        retry: retryChatMemoryTurn,
        setPinned: setChatMemoryPinned,
        runImmediateConsolidation: runImmediateMemoryConsolidation,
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
 */
function getWireLogPanelBridge() {
    return {
        getChatId: () => getCurrentChatId() ?? null,
        onConfigChange: ({ enabled, captureBody, maxFileBytes, retentionDays, redact }: WireLogConfig) => {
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
        load: async (query: string) => projectHistoryChats(
            await fetchChatHistory(query),
            (a, b) => sortMoments(timestampToMoment(a), timestampToMoment(b)),
            value => timestampToMoment(value).format('YYYY/MM/DD HH:mm'),
        ),
        command: dispatchHistoryRowCommand,
        save: () => saveChatConditional(),
        search: selectChatSearchCommand,
        highlight: (row: HTMLElement) => flashHighlight(row, debounce_timeout.extended),
        afterClose() {
            fixToastrForDialogs();
            if (typeof document !== 'undefined' && document) {
                document.getElementById('options_button')?.focus();
            }
        },
    }, {
        recovery: chatDomain.createHistoryRecoveryOperations({
            getAccount: getCurrentUserHandle,
            getSelectedIdentity: () => getSelectedCharacter(),
            getDrafts: () => chatRecovery.drafts,
            getConditionalDelete: () => chatRecovery.conditionalDelete,
            delChat,
            deleteHistoryChatConditional,
            restoreDraft: async (draft, account, send) => {
                if (!chatRecovery.drafts) throw new Error('Chat recovery drafts unavailable');
                return restoreChatRecoveryDraft(chatRecovery.drafts, account, draft.id, send);
            },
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
