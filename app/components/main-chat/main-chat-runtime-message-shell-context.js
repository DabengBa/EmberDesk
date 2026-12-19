import { registerMessageShellContext } from '../../lib/chat/message-shell-context.ts';
import { substituteParams, name1, getStoppingStrings, converter } from '../../lib/generation/prompt-runtime.js';
import { characters, this_chid, name2, default_user_avatar, getThumbnailUrl } from '/react/login/workspace/characters.js';
import moment from 'moment';
import DOMPurify from 'dompurify';
import SVGInject from '@iconfu/svg-inject';
import { hljs } from '../../lib/hljs.ts';
import { getMessageTimeStamp } from '../../lib/dom/RossAscends-mods.js';
import { collapseNewlines, power_user } from '../../lib/settings/power-user.js';
import { main_api } from '../../compat/workspace-settings.ts';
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
import { AudioPlayer } from '../../lib/audio/audio-player.js';
import {
    itemizedPrompts,
    getGeneratingApi,
    getGeneratingModel,
} from '../../lib/generation/runtime.js';
import { saveChatDebounced } from '../../lib/chat/chat-ops-service.js';
import { updateEditArrowClasses } from '/react/login/workspace/generation-service.js';
import {
    chat,
    chat_metadata,
} from '/react/login/workspace/chat-state.js';

export function installMainChatRuntimeMessageShellContext(deps) {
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
        saveChatDebounced: (...args) => saveChatDebounced(...args),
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
            set mesForShowdownParse(value) { setMesForShowdownParse(value); },
            get name1() { return name1; },
            get name2() { return name2; },
            get systemUserName() { return systemUserName; },
            get system_avatar() { return system_avatar; },
            get this_chid() { return this_chid; },
            get itemizedPrompts() { return itemizedPrompts; },
            get power_user() { return power_user; },
            get PromptReasoning() { return PromptReasoning; },
            get DOMPurify() { return DOMPurify; },
            get SVGInject() { return SVGInject; },
            get hljs() { return hljs; },
            get moment() { return moment; },
            get AudioPlayer() { return AudioPlayer; },
            get regex_placement() { return regex_placement; },
        },
        getRegexedString: (...args) => getRegexedString(...args),
        t: (strings, ...values) => t(strings, ...values),
        applyCharacterTagsToMessageDivs: (...args) => applyCharacterTagsToMessageDivs(...args),
        canUseNegativeLookbehind: (...args) => canUseNegativeLookbehind(...args),
        collapseNewlines: (...args) => collapseNewlines(...args),
        copyText: (...args) => copyText(...args),
        decodeStyleTags: (...args) => decodeStyleTags(...args),
        delay: (...args) => delay(...args),
        encodeStyleTags: (...args) => encodeStyleTags(...args),
        normalizeStyleTagsForMarkdown: (...args) => normalizeStyleTagsForMarkdown(...args),
        escapeHtml: (...args) => escapeHtml(...args),
        escapeRegex: (...args) => escapeRegex(...args),
        getGeneratingApi: (...args) => getGeneratingApi(...args),
        getGeneratingModel: (...args) => getGeneratingModel(...args),
        getMessageTimeStamp: (...args) => getMessageTimeStamp(...args),
        getStoppingStrings: (...args) => getStoppingStrings(...args),
        getThumbnailUrl: (...args) => getThumbnailUrl(...args),
        getTokenCountAsync: (...args) => getTokenCountAsync(...args),
        humanFileSize: (...args) => humanFileSize(...args),
        isDataURL: (...args) => isDataURL(...args),
        mountReactMainChatMessageListPanel: (...args) => mountMessageList(...args),
        onlyUnique: (...args) => onlyUnique(...args),
        saveBase64AsFile: (...args) => saveBase64AsFile(...args),
        saveImageToMessage: (...args) => saveImageToMessage(...args),
        scheduleMainChatMessageListPanelRefresh: (...args) => scheduleRefresh(...args),
        substituteParams: (...args) => substituteParams(...args),
        timestampToMoment: (...args) => timestampToMoment(...args),
        trimToEndSentence: (...args) => trimToEndSentence(...args),
        updateEditArrowClasses: (...args) => updateEditArrowClasses(...args),
        updateReasoningUI: (...args) => updateReasoningUI(...args),
    });
}
