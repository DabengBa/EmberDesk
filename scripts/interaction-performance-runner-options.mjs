export function resolveScenarios(selection) {
    if (selection === 'suite') {
        return [
            'characters_all_first_build',
            'characters_all_warm_repeat',
            'characters_get_warm_repeat',
            'characters_all_after_chat_dirty',
            'character_delete_refresh_ui',
            'character_library_first_interactive',
            'character_library_filter_response',
            'character_library_pagination_scroll',
            'main_chat_warm_open_first_readable',
            'main_chat_send_local_echo',
            'main_chat_stream_first_token',
            'main_chat_stream_stop_to_usable',
            'main_chat_long_load_more',
        ];
    }

    if (selection === 'main_chat') {
        return [
            'main_chat_warm_open_first_readable',
            'main_chat_send_local_echo',
            'main_chat_stream_first_token',
            'main_chat_stream_stop_to_usable',
            'main_chat_long_load_more',
        ];
    }

    return [selection];
}

export function parseCliOptions(args) {
    const options = {};

    for (let index = 0; index < args.length; index++) {
        const arg = args[index];

        if (arg === '--profile') {
            options.profile = args[index + 1] ?? '';
            index++;
            continue;
        }

        if (arg === '--scenario') {
            options.scenario = args[index + 1] ?? '';
            index++;
            continue;
        }

        if (arg === '--repeats') {
            options.repeats = Number(args[index + 1] ?? 0);
            index++;
            continue;
        }

        if (arg === '--pairs') {
            options.pairs = Number(args[index + 1] ?? 0);
            index++;
            continue;
        }

        if (arg === '--variant') {
            options.variant = args[index + 1] ?? '';
            index++;
            continue;
        }

        if (arg === '--list-scenarios') {
            options.listScenarios = true;
        }
    }

    return options;
}
