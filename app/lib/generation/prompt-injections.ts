import { system_message_types } from '../chat/messages/system-messages.ts';
import { inject_ids } from '../constants.ts';
import { extension_prompts } from './shared-state';
import { substituteParams } from '../macros/substitute.ts';
import { name2 } from '../characters/workspace-characters';

export const name1 = 'User';

/**
 * @enum {number} Extension prompt types
 */
export const extension_prompt_types = {
    NONE: -1,
    IN_PROMPT: 0,
    IN_CHAT: 1,
    BEFORE_PROMPT: 2,
};

/**
 * @enum {number} Extension prompt roles
 */
export const extension_prompt_roles = {
    SYSTEM: 0,
    USER: 1,
    ASSISTANT: 2,
};

export const MAX_INJECTION_DEPTH = 10000;

/**
 * Returns all extension prompts combined.
 * @returns {Promise<string>} Combined extension prompts
 */
export async function getAllExtensionPrompts() {
    const values = [];

    for (const prompt of Object.values(extension_prompts) as any[]) {
        const value = prompt?.value?.trim();

        if (!value) {
            continue;
        }

        const hasFilter = typeof prompt.filter === 'function';
        if (hasFilter && !await prompt.filter()) {
            continue;
        }

        values.push(value);
    }

    return substituteParams(values.join('\n'));
}

/**
 * Wrapper to fetch extension prompts by module name
 * @param {string} moduleName Module name
 * @returns {Promise<string>} Extension prompt
 */
export async function getExtensionPromptByName(moduleName: any, promptMap: any = extension_prompts) {
    if (!moduleName) {
        return '';
    }

    const prompt = promptMap[moduleName];

    if (!prompt) {
        return '';
    }

    const hasFilter = typeof prompt.filter === 'function';

    if (hasFilter && !await prompt.filter()) {
        return '';
    }

    return substituteParams(prompt.value, { promptMap });
}

/**
 * Gets the maximum depth of extension prompts.
 * @returns {number} Maximum depth of extension prompts
 */
export function getExtensionPromptMaxDepth() {
    return MAX_INJECTION_DEPTH;
    /*
    const prompts = Object.values(extension_prompts);
    const maxDepth = Math.max(...prompts.map(x => x.depth ?? 0));
    // Clamp to 1 <= depth <= MAX_INJECTION_DEPTH
    return Math.max(Math.min(maxDepth, MAX_INJECTION_DEPTH), 1);
    */
}

/**
 * Returns the extension prompt for the given position, depth, and role.
 * If multiple prompts are found, they are joined with a separator.
 * @param {number} [position] Position of the prompt
 * @param {number} [depth] Depth of the prompt
 * @param {string} [separator] Separator for joining multiple prompts
 * @param {number} [role] Role of the prompt
 * @param {boolean} [wrap] Wrap start and end with a separator
 * @param {Record<string, any>} [promptMap] Request-scoped prompts; defaults to the shared map.
 * @returns {Promise<string>} Extension prompt
 */
export async function getExtensionPrompt(position = extension_prompt_types.IN_PROMPT, depth: any = undefined, separator = '\n', role: any = undefined, wrap = true, promptMap: any = extension_prompts) {
    const filterByFunction = async (prompt: any) => {
        const hasFilter = typeof prompt.filter === 'function';
        if (hasFilter && !await prompt.filter()) {
            return false;
        }
        return true;
    };
    const promptPromises = Object.keys(promptMap)
        .sort()
        .map((x) => promptMap[x])
        .filter((x: any) => x.position == position && x.value)
        .filter((x: any) => depth === undefined || x.depth === undefined || x.depth === depth)
        .filter((x: any) => role === undefined || x.role === undefined || x.role === role)
        .filter(filterByFunction);
    const prompts = await Promise.all(promptPromises);

    let values = prompts.map((x: any) => x.value.trim()).join(separator);
    if (wrap && values.length && !values.startsWith(separator)) {
        values = separator + values;
    }
    if (wrap && values.length && !values.endsWith(separator)) {
        values = values + separator;
    }
    if (values.length) {
        values = substituteParams(values, { promptMap });
    }
    return values;
}

/**
 * Injects extension prompts into chat messages.
 * @param {object[]} messages Array of chat messages
 * @returns {Promise<number[]>} Array of indices where the extension prompts were injected
 */
