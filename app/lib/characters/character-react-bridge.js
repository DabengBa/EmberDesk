// Owns character authoring React bridge state and hidden-form mirroring.
// Every browser/server dependency is injected; this owner never imports the
// composition root and never writes canonical state itself.

export function createCharacterReactBridgeState(ports, overrides = {}) {
    const {
        document, authoring, mode, source, createSave, isExternalMediaAllowed,
        getThumbnailUrl, dropdownActions, worldNames, auxWorldNames,
    } = ports;
    const currentMode = mode();
    const sourceCharacter = currentMode === 'edit' ? source() : null;
    const sourceDraft = currentMode === 'edit'
        ? authoring.createDraft(sourceCharacter ?? {}, { mode: currentMode })
        : authoring.createDraftFromCreateState(createSave(), { mode: currentMode });
    const draft = overrides?.draft && typeof overrides.draft === 'object'
        ? authoring.createDraft(overrides.draft, { mode: currentMode })
        : sourceDraft;
    const title = String(draft.name ?? '').trim()
        || String(document.getElementById('character_popup-button-h3')?.textContent || '').trim();

    return {
        mode: currentMode,
        title: title || (currentMode === 'edit' ? 'Character Authoring' : 'New Character'),
        subtitle: 'Character draft',
        dirty: authoring.dirtyFields(sourceDraft, draft).length > 0,
        draft,
        externalMediaAllowed: currentMode === 'edit' && isExternalMediaAllowed(sourceCharacter?.avatar, sourceCharacter?.canonical_id),
        avatarUrl: currentMode === 'create'
            ? createSave().avatar?.preview ?? ''
            : draft.avatar ? getThumbnailUrl('avatar', draft.avatar) : '',
        tokenSummary: {
            total: String(document.getElementById('result_info_total_tokens')?.textContent || '').trim(),
            permanent: String(document.getElementById('result_info_permanent_tokens')?.textContent || '').trim(),
        },
        unsupportedFields: Array.isArray(draft.unsupportedFields) ? [...draft.unsupportedFields] : [],
        managementActions: dropdownActions(),
        worldNames: Array.isArray(worldNames()) ? [...worldNames()] : [],
        auxWorldNames: auxWorldNames(currentMode),
    };
}

const MIRROR_FIELDS = {
    character_name_pole: 'name', description_textarea: 'description', creator_notes_textarea: 'creator_notes',
    character_version_textarea: 'character_version', system_prompt_textarea: 'system_prompt',
    post_history_instructions_textarea: 'post_history_instructions', creator_textarea: 'creator',
    tags_textarea: 'tags', scenario_pole: 'scenario', firstmessage_textarea: 'first_message',
    depth_prompt_prompt: 'depth_prompt_prompt', depth_prompt_depth: 'depth_prompt_depth', depth_prompt_role: 'depth_prompt_role',
};

export function createCharacterAuthoringMirror(ports) {
    const {
        document, Event, menuType, createSave, saveDebounced, renderCreatorNotesFragment, getSourceAvatar = () => '',
        updateFavButtonState = () => {}, onFavorite = () => {},
    } = ports;
    let writeDepth = 0;
    let mode = menuType();

    function setInputValue(selector, value) {
        const element = document.querySelector(selector);
        if (!element) return;
        element.value = value ?? '';
        writeDepth += 1;
        try {
            const event = new Event('input', { bubbles: true });
            Object.defineProperty(event, 'currentTarget', { value: element, configurable: true });
            element.dispatchEvent(event);
        } finally {
            writeDepth -= 1;
        }
    }

    function handleInput(id, value) {
        if (!Object.hasOwn(MIRROR_FIELDS, id)) return;
        if (mode === 'create') {
            createSave()[MIRROR_FIELDS[id]] = id === 'depth_prompt_depth' ? Number(value) : value;
        } else if (id !== 'character_name_pole' && !writeDepth) {
            saveDebounced();
        }
        if (id === 'creator_notes_textarea') {
            const spoiler = document.getElementById('creator_notes_spoiler');
            if (spoiler) spoiler.replaceChildren(renderCreatorNotesFragment(value, getSourceAvatar()));
        }
    }

    function toggleFavorite() {
        const favorite = !ports.favoriteChecked();
        updateFavButtonState(favorite);
        if (mode !== 'create') onFavorite(favorite);
    }

    return {
        MIRROR_FIELDS,
        setInputValue,
        handleInput,
        toggleFavorite,
        setMenuType: nextMode => { mode = nextMode; },
        getMenuType: () => mode,
        applySaveModel(saveModel = {}) {
            const fields = saveModel.fields || {};
            const extensions = saveModel.extensions || {};
            for (const [id, value] of Object.entries({
                '#character_name_pole': fields.name,
                '#avatar_url_pole': fields.avatar,
                '#description_textarea': fields.description,
                '#scenario_pole': fields.scenario,
                '#firstmessage_textarea': fields.first_mes,
                '#creator_notes_textarea': fields.creator_notes,
                '#system_prompt_textarea': fields.system_prompt,
                '#post_history_instructions_textarea': fields.post_history_instructions,
                '#creator_textarea': fields.creator,
                '#character_version_textarea': fields.character_version,
                '#tags_textarea': Array.isArray(fields.tags) ? fields.tags.join(', ') : '',
                '#character_world': extensions.world,
                '#depth_prompt_prompt': extensions.depth_prompt?.prompt,
                '#depth_prompt_depth': extensions.depth_prompt?.depth,
                '#depth_prompt_role': extensions.depth_prompt?.role,
            })) setInputValue(id, value);
            updateFavButtonState(Boolean(fields.fav));
            const draft = createSave();
            draft.world = String(extensions.world || '');
            draft.alternate_greetings = Array.isArray(fields.alternate_greetings) ? [...fields.alternate_greetings] : [];
            draft.extensions = {
                ...(draft.extensions && typeof draft.extensions === 'object' ? draft.extensions : {}),
                world: String(extensions.world || ''),
                depth_prompt: extensions.depth_prompt || {},
            };
        },
    };
}
