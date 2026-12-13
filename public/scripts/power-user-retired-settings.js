// Retired power-user settings are dropped on load so legacy saves do not
// round-trip dead configuration back into the stored document.
// Retired power-user settings are dropped on load so legacy saves do not
// round-trip dead configuration back into the stored document.
export function stripRetiredPowerUserKeys(settings) {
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
        'chat_width', 'font_scale', 'fast_ui_mode', 'reduced_motion',
        'noShadows', 'chat_display', 'timestamps_enabled',
        'compact_input_area', 'media_display', 'send_on_enter',
        'auto_fix_generated_markdown', 'forbid_external_media',
        'message_token_count_enabled',
    ]) {
        delete settings[key];
    }
}
