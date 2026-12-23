import * as chatDomain from '../../lib/chat/index.js';
import { getInstalledWorkspaceDrawerService } from '../../lib/workspace-drawer-domain.ts';
import { installMainChatPresentationRefresh } from '../../lib/chat/main-chat-store.ts';
import { getWorkspaceBulkDeleteController } from '../../lib/chat/dialogue-store.ts';
import { extractMessageBias } from '../../lib/generation/prompt-runtime.js';
import { getRegexedString, regex_placement } from '../../lib/regex/engine.ts';
import { removeMacros } from '../../lib/generation/runtime.js';
import { chat, chat_metadata, editedMessageId as this_edit_mes_id } from '../../stores/chat-store.ts';
import { saveChatConditional } from '../../lib/chat/chat-ops-service.js';

export interface MainChatRuntimeViewCommandsDeps {
    getChatElement: () => HTMLElement | null;
    getChatMessageCommands: () => unknown;
    getMainChatMessageUiState: () => Map<string, Record<string, unknown>>;
    mountMessageList: (...args: unknown[]) => void | Promise<unknown>;
    scrollChatToBottom: (...args: unknown[]) => unknown;
    closeMessageEditor: (what?: 'message' | 'reasoning' | 'all') => unknown;
    isGenerating: () => boolean;
    substituteParams: (...args: unknown[]) => string;
    translate: (strings: TemplateStringsArray, ...values: unknown[]) => string;
    updateEditArrowClasses: (...args: unknown[]) => unknown;
}

export function createMainChatRuntimeViewCommands(deps: MainChatRuntimeViewCommandsDeps) {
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
        regexEdit: (text: string, placement: number, options?: Record<string, unknown>) => getRegexedString(text, placement, options),
        extractMessageBias,
        substitute: (text: string) => substituteParams(text),
        removeMacros: (...args: unknown[]) => (removeMacros as (...a: unknown[]) => unknown)(...args),
        closeMessageEditor: (...args: unknown[]) => closeMessageEditor(args[0] as 'message' | 'reasoning' | 'all' | undefined),
        isGenerating,
        getBulkDeleteController: getWorkspaceBulkDeleteController,
        translate: (strings: TemplateStringsArray, ...values: unknown[]) => translate(strings, ...values),
        getMetadata: () => chat_metadata,
    });

    const chatViewState = {
        get this_edit_mes_id() { return this_edit_mes_id; },
        get mainChatMessageUiState() { return getMainChatMessageUiState(); },
    };

    let chatViewCommands: ReturnType<typeof chatDomain.createChatViewCommands> | undefined;
    function getChatViewCommands() {
        chatViewCommands ??= chatDomain.createChatViewCommands({
            document,
            getChatElement,
            getFirstDisplayedMessageId: () => getChatViewCommands().getFirstDisplayedMessageId(),
            updateEditArrowClasses: (...args: unknown[]) => deps.updateEditArrowClasses(...args),
            getChatMessageCommands,
            state: chatViewState,
            saveChatConditional: (...args: unknown[]) => (saveChatConditional as (...a: unknown[]) => unknown)(...args),
        });
        return chatViewCommands;
    }

    const messageOperations = chatDomain.createMessageOperations({
        mountReactMainChatMessageListPanel: (...args: unknown[]) => mountMessageList(...args),
        scrollChatToBottom: (...args: unknown[]) => scrollChatToBottom(...args),
    });

    function closeWorkspaceChildSlotHost(hostId: string, { force = false }: { force?: boolean } = {}) {
        return getInstalledWorkspaceDrawerService()?.close(hostId, { force });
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
