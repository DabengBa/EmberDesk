// Shell context bridge split from runtime.js.
import { event_types, eventSource } from '../events.ts';
import { createGenerationShellAccessors } from './runtime-shell-accessors.ts';

function createGenerationShellState(ports: any) {
    const liveState = () => ports.getLiveState();
    return {
        get generatingAttemptModel() { return ports.getLiveState().generatingAttemptModel; },
        set generatingAttemptModel(value) { ports.getLiveState().setGeneratingAttemptModel(value); },
        get INTERACTABLE_CONTROL_CLASS() { return ports.INTERACTABLE_CONTROL_CLASS; },
        get chat() { return ports.getLiveState().chat; },
        get chat_metadata() { return ports.getLiveState().chat_metadata; },
        get characters() { return ports.getLiveState().characters; },
        get chatElement() { return liveState().chatRoot; },
        get this_chid() { return ports.getLiveState().this_chid; },
        get main_api() { return ports.getLiveState().main_api; },
        get name1() { return ports.getLiveState().name1; },
        get name2() { return ports.getLiveState().name2; },
        get online_status() { return ports.settingsOwner.getOnlineStatus(); },
        get settings() { return ports.settingsOwner.getSettings(); },
        get extension_prompt_roles() { return ports.getLiveState().extension_prompt_roles; },
        get extension_prompt_types() { return ports.getLiveState().extension_prompt_types; },
        get extension_prompts() { return ports.getLiveState().extension_prompts; },
        get depth_prompt_depth_default() { return ports.depth_prompt_depth_default; },
        get depth_prompt_role_default() { return ports.depth_prompt_role_default; },
        get power_user() { return ports.power_user; },
        get oai_settings() { return ports.oai_settings; },
        get openai_messages_count() { return ports.openai_messages_count; },
        get feature_settings() { return ports.feature_settings; },
        get itemizedPrompts() { return ports.itemizedPrompts; },
        get secret_state() { return ports.secret_state; },
        get regex_placement() { return ports.regex_placement; },
        get system_message_types() { return ports.system_message_types; },
        get SECRET_KEYS() { return ports.SECRET_KEYS; },
        get ToolManager() { return ports.ToolManager; },
        get PromptReasoning() { return ports.PromptReasoning; },
        get ReasoningHandler() { return ports.ReasoningHandler; },
        get Stopwatch() { return ports.Stopwatch; },
        get abortController() { return ports.getLiveState().abortController; },
        set abortController(value) { ports.setAbortController(value); },
        get scrollLock() { return ports.getLiveState().scrollLock; },
        set scrollLock(value) { ports.getLiveState().setScrollLock(value); },
        get streamingProcessor() { return ports.getLiveState().streamingProcessor; },
        set streamingProcessor(value) { ports.getLiveState().setStreamingProcessor(value); },
        get is_send_press() { return ports.getLiveState().is_send_press; },
        set is_send_press(value) { ports.getLiveState().setSending(value); },
        get generation_started() { return ports.getLiveState().generation_started; },
        set generation_started(value) { ports.getLiveState().setGenerationStarted(value); },
        get animation_duration() { return ports.animation_duration; },
        get Popup() { return ports.Popup; },
        get this_edit_mes_id() { return ports.getLiveState().this_edit_mes_id; },
    };
}

export function createGenerationShellContextFromPorts(ports: any) {
    const chatPublicationAccessors = ports.chatPublicationAccessors;
    const buildChatCompletionRequest = (...args: any[]) => ports.buildChatCompletionRequest(...args);
    const context = {
        emitGenerationEvent: (type: any, ...args: any[]) => eventSource.emit((event_types as Record<string, any>)[type], ...args),
        state: createGenerationShellState(ports),
        buildChatCompletionRequest: (...args: any[]) => buildChatCompletionRequest(...args),
        ensureGenerationRuntime: () => ports.generationRuntimeControls.ensureRuntime(),
        buildUserMessage: (...args: any[]) => chatPublicationAccessors.buildUserMessage(...args),
        get t() { return ports.t; },
    };
    Object.defineProperties(context, createGenerationShellAccessors(ports));
    return context;
}
