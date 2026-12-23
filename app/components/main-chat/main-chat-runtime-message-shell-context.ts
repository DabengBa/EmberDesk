import { registerMessageShellContext } from '../../lib/chat/message-shell-context.ts';
import { substituteParams, name1, getStoppingStrings, converter } from '../../lib/generation/prompt-runtime.js';
import { characters, this_chid, name2, default_user_avatar, getThumbnailUrl } from '../../lib/characters/workspace-characters.ts';
import DOMPurify from 'dompurify';
import { hljs } from '../../lib/hljs.ts';
import { getMessageTimeStamp } from '../../lib/dom/RossAscends-mods.js';
import { collapseNewlines, power_user } from '../../lib/settings/power-user.js';
import { main_api } from '../../lib/settings/workspace-settings.ts';
import {
    delay,
    trimToEndSentence,
    timestampToMoment,
    isDataURL,
    escapeRegex,
    onlyUnique,
    humanFileSize,
    copyText,
    escapeHtml,
    saveBase64AsFile,
    canUseNegativeLookbehind,
} from '../../lib/utils/index.ts';
import { default_avatar, systemUserName, system_avatar } from '../../lib/constants.ts';
import { applyCharacterTagsToMessageDivs } from '../../lib/tags/index.js';
import { getRegexedString, regex_placement } from '../../lib/regex/engine.js';
import { t } from '../../lib/i18n/runtime.ts';
import { getTokenCountAsync } from '../../lib/tokenizers/index.ts';
import { decodeStyleTags, encodeStyleTags, normalizeStyleTagsForMarkdown } from '../../lib/chat/style-tags.ts';
import { PromptReasoning, updateReasoningUI } from '../../lib/chat/reasoning/reasoning.js';
import { AudioPlayer } from '../../lib/audio/audio-player.ts';
import {
    itemizedPrompts,
    getGeneratingApi,
    getGeneratingModel,
} from '../../lib/generation/runtime.js';
import { saveChatDebounced } from '../../lib/chat/chat-ops-service.js';
import { updateEditArrowClasses } from '../../lib/generation/service.ts';
import {
    chat,
    chat_metadata,
} from '../../stores/chat-store.ts';

export interface MainChatRuntimeMessageShellContextDeps {
    getChatMessageCommands: () => unknown;
    addOneMessage: (...args: unknown[]) => unknown;
    getChatElement: () => HTMLElement | null;
    getGenerationStarted: () => unknown;
    getMesForShowdownParse: () => unknown;
    setMesForShowdownParse: (value: unknown) => void;
    mountMessageList: (...args: unknown[]) => unknown;
    scheduleRefresh: (...args: unknown[]) => unknown;
    saveImageToMessage: (...args: unknown[]) => unknown;
}

