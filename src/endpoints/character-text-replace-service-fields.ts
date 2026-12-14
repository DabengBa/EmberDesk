import type { BookFieldDefinition, FieldDefinition } from './character-text-replace-service-types.ts';

export const CARD_FIELD_IDS = Object.freeze([
    'description',
    'scenario',
    'firstMes',
    'exampleMessages',
    'alternateGreetings',
    'systemPrompt',
    'postHistoryInstructions',
    'depthPrompt',
    'creatorNotes',
    'creator',
    'characterVersion',
    'tags',
]);

export const WORLD_FIELD_IDS = Object.freeze(['content', 'comment', 'keys']);
export const CHAT_FIELD_IDS = Object.freeze(['mes', 'reasoning']);
export const CHAT_SCOPES = Object.freeze(['off', 'current']);

// `label` carries the locale-independent field id; the client resolves the
// user-facing copy from it, so this server never ships localized text.
export const CARD_FIELD_DEFS: Readonly<Record<string, FieldDefinition>> = Object.freeze({
    description: { label: 'description', paths: [['data', 'description'], ['description']] },
    scenario: { label: 'scenario', paths: [['data', 'scenario'], ['scenario']] },
    firstMes: { label: 'firstMes', paths: [['data', 'first_mes'], ['first_mes']] },
    exampleMessages: { label: 'exampleMessages', paths: [['data', 'mes_example'], ['mes_example']] },
    alternateGreetings: { label: 'alternateGreetings', paths: [['data', 'alternate_greetings']], array: true },
    systemPrompt: { label: 'systemPrompt', paths: [['data', 'system_prompt']] },
    postHistoryInstructions: { label: 'postHistoryInstructions', paths: [['data', 'post_history_instructions']] },
    depthPrompt: { label: 'depthPrompt', paths: [['data', 'extensions', 'depth_prompt', 'prompt']] },
    creatorNotes: { label: 'creatorNotes', paths: [['data', 'creator_notes'], ['creatorcomment']] },
    creator: { label: 'creator', paths: [['data', 'creator']] },
    characterVersion: { label: 'characterVersion', paths: [['data', 'character_version']] },
    tags: { label: 'tags', paths: [['data', 'tags'], ['tags']], array: true, dedupe: true },
});

export const WORLD_BOOK_FIELD_MAP: Readonly<Record<string, BookFieldDefinition>> = Object.freeze({
    content: { label: 'content', fields: ['content'], array: false },
    comment: { label: 'comment', fields: ['comment'], array: false },
    keys: { label: 'keys', fields: ['key', 'keysecondary'], array: true },
});

export const EMBEDDED_BOOK_FIELD_MAP: Readonly<Record<string, BookFieldDefinition>> = Object.freeze({
    content: { label: 'content', fields: ['content'], array: false },
    comment: { label: 'comment', fields: ['comment'], array: false },
    keys: { label: 'keys', fields: ['keys', 'secondary_keys'], array: true },
});

export const CHAT_FIELD_DEFS: Readonly<Record<string, { label: string }>> = Object.freeze({
    mes: { label: 'mes' },
    reasoning: { label: 'reasoning' },
});