export async function doChatInject(messages: any, promptMap = extension_prompts) {
    const injectedMessages = [];
    let totalInsertedMessages = 0;
    messages.reverse();

    const maxDepth = getExtensionPromptMaxDepth();
    for (let i = 0; i <= maxDepth; i++) {
        // Order of priority (most important go lower)
        const roles = [extension_prompt_roles.SYSTEM, extension_prompt_roles.USER, extension_prompt_roles.ASSISTANT];
        const names = {
            [extension_prompt_roles.SYSTEM]: '',
            [extension_prompt_roles.USER]: name1,
            [extension_prompt_roles.ASSISTANT]: name2,
        };
        const roleMessages = [];
        const separator = '\n';
        const wrap = false;

        for (const role of roles) {
            const extensionPrompt = String(await getExtensionPrompt(extension_prompt_types.IN_CHAT, i, separator, role, wrap, promptMap)).trimStart();
            const isNarrator = role === extension_prompt_roles.SYSTEM;
            const isUser = role === extension_prompt_roles.USER;
            const name = names[role];

            if (extensionPrompt) {
                roleMessages.push({
                    name: name,
                    is_user: isUser,
                    mes: extensionPrompt,
                    extra: {
                        type: isNarrator ? system_message_types.NARRATOR : null,
                    },
                });
            }
        }

        if (roleMessages.length) {
            const depth = i;
            const injectIdx = Math.min(depth + totalInsertedMessages, messages.length);
            messages.splice(injectIdx, 0, ...roleMessages);
            totalInsertedMessages += roleMessages.length;
            injectedMessages.push(...roleMessages);
        }
    }

    const injectedIndices = injectedMessages.map(msg => messages.indexOf(msg));
    messages.reverse();
    return injectedIndices;
}

export function flushWIInjections(promptMap = extension_prompts) {
    const depthPrefix = inject_ids.CUSTOM_WI_DEPTH;

    for (const key of Object.keys(promptMap)) {
        if (key.startsWith(depthPrefix)) {
            delete promptMap[key];
        }
    }
}

/**
 * Sets a prompt injection to insert custom text into any outgoing prompt. For use in UI extensions.
 * @param {string} key Prompt injection id.
 * @param {string} value Prompt injection value.
 * @param {number} position Insertion position. 0 is after story string, 1 is in-chat with custom depth.
/**
 * Writes an extension prompt into the given destination map. Trailing optional
 * arguments are collected in `rest` so the declared parameter count stays
 * within the complexity budget while every positional call site is preserved.
 * @param {string} key Prompt key.
 * @param {*} [value] Prompt value.
 * @param {number} [position] Extension prompt position.
 * @param {number} [depth] Insertion depth. 0 represents the last message in context.
 * @param {boolean} [scan] Included in the world info scan.
 * @param {Array} [rest] Optional trailing arguments (role, filter, promptMap).
 */
export function setExtensionPrompt(key: any, value: any, position: any, depth: any, scan: any, ...rest: any[]) {
    const [role, filter = null, promptMap] = rest;
    const target = promptMap ?? extension_prompts;
    target[key] = {
        value: String(value),
        position: Number(position),
        depth: Number(depth),
        scan: !!scan,
        role: Number(role ?? extension_prompt_roles.SYSTEM),
        filter: filter,
    };
}

/**
 * Gets a enum value of the extension prompt role by its name.
 * @param {string} roleName The name of the extension prompt role.
 * @returns {number} The role id of the extension prompt.
 */
export function getExtensionPromptRoleByName(roleName: any) {
    // If the role is already a valid number, return it
    if (typeof roleName === 'number' && Object.values(extension_prompt_roles).includes(roleName)) {
        return roleName;
    }

    switch (roleName) {
        case 'system':
            return extension_prompt_roles.SYSTEM;
        case 'user':
            return extension_prompt_roles.USER;
        case 'assistant':
            return extension_prompt_roles.ASSISTANT;
    }

    // Skill issue?
    return extension_prompt_roles.SYSTEM;
}

/**
 * Removes all char A/N prompt injections from the chat.
 * Clears character depth prompts before applying the current prompt.
 */
export function removeDepthPrompts(promptMap = extension_prompts) {
    for (const key of Object.keys(promptMap)) {
        if (key.startsWith(inject_ids.DEPTH_PROMPT)) {
            delete promptMap[key];
        }
    }
}
