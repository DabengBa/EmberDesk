import { substituteParams, name1, extension_prompt_roles, getExtensionPromptByName } from '/react/login/workspace/prompt-runtime.js';
import toastr from '/scripts/notifications.js';
import { characters, this_chid, menu_type, create_save, getCurrentChatId } from '/react/login/workspace/characters.js';
import { openWorkspaceShellWorldInfo } from '/scripts/world-info.js';
import { power_user } from '/scripts/power-user.js';
import { getCharaFilename } from '/scripts/utils.js';
import { feature_settings } from '/scripts/feature-settings.js';
import { getTagKeyForEntity } from '/scripts/tags.js';
import { getRegexedString, regex_placement } from '/scripts/extensions/regex/engine.js';
import { getTokenCountAsync } from '/scripts/tokenizers.js';
import { chat_metadata } from '/react/login/workspace/chat-state.js';
import { getContext } from '/scripts/st-context.js';
import { event_types, eventSource } from '/scripts/events.js';
import { registerWorldInfoShellContext } from '/scripts/world-info-shell-context.js';
import { createOrEditCharacter, getOneCharacter, select_selected_character } from '/scripts/character-lifecycle-service.js';
import { saveMetadata } from '/scripts/chat-ops-service.js';
import { getRequestHeaders } from '/scripts/request-context.js';
import { getCharacterWorldDraftIdentity, saveCharacterDebounced, authoringCharacterOperations } from './authoring-runtime.js';
import { saveSettings } from '../settings/runtime.js';

export function installWorldInfoRuntime() {
    registerWorldInfoShellContext({
        saveSettings: () => saveSettings(),
        substituteParams: (value) => substituteParams(value),
        getRequestHeaders: (options) => getRequestHeaders(options),
        getChatMetadata: () => chat_metadata,
        getCurrentCharacterId: () => this_chid,
        getCharacterWorldDraftIdentity: () => getCharacterWorldDraftIdentity(),
        getCharacters: () => characters,
        saveCharacterDebounced: () => saveCharacterDebounced(),
        getMenuType: () => menu_type,
        eventSource,
        eventTypes: event_types,
        getExtensionPromptByName: (promptName, promptMap) => getExtensionPromptByName(promptName, promptMap),
        saveMetadata: () => saveMetadata(),
        getCurrentChatId: () => getCurrentChatId(),
        get extensionPromptRoles() { return extension_prompt_roles; },
        getCreateSave: () => create_save,
        createOrEditCharacter: () => createOrEditCharacter(),
        getName1: () => name1,
        getOneCharacter: (avatar) => getOneCharacter(avatar),
        persistEmbeddedWorldLink,
        selectSelectedCharacter: (chid, options) => select_selected_character(chid, options),
        getCharaFilename: (chid, options) => getCharaFilename(chid, options),
        getTagKeyForEntity: (entityId) => getTagKeyForEntity(entityId),
        getTokenCountAsync: (text, padding) => getTokenCountAsync(text, padding),
        getRegexedString: (content, placement, options) => getRegexedString(content, placement, options),
        regexPlacement: regex_placement,
        getExtensionContext: () => getContext(),
        get powerUserSettings() { return power_user; },
        get featureSettings() { return feature_settings; },
        toastr,
        showWarningToast: (message, title) => toastr.warning(message, title),
        openWorldInfoPanel: () => openWorkspaceShellWorldInfo(),
    });
}

async function persistEmbeddedWorldLink(character, world) {
    return await authoringCharacterOperations.persistEmbeddedWorldLink(character, world);
}
