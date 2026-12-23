// Saved-document normalization owned by the settings-helpers payload builder.
// Retired UI surfaces must never be resurrected by a form save.
export function normalizeRetiredSettings(nextSettings: Record<string, any>): void {
// Retired provider contract: the settings form owns exactly one URL, one key,
// one model, and one fallback model. Strip legacy routing keys so a save cannot
// resurrect them, and fold the retired reverse-proxy URL into custom_url.
    const oaiSettings = nextSettings.oai_settings as Record<string, any> | undefined;
    if (oaiSettings && typeof oaiSettings === 'object') {
        if (oaiSettings.reverse_proxy && !oaiSettings.custom_url) {
            oaiSettings.custom_url = oaiSettings.reverse_proxy;
        }
        // Single-provider contract: every saved document normalizes the source.
        oaiSettings.chat_completion_source = 'openai';
        for (const key of [
            'reverse_proxy',
            'proxy_password',
            'custom_include_body',
            'custom_exclude_body',
            'custom_include_headers',
            'fallback_provider_enabled',
            'fallback_provider_base_url',
            'bind_preset_to_connection',
            'new_example_chat_prompt',
        ]) {
            delete oaiSettings[key];
        }
    }

    // Retired power_user contract: the settings surface no longer owns these
    // keys. Strip them on save so legacy values cannot linger forever; code
    // paths that still honor a fixed behavior use constants, not this store.
    const powerUser = nextSettings.power_user as Record<string, any> | undefined;
    if (powerUser && typeof powerUser === 'object') {
        for (const key of [
            'toastr_position', 'avatar_style', 'timer_enabled', 'timestamp_model_icon',
            'mesIDDisplay_enabled', 'hideChatAvatars_enabled', 'expand_message_actions',
            'enableZenSliders', 'enableLabMode', 'show_swipe_num_all_messages',
            'hotswap_enabled', 'zoomed_avatar_magnification', 'bogus_folders',
            'click_to_edit', 'blur_strength', 'shadow_width', 'main_text_color',
            'italics_text_color', 'underline_text_color', 'quote_text_color',
            'blur_tint_color', 'chat_tint_color', 'user_mes_blur_tint_color',
            'bot_mes_blur_tint_color', 'shadow_color', 'border_color',
            'play_message_sound', 'play_sound_unfocused', 'relaxed_api_urls',
            'world_import_dialog', 'enable_auto_select_input', 'enable_md_hotkeys',
            'restore_user_input', 'continue_on_send', 'quick_continue',
            'quick_impersonate', 'gestures', 'auto_load_chat',
            'auto_scroll_chat_to_bottom', 'auto_save_msg_edits', 'confirm_message_delete',
            'allow_name1_display', 'allow_name2_display', 'encode_tags',
            'console_log_prompts', 'pin_styles', 'fuzzy_search',
            'prefer_character_prompt', 'prefer_character_jailbreak',
            'never_resize_avatars', 'show_card_avatar_urls', 'spoiler_free_mode',
            'image_overswipe', 'aux_field', 'tag_import_setting',
            'auto_swipe', 'auto_swipe_minimum_length', 'auto_swipe_blacklist',
            'auto_swipe_blacklist_threshold', 'custom_stopping_strings_macro',
            'experimental_macro_engine', 'auto_continue',
            'streaming_fps', 'smooth_streaming_no_think', 'smooth_streaming_speed',
            'stream_fade_in', 'collapse_newlines', 'trim_sentences', 'single_line',
            'markdown_escape_strings', 'show_user_prompt_bias',
            'chat_width', 'font_scale', 'fast_ui_mode',
            'reduced_motion', 'noShadows', 'chat_display', 'timestamps_enabled',
            'compact_input_area', 'media_display', 'send_on_enter',
            'auto_fix_generated_markdown', 'forbid_external_media',
            'message_token_count_enabled',
            // Retired controls/data fields; runtime uses fixed constants or
            // frozen shipped defaults.
            'custom_stopping_strings', 'tokenizer', 'token_padding',
            'smooth_streaming', 'always_force_name2', 'trim_spaces',
            'user_prompt_bias', 'stscript', 'instruct', 'context',
            'chat_truncation', 'custom_css', 'pin_examples', 'strip_examples',
            'movingUI', 'movingUIState', 'movingUIPreset', 'max_context_unlocked',
            'ui_mode',
        ]) {
            delete powerUser[key];
        }
        // Global system prompt and configurable reasoning template are retired;
        // runtime uses fixed markers and card/Prompt Manager prompts.
        delete powerUser.sysprompt;
        delete powerUser.reasoning;
        // The streaming preview and blob debug mode are retired.
        if (powerUser.frontend_frames && typeof powerUser.frontend_frames === 'object') {
            delete powerUser.frontend_frames.allow_streaming;
            delete powerUser.frontend_frames.use_blob_url;
        }
    }

    // The swipes toggle and swipe generation are retired; strip on save.
    delete nextSettings.swipes;
}
