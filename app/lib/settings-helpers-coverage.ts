// Settings paths still owned by legacy/native surfaces, not the React form.
export const LEGACY_OWNED_SETTINGS_PATHS: readonly string[] = [
    // Text-gen root + specialized surfaces (not general settings drawers)
    'preset_settings',
    'main_api',
    'max_context',
    'amount_gen',
    'world_info_settings',
    'feature_settings',
    // Generation defaults: edited by the AI Response Configuration / preset
    // drawer, not the React Settings surface.
    'oai_settings.preset_settings_openai',
    'oai_settings.openai_max_context',
    'oai_settings.openai_max_tokens',
    'oai_settings.stream_openai',
    'oai_settings.temp_openai',
    'oai_settings.freq_pen_openai',
    'oai_settings.pres_pen_openai',
    'oai_settings.top_p_openai',
    'oai_settings.show_thoughts',
    'oai_settings.reasoning_effort',
    'oai_settings.squash_system_messages',
    'oai_settings.verbosity',
    'oai_settings.media_inlining',
    'oai_settings.inline_image_quality',
    'oai_settings.tool_reasoning_mode',
    'oai_settings.send_if_empty',
    'oai_settings.new_chat_prompt',
    'oai_settings.wi_format',
    'oai_settings.description_format',
    'oai_settings.names_behavior',
    // Complex managers / runtime-only surfaces
    'oai_settings.prompts',
    'oai_settings.prompt_order',
    'oai_settings.extensions',
    'power_user.servers',
    'tags',
    'tag_map',
];
