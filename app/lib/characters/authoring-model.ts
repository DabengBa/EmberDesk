import { toSafeString } from '../utils/string.ts';
type AnyRecord = Record<string, any>;

const CHARACTER_EXTENSION_FIELD_MAP = Object.freeze({
    world: 'characterWorld',
    depth_prompt: 'depthPrompt',
    fav: 'favorite',
    talkativeness: 'talkativeness',
});

const CHARACTER_FIELD_DEFAULTS = Object.freeze({
    name: '',
    avatar: '',
    description: '',
    scenario: '',
    firstMessage: '',
    exampleMessages: '',
    creatorNotes: '',
    systemPrompt: '',
    postHistoryInstructions: '',
    creator: '',
    characterVersion: '',
    characterWorld: '',
    favorite: false,
    talkativeness: null as number | null,
    tags: [] as string[],
    alternateGreetings: [] as unknown[],
    depthPrompt: {
        prompt: '',
        depth: null as number | null,
        role: null as string | number | null,
    },
});

function cloneArray<T>(value: unknown): T[] {
    return Array.isArray(value) ? [...value] : [];
}

function normalizeString(value: unknown): string {
    return typeof value === 'string' ? value : value == null ? '' : toSafeString(value);
}

function normalizeTagList(value: unknown): string[] {
    const values = Array.isArray(value)
        ? value
        : typeof value === 'string'
            ? value.split(',')
            : [];

    return values
        .map(item => normalizeString(item).trim())
        .filter(Boolean);
}

function serializeTagList(value: unknown): string {
    return normalizeTagList(value).join(', ');
}

function normalizeNullableNumber(value: unknown): number | null {
    if (value == null || value === '') {
        return null;
    }

    const numberValue = Number(value);
    return Number.isFinite(numberValue) ? numberValue : null;
}

function normalizeDepthPromptRole(value: unknown): string | number | null {
    if (value == null || value === '') {
        return null;
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
        return value;
    }
    const text = normalizeString(value).trim().toLowerCase();
    if (!text) {
        return null;
    }
    if (['system', 'user', 'assistant'].includes(text)) {
        return text;
    }
    const numberValue = Number(text);
    return Number.isFinite(numberValue) ? numberValue : text;
}

function normalizeDepthPrompt(value: unknown) {
    if (!value || typeof value !== 'object') {
        return { ...CHARACTER_FIELD_DEFAULTS.depthPrompt };
    }
    const record = value as AnyRecord;

    return {
        prompt: normalizeString(record.prompt),
        depth: normalizeNullableNumber(record.depth),
        role: normalizeDepthPromptRole(record.role),
    };
}

function isProjectedCharacterAuthoringDraft(value: unknown): boolean {
    return Boolean(value && typeof value === 'object' && (
        Object.hasOwn(value, 'firstMessage')
        || Object.hasOwn(value, 'creatorNotes')
        || Object.hasOwn(value, 'characterWorld')
        || Object.hasOwn(value, 'alternateGreetings')
    ));
}

function normalizeProjectedCharacterAuthoringDraft(draft: AnyRecord = {}, options: { mode?: string } = {}) {
    return {
        ...CHARACTER_FIELD_DEFAULTS,
        mode: options.mode ?? draft.mode ?? (draft.avatar ? 'edit' : 'create'),
        name: normalizeString(draft.name),
        avatar: normalizeString(draft.avatar),
        canonicalCardVersion: typeof draft.canonicalCardVersion === 'string' ? draft.canonicalCardVersion : undefined,
        description: normalizeString(draft.description),
        scenario: normalizeString(draft.scenario),
        firstMessage: normalizeString(draft.firstMessage),
        exampleMessages: normalizeString(draft.exampleMessages),
        creatorNotes: normalizeString(draft.creatorNotes),
        systemPrompt: normalizeString(draft.systemPrompt),
        postHistoryInstructions: normalizeString(draft.postHistoryInstructions),
        creator: normalizeString(draft.creator),
        characterVersion: normalizeString(draft.characterVersion),
        characterWorld: normalizeString(draft.characterWorld),
        favorite: Boolean(draft.favorite),
        talkativeness: normalizeNullableNumber(draft.talkativeness),
        tags: normalizeTagList(draft.tags),
        alternateGreetings: cloneArray<any>(draft.alternateGreetings),
        depthPrompt: normalizeDepthPrompt(draft.depthPrompt),
        unsupportedFields: cloneArray<string>(draft.unsupportedFields),
    };
}

function listUnsupportedCharacterExtensionFields(extensions: unknown): string[] {
    if (!extensions || typeof extensions !== 'object') {
        return [];
    }

    return Object.keys(extensions)
        .filter(key => !Object.hasOwn(CHARACTER_EXTENSION_FIELD_MAP, key))
        .sort()
        .map(key => `data.extensions.${key}`);
}

