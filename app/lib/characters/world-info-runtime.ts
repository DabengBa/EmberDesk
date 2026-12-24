import { substituteParams, name1, extension_prompt_roles, getExtensionPromptByName } from '../generation/prompt-runtime.ts';
import toastr from '../notifications.ts';
import { characters, this_chid, menu_type, create_save, getCurrentChatId } from './workspace-characters.ts';
import { openWorkspaceShellWorldInfo, world_names, importEmbeddedWorldInfo } from '../world-info/world-info.ts';
import { power_user } from '../settings/power-user.ts';
import { getCharaFilename } from '../utils/index.ts';
import { feature_settings } from '../settings/feature-settings.ts';
import { getTagKeyForEntity } from '../tags/index.ts';
import { getRegexedString, regex_placement, isScopedScriptsAllowed, allowScopedScripts } from '../regex/engine.ts';
import { registerImportConfirmPorts } from './import-confirm/shell-context.ts';
import { getTokenCountAsync } from '../tokenizers/index.ts';
import { chat_metadata } from '../../stores/chat-store.ts';
import { extension_prompts } from '../generation/shared-state-runtime.ts';
import { event_types, eventSource } from '../events.ts';
import { registerWorldInfoShellContext } from '../world-info/world-info-shell-context.ts';
import { createOrEditCharacter, getOneCharacter, select_selected_character } from './character-lifecycle-service.ts';
import { saveMetadata } from '../chat/chat-ops-service.ts';
import { getRequestHeaders } from '../request-context.ts';
import { getCharacterWorldDraftIdentity, saveCharacterDebounced, authoringCharacterOperations } from './authoring-runtime.ts';
import { saveSettings } from '../settings/runtime.ts';

export function installWorldInfoRuntime() {
    registerImportConfirmPorts({
        getWorldNames: () => world_names,
        importEmbeddedWorldInfo: (...args: any[]) => (importEmbeddedWorldInfo as (...a: any[]) => any)(...args),
        isScopedScriptsAllowed: (...args: any[]) => (isScopedScriptsAllowed as (...a: any[]) => any)(...args),
        allowScopedScripts: (...args: any[]) => (allowScopedScripts as (...a: any[]) => any)(...args),
    });
    registerWorldInfoShellContext({
        saveSettings: () => saveSettings(),
        substituteParams: (value: string) => substituteParams(value),
        getRequestHeaders: (options?: Record<string, unknown>) => getRequestHeaders(options),
        getChatMetadata: () => chat_metadata,
        getCurrentCharacterId: () => this_chid,
        getCharacterWorldDraftIdentity: () => getCharacterWorldDraftIdentity(),
        getCharacters: () => characters,
        saveCharacterDebounced: () => saveCharacterDebounced(),
        getMenuType: () => menu_type,
        eventSource,
        eventTypes: event_types,
        getExtensionPromptByName: (promptName: string, promptMap?: Record<string, unknown>) => getExtensionPromptByName(promptName, promptMap),
        saveMetadata: () => saveMetadata(),
        getCurrentChatId: () => getCurrentChatId(),
        get extensionPromptRoles() { return extension_prompt_roles; },
        getCreateSave: () => create_save,
        createOrEditCharacter: () => createOrEditCharacter(),
        getName1: () => name1,
        getOneCharacter: (avatar: string) => getOneCharacter(avatar),
        persistEmbeddedWorldLink,
        selectSelectedCharacter: (chid: number | string, options?: Record<string, unknown>) => select_selected_character(chid, options),
        getCharaFilename: (chid?: number | string, options?: Record<string, unknown>) => getCharaFilename(chid, options),
        getTagKeyForEntity: (entityId: string) => getTagKeyForEntity(entityId),
        getTokenCountAsync: (text: string, padding?: number) => getTokenCountAsync(text, padding),
        getRegexedString: (content: string, placement: number, options?: Record<string, unknown>) => getRegexedString(content, placement, options),
        regexPlacement: regex_placement,
        getExtensionContext: () => ({ extensionPrompts: extension_prompts }),
        get powerUserSettings() { return power_user; },
        get featureSettings() { return feature_settings; },
        toastr,
        showWarningToast: (message: string, title?: string) => toastr.warning(message, title),
        openWorldInfoPanel: () => openWorkspaceShellWorldInfo(),
    });
}

async function persistEmbeddedWorldLink(character: Record<string, unknown>, world: string) {
    return await authoringCharacterOperations.persistEmbeddedWorldLink(character, world);
}
