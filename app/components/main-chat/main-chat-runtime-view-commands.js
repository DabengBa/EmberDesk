import * as chatDomain from '../../lib/chat/index.js';
import { getInstalledWorkspaceDrawerService } from '/react/login/workspace/drawer-domain.js';
import { installMainChatPresentationRefresh } from '/react/login/workspace/main-chat.js';
import { getWorkspaceBulkDeleteController } from '/react/login/workspace/dialogue.js';
import { extractMessageBias } from '/react/login/workspace/prompt-runtime.js';
import { getRegexedString, regex_placement } from '/scripts/extensions/regex/engine.js';
import { removeMacros } from '../../lib/generation/runtime.js';
import { chat, chat_metadata, editedMessageId as this_edit_mes_id } from '/react/login/workspace/chat-state.js';
import { saveChatConditional } from '../../lib/chat/chat-ops-service.js';

export function createMainChatRuntimeViewCommands(deps) {
    const {
        getChatElement,
        getChatMessageCommands,
        getMainChatMessageUiState,
        mountMessageList,
        scrollChatToBottom,
        closeMessageEditor,
        isGenerating,
        substituteParams,
        translate,
    } = deps;

    const messageEditDeleteCommands = chatDomain.createMessageEditDeleteCommands({
        getChat: () => chat,
        regexPlacement: regex_placement,
        regexEdit: (text, placement, options) => getRegexedString(text, placement, options),
        extractMessageBias,
        substitute: text => substituteParams(text),
        removeMacros: (...args) => removeMacros(...args),
        closeMessageEditor: (...args) => closeMessageEditor(...args),
        isGenerating,
        getBulkDeleteController: getWorkspaceBulkDeleteController,
        translate: (strings, ...values) => translate(strings, ...values),
        getMetadata: () => chat_metadata,
    });

    const chatViewState = {
        get this_edit_mes_id() { return this_edit_mes_id; },
        get mainChatMessageUiState() { return getMainChatMessageUiState(); },
    };

    let chatViewCommands;
    function getChatViewCommands() {
        chatViewCommands ??= chatDomain.createChatViewCommands({
            document,
            getChatElement,
            getFirstDisplayedMessageId: () => getChatViewCommands().getFirstDisplayedMessageId(),
            updateEditArrowClasses: (...args) => deps.updateEditArrowClasses(...args),
            getChatMessageCommands,
            state: chatViewState,
            saveChatConditional: (...args) => saveChatConditional(...args),
        });
        return chatViewCommands;
    }

    const messageOperations = chatDomain.createMessageOperations({
        mountReactMainChatMessageListPanel: (...args) => mountMessageList(...args),
        scrollChatToBottom: (...args) => scrollChatToBottom(...args),
    });

    const workspaceDrawerService = getInstalledWorkspaceDrawerService();

    function closeWorkspaceChildSlotHost(hostId, { force = false } = {}) {
        return workspaceDrawerService.close(hostId, { force });
    }

    function installMainChatPresentation() {
        installMainChatPresentationRefresh(mountMessageList);
    }

    function getWorkspaceReactFeatures() {
        return {
            reactPages: {
                settings: true,
            },
            reactPanels: {
                mainChatMessageList: true,
                worldInfo: true,
                characterAuthoring: true,
            },
        };
    }

    return {
        messageEditDeleteCommands,
        getChatViewCommands,
        messageOperations,
        closeWorkspaceChildSlotHost,
        installMainChatPresentation,
        getWorkspaceReactFeatures,
    };
}
