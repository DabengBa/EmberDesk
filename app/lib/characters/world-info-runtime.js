import { substituteParams, name1, extension_prompt_roles, getExtensionPromptByName } from '../generation/prompt-runtime.js';
import toastr from '../../compat/workspace-notifications.js';
import { characters, this_chid, menu_type, create_save, getCurrentChatId } from '/react/login/workspace/characters.js';
import { openWorkspaceShellWorldInfo, world_names, importEmbeddedWorldInfo } from '../world-info/world-info.js';
import { power_user } from '../settings/power-user.js';
import { getCharaFilename } from '../utils/index.ts';
import { feature_settings } from '../settings/feature-settings.js';
import { getTagKeyForEntity } from '../tags/index.js';
import { getRegexedString, regex_placement, isScopedScriptsAllowed, allowScopedScripts } from '../regex/engine.js';
import { registerImportConfirmPorts } from './import-confirm/shell-context.js';
import { getTokenCountAsync } from '../tokenizers/index.ts';
import { chat_metadata } from '/react/login/workspace/chat-state.js';
import { extension_prompts } from '../generation/shared-state-runtime.ts';
import { event_types, eventSource } from '../events.ts';
import { registerWorldInfoShellContext } from '../world-info/world-info-shell-context.js';
import { createOrEditCharacter, getOneCharacter, select_selected_character } from './character-lifecycle-service.js';
import { saveMetadata } from '../chat/chat-ops-service.js';
import { getRequestHeaders } from '../request-context.ts';
import { getCharacterWorldDraftIdentity, saveCharacterDebounced, authoringCharacterOperations } from './authoring-runtime.js';
import { saveSettings } from '../settings/runtime.js';

export function installWorldInfoRuntime() {
    registerImportConfirmPorts({
        getWorldNames: () => world_names,
        importEmbeddedWorldInfo: (...args) => importEmbeddedWorldInfo(...args),
        isScopedScriptsAllowed: (...args) => isScopedScriptsAllowed(...args),
        allowScopedScripts: (...args) => allowScopedScripts(...args),
    });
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
        getExtensionContext: () => ({ extensionPrompts: extension_prompts }),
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
