const authoringMirrorFields = {
    character_name_pole: 'name', description_textarea: 'description', creator_notes_textarea: 'creator_notes',
    character_version_textarea: 'character_version', system_prompt_textarea: 'system_prompt',
    post_history_instructions_textarea: 'post_history_instructions', creator_textarea: 'creator',
    tags_textarea: 'tags', scenario_pole: 'scenario', firstmessage_textarea: 'first_message',
    depth_prompt_prompt: 'depth_prompt_prompt', depth_prompt_depth: 'depth_prompt_depth', depth_prompt_role: 'depth_prompt_role',
};

export function createCharacterAuthoringMirror({ document, getMode, getDraft, getAvatar, save, renderCreatorNotesFragment }) {
    let writeDepth = 0;

    return {
        setInputValue(selector, value) {
            const element = document.querySelector(selector);
            if (!element) return;
            element.value = value ?? '';
            // Create-mode listeners still need input events during a draft mirror write.
            writeDepth += 1;
            try {
                element.dispatchEvent(new Event('input', { bubbles: true }));
            } finally {
                writeDepth -= 1;
            }
        },
        handleInput(id, value) {
            if (!Object.hasOwn(authoringMirrorFields, id)) return;
            const creating = getMode() === 'create';
            if (creating) {
                getDraft()[authoringMirrorFields[id]] = id === 'depth_prompt_depth' ? Number(value) : value;
            } else if (id !== 'character_name_pole' && !writeDepth) {
                save();
            }
            if (id === 'creator_notes_textarea') {
                const spoiler = document.getElementById('creator_notes_spoiler');
                if (spoiler) spoiler.replaceChildren(renderCreatorNotesFragment(value, creating ? '' : getAvatar()));
            }
        },
    };
}