function getCharacterTags(character: AnyRecord): string[] {
    if (Array.isArray(character?.data?.tags)) {
        return cloneArray<string>(character.data.tags);
    }

    return cloneArray<string>(character?.tags);
}

export function createCharacterAuthoringDraft(character: AnyRecord | null | undefined = {}, options: { mode?: string } = {}): Record<string, any> {
    if (isProjectedCharacterAuthoringDraft(character)) {
        return normalizeProjectedCharacterAuthoringDraft(character ?? {}, options);
    }

    const data: AnyRecord = character?.data && typeof character.data === 'object' ? character.data : {};
    const extensions: AnyRecord = data.extensions && typeof data.extensions === 'object' ? data.extensions : {};
    const mode = options.mode ?? (character?.avatar ? 'edit' : 'create');

    return {
        mode,
        name: normalizeString(data.name || character?.name || CHARACTER_FIELD_DEFAULTS.name),
        avatar: normalizeString(character?.avatar || CHARACTER_FIELD_DEFAULTS.avatar),
        canonicalCardVersion: typeof character?.canonical_card_version === 'string' ? character.canonical_card_version : undefined,
        description: normalizeString(data.description || character?.description || CHARACTER_FIELD_DEFAULTS.description),
        scenario: normalizeString(data.scenario || character?.scenario || CHARACTER_FIELD_DEFAULTS.scenario),
        firstMessage: normalizeString(data.first_mes || character?.first_mes || CHARACTER_FIELD_DEFAULTS.firstMessage),
        exampleMessages: normalizeString(data.mes_example || character?.mes_example || CHARACTER_FIELD_DEFAULTS.exampleMessages),
        creatorNotes: normalizeString(data.creator_notes || character?.creatorcomment || CHARACTER_FIELD_DEFAULTS.creatorNotes),
        systemPrompt: normalizeString(data.system_prompt || CHARACTER_FIELD_DEFAULTS.systemPrompt),
        postHistoryInstructions: normalizeString(data.post_history_instructions || CHARACTER_FIELD_DEFAULTS.postHistoryInstructions),
        creator: normalizeString(data.creator || CHARACTER_FIELD_DEFAULTS.creator),
        characterVersion: normalizeString(data.character_version || CHARACTER_FIELD_DEFAULTS.characterVersion),
        characterWorld: normalizeString(extensions.world || CHARACTER_FIELD_DEFAULTS.characterWorld),
        favorite: Boolean(character?.fav === true || character?.fav === 'true' || extensions.fav === true),
        talkativeness: normalizeNullableNumber(extensions.talkativeness ?? character?.talkativeness),
        tags: getCharacterTags(character ?? {}),
        alternateGreetings: cloneArray<any>(data.alternate_greetings),
        depthPrompt: normalizeDepthPrompt(extensions.depth_prompt),
        unsupportedFields: listUnsupportedCharacterExtensionFields(extensions),
    };
}

export function createCharacterAuthoringDraftFromCreateState(createState: AnyRecord = {}, options: { mode?: string } = {}) {
    const createExtensions: AnyRecord = createState?.extensions && typeof createState.extensions === 'object'
        ? createState.extensions
        : {};
    const depthPrompt = createExtensions.depth_prompt && typeof createExtensions.depth_prompt === 'object'
        ? {
            ...createExtensions.depth_prompt,
            role: createExtensions.depth_prompt.role ?? createState?.depth_prompt_role,
        }
        : {
            prompt: createState?.depth_prompt_prompt,
            depth: createState?.depth_prompt_depth,
            role: createState?.depth_prompt_role,
        };

    return createCharacterAuthoringDraft({
        data: {
            name: createState?.name,
            description: createState?.description,
            scenario: createState?.scenario,
            first_mes: createState?.first_message,
            mes_example: createState?.mes_example,
            creator_notes: createState?.creator_notes,
            system_prompt: createState?.system_prompt,
            post_history_instructions: createState?.post_history_instructions,
            creator: createState?.creator,
            character_version: createState?.character_version,
            tags: normalizeTagList(createState?.tags),
            alternate_greetings: cloneArray<any>(createState?.alternate_greetings),
            extensions: {
                ...createExtensions,
                world: normalizeString(createState?.world || createExtensions.world),
                depth_prompt: depthPrompt,
            },
        },
        fav: createState?.fav,
        talkativeness: createState?.talkativeness,
    }, {
        ...options,
        mode: options.mode ?? 'create',
    });
}

export function validateCharacterAuthoringDraft(draft: AnyRecord | null | undefined) {
    const fieldErrors: Record<string, string> = {};
    if (!normalizeString(draft?.name).trim()) {
        fieldErrors.name = 'Name is required';
    }

    return {
        valid: Object.keys(fieldErrors).length === 0,
        fieldErrors,
    };
}