export function installMainChatRuntimeMessageShellContext(deps: MainChatRuntimeMessageShellContextDeps) {
    const {
        getChatMessageCommands,
        addOneMessage,
        getChatElement,
        getGenerationStarted,
        getMesForShowdownParse,
        setMesForShowdownParse,
        mountMessageList,
        scheduleRefresh,
        saveImageToMessage,
    } = deps;
    registerMessageShellContext({
        getChatMessageCommands,
        addOneMessage,
        saveChatDebounced: (...args: unknown[]) => (saveChatDebounced as (...a: unknown[]) => unknown)(...args),
        state: {
            get chat() { return chat; },
            get chat_metadata() { return chat_metadata; },
            get characters() { return characters; },
            get chatElement() { return getChatElement(); },
            get converter() { return converter; },
            get default_avatar() { return default_avatar; },
            get default_user_avatar() { return default_user_avatar; },
            get generation_started() { return getGenerationStarted(); },
            get main_api() { return main_api; },
            get mesForShowdownParse() { return getMesForShowdownParse(); },
            set mesForShowdownParse(value: unknown) { setMesForShowdownParse(value); },
            get name1() { return name1; },
            get name2() { return name2; },
            get systemUserName() { return systemUserName; },
            get system_avatar() { return system_avatar; },
            get this_chid() { return this_chid; },
            get itemizedPrompts(): unknown[] { return itemizedPrompts as unknown[]; },
            get power_user() { return power_user; },
            get PromptReasoning() { return PromptReasoning; },
            get DOMPurify() { return DOMPurify; },
            get hljs() { return hljs; },
            get AudioPlayer() { return AudioPlayer; },
            get regex_placement() { return regex_placement; },
        },
        getRegexedString: (...args: Parameters<typeof getRegexedString>) => getRegexedString(...args),
        t: (strings: TemplateStringsArray, ...values: unknown[]) => t(strings, ...values),
        applyCharacterTagsToMessageDivs: (...args: unknown[]) => (applyCharacterTagsToMessageDivs as (...a: unknown[]) => unknown)(...args),
        canUseNegativeLookbehind: () => canUseNegativeLookbehind(),
        collapseNewlines: (...args: Parameters<typeof collapseNewlines>) => collapseNewlines(...args),
        copyText: (...args: Parameters<typeof copyText>) => copyText(...args),
        decodeStyleTags: (...args: Parameters<typeof decodeStyleTags>) => decodeStyleTags(...args),
        delay: (...args: Parameters<typeof delay>) => delay(...args),
        encodeStyleTags: (...args: Parameters<typeof encodeStyleTags>) => encodeStyleTags(...args),
        normalizeStyleTagsForMarkdown: (...args: Parameters<typeof normalizeStyleTagsForMarkdown>) => normalizeStyleTagsForMarkdown(...args),
        escapeHtml: (...args: Parameters<typeof escapeHtml>) => escapeHtml(...args),
        escapeRegex: (...args: Parameters<typeof escapeRegex>) => escapeRegex(...args),
        getGeneratingApi: () => getGeneratingApi(),
        getGeneratingModel: (...args: unknown[]) => (getGeneratingModel as (...a: unknown[]) => unknown)(...args),
        getMessageTimeStamp: (...args: unknown[]) => (getMessageTimeStamp as (...a: unknown[]) => unknown)(...args),
        getStoppingStrings: (...args: unknown[]) => (getStoppingStrings as (...a: unknown[]) => unknown)(...args),
        getThumbnailUrl: (...args: Parameters<typeof getThumbnailUrl>) => getThumbnailUrl(...args),
        getTokenCountAsync: (...args: Parameters<typeof getTokenCountAsync>) => getTokenCountAsync(...args),
        humanFileSize: (...args: Parameters<typeof humanFileSize>) => humanFileSize(...args),
        isDataURL: (...args: Parameters<typeof isDataURL>) => isDataURL(...args),
        mountReactMainChatMessageListPanel: (...args: unknown[]) => mountMessageList(...args),
        onlyUnique: (...args: Parameters<typeof onlyUnique>) => onlyUnique(...args),
        saveBase64AsFile: (...args: Parameters<typeof saveBase64AsFile>) => saveBase64AsFile(...args),
        saveImageToMessage: (...args: unknown[]) => saveImageToMessage(...args),
        scheduleMainChatMessageListPanelRefresh: (...args: unknown[]) => scheduleRefresh(...args),
        substituteParams: (...args: Parameters<typeof substituteParams>) => substituteParams(...args),
        timestampToMoment: (...args: Parameters<typeof timestampToMoment>) => timestampToMoment(...args),
        trimToEndSentence: (...args: Parameters<typeof trimToEndSentence>) => trimToEndSentence(...args),
        updateEditArrowClasses: (...args: Parameters<typeof updateEditArrowClasses>) => updateEditArrowClasses(...args),
        updateReasoningUI: (...args: Parameters<typeof updateReasoningUI>) => updateReasoningUI(...args),
    });
}