function stableStringify(value: unknown): string {
    if (Array.isArray(value)) {
        return `[${value.map(stableStringify).join(',')}]`;
    }
    if (value && typeof value === 'object') {
        const record = value as AnyRecord;
        return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(',')}}`;
    }
    return JSON.stringify(value);
}

export function getCharacterAuthoringDirtyFields(initialDraft: AnyRecord | null | undefined, nextDraft: AnyRecord | null | undefined): string[] {
    const keys = Object.keys(CHARACTER_FIELD_DEFAULTS);
    return keys.filter(key => stableStringify(initialDraft?.[key]) !== stableStringify(nextDraft?.[key]));
}

export function createCharacterAuthoringSaveModel(draft: AnyRecord | null | undefined) {
    return {
        expectedCardJson: draft?.canonicalCardVersion as string | undefined,
        fields: {
            name: normalizeString(draft?.name),
            avatar: normalizeString(draft?.avatar),
            description: normalizeString(draft?.description),
            scenario: normalizeString(draft?.scenario),
            first_mes: normalizeString(draft?.firstMessage),
            mes_example: normalizeString(draft?.exampleMessages),
            creator_notes: normalizeString(draft?.creatorNotes),
            system_prompt: normalizeString(draft?.systemPrompt),
            post_history_instructions: normalizeString(draft?.postHistoryInstructions),
            creator: normalizeString(draft?.creator),
            character_version: normalizeString(draft?.characterVersion),
            fav: Boolean(draft?.favorite),
            tags: cloneArray<string>(draft?.tags),
            alternate_greetings: cloneArray<any>(draft?.alternateGreetings).filter(greeting => normalizeString(greeting).trim().length > 0),
            talkativeness: draft?.talkativeness,
        },
        extensions: {
            world: normalizeString(draft?.characterWorld),
            depth_prompt: normalizeDepthPrompt(draft?.depthPrompt),
        },
        unsupportedFields: cloneArray<string>(draft?.unsupportedFields),
    };
}

export function applyCharacterAuthoringDraftToCreateState(draft: AnyRecord | null | undefined, createState: AnyRecord = {}) {
    const saveModel = createCharacterAuthoringSaveModel(draft);
    const currentExtensions: AnyRecord = createState?.extensions && typeof createState.extensions === 'object'
        ? createState.extensions
        : {};

    return {
        ...createState,
        name: saveModel.fields.name,
        description: saveModel.fields.description,
        creator_notes: saveModel.fields.creator_notes,
        post_history_instructions: saveModel.fields.post_history_instructions,
        character_version: saveModel.fields.character_version,
        system_prompt: saveModel.fields.system_prompt,
        tags: serializeTagList(saveModel.fields.tags),
        creator: saveModel.fields.creator,
        first_message: saveModel.fields.first_mes,
        scenario: saveModel.fields.scenario,
        mes_example: saveModel.fields.mes_example,
        world: saveModel.extensions.world,
        talkativeness: saveModel.fields.talkativeness,
        alternate_greetings: cloneArray<any>(saveModel.fields.alternate_greetings),
        depth_prompt_prompt: saveModel.extensions.depth_prompt.prompt,
        depth_prompt_depth: saveModel.extensions.depth_prompt.depth,
        depth_prompt_role: saveModel.extensions.depth_prompt.role,
        extensions: {
            ...currentExtensions,
            world: saveModel.extensions.world,
            depth_prompt: saveModel.extensions.depth_prompt,
        },
    };
}

function createCharacterSubmitResult(draft: AnyRecord) {
    const validation = validateCharacterAuthoringDraft(draft);
    if (!validation.valid) {
        return {
            ok: false as const,
            fieldErrors: validation.fieldErrors,
        };
    }

    return {
        ok: true as const,
        action: 'saveCharacterAuthoring' as const,
        payload: createCharacterAuthoringSaveModel(draft),
    };
}

export interface CharacterAuthoringSession {
    initialDraft: ReturnType<typeof createCharacterAuthoringDraft>;
    draft: ReturnType<typeof createCharacterAuthoringDraft>;
    dirty: boolean;
    dirtyFields: string[];
    validation: ReturnType<typeof validateCharacterAuthoringDraft>;
    update: (patch?: AnyRecord) => CharacterAuthoringSession;
    cancel: () => CharacterAuthoringSession;
    rebase: (savedDraft: AnyRecord) => CharacterAuthoringSession;
    submit: () => ReturnType<typeof createCharacterSubmitResult>;
}

export function createCharacterAuthoringSession(character: AnyRecord = {}, options: { mode?: string } = {}): CharacterAuthoringSession {
    const initialDraft = createCharacterAuthoringDraft(character, options);

    function createSession(nextDraft: ReturnType<typeof createCharacterAuthoringDraft>): CharacterAuthoringSession {
        const dirtyFields = getCharacterAuthoringDirtyFields(initialDraft, nextDraft);
        return {
            initialDraft,
            draft: nextDraft,
            dirty: dirtyFields.length > 0,
            dirtyFields,
            validation: validateCharacterAuthoringDraft(nextDraft),
            update(patch: AnyRecord = {}) {
                return createSession({
                    ...nextDraft,
                    ...patch,
                });
            },
            cancel() {
                return createSession(initialDraft);
            },
            rebase(savedDraft: AnyRecord | null | undefined) {
                // Advance the clean baseline to the just-saved draft while keeping
                // edits made in this session after the save request was issued.
                return createCharacterAuthoringSession(savedDraft ?? undefined, options).update({ ...nextDraft, canonicalCardVersion: savedDraft?.canonicalCardVersion });
            },
            submit() {
                return createCharacterSubmitResult(nextDraft);
            },
        };
    }

    return createSession(initialDraft);
}

/**
 * Build multipart form body for /api/characters/create|edit from a save model.
 * Pure helper: no DOM, no event waits.
 */
export function buildCharacterAuthoringFormData(
    saveModel: AnyRecord,
    meta: {
        mode?: string;
        chat?: string;
        createDate?: string;
        jsonData?: string;
        avatarFile?: File | null;
        existingAvatar?: string;
    } = {},
): FormData {
    const fields: AnyRecord = saveModel?.fields && typeof saveModel.fields === 'object' ? saveModel.fields : {};
    const extensions: AnyRecord = saveModel?.extensions && typeof saveModel.extensions === 'object' ? saveModel.extensions : {};
    const depthPrompt: AnyRecord = extensions.depth_prompt && typeof extensions.depth_prompt === 'object'
        ? extensions.depth_prompt
        : { prompt: '', depth: null, role: null };
    const formData = new FormData();

    if (meta.mode === 'edit' && typeof saveModel?.expectedCardJson === 'string') {
        formData.set('expected_card_json', saveModel.expectedCardJson);
    }

    formData.set('ch_name', normalizeString(fields.name));
    formData.set('description', normalizeString(fields.description));
    formData.set('scenario', normalizeString(fields.scenario));
    formData.set('first_mes', normalizeString(fields.first_mes));
    formData.set('mes_example', normalizeString(fields.mes_example));
    formData.set('creator_notes', normalizeString(fields.creator_notes));
    formData.set('system_prompt', normalizeString(fields.system_prompt));
    formData.set('post_history_instructions', normalizeString(fields.post_history_instructions));
    formData.set('creator', normalizeString(fields.creator));
    formData.set('character_version', normalizeString(fields.character_version));
    formData.set('tags', Array.isArray(fields.tags) ? fields.tags.join(', ') : normalizeString(fields.tags));
    formData.set('talkativeness', fields.talkativeness == null || fields.talkativeness === ''
        ? ''
        : String(fields.talkativeness));
    formData.set('fav', String(Boolean(fields.fav)));
    formData.set('world', normalizeString(extensions.world));
    formData.set('depth_prompt_prompt', normalizeString(depthPrompt.prompt));
    formData.set('depth_prompt_depth', depthPrompt.depth == null ? '' : String(depthPrompt.depth));
    formData.set('depth_prompt_role', depthPrompt.role == null ? 'system' : String(depthPrompt.role));

    const avatarUrl = normalizeString(meta.existingAvatar || fields.avatar);
    if (avatarUrl) {
        formData.set('avatar_url', avatarUrl);
    }
    if (meta.chat) {
        formData.set('chat', normalizeString(meta.chat));
    }
    if (meta.createDate) {
        formData.set('create_date', normalizeString(meta.createDate));
    }
    if (meta.jsonData) {
        formData.set('json_data', normalizeString(meta.jsonData));
    }

    const greetings = Array.isArray(fields.alternate_greetings) ? fields.alternate_greetings : [];
    for (const greeting of greetings) {
        formData.append('alternate_greetings', normalizeString(greeting));
    }

    // Preserve known ST extensions; never write unsupported extension keys.
    formData.append('extensions', JSON.stringify({
        world: normalizeString(extensions.world),
        depth_prompt: {
            prompt: normalizeString(depthPrompt.prompt),
            depth: depthPrompt.depth,
            role: depthPrompt.role,
        },
    }));

    if (meta.avatarFile instanceof File) {
        formData.set('avatar', meta.avatarFile);
    }

    return formData;
}

export { getCharacterAuthoringWriteUrl, shouldApplyCharacterAuthoringSaveResult } from './authoring-save-result.ts';
