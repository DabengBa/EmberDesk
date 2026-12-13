import { z } from 'zod';
import { defaultSettingsFormValues } from '@/lib/settings-helpers.js';

// Zod `z.coerce.*` fields widen the StandardSchema `input` to `unknown`, which TS 7
// strictly rejects against the form's number-typed default values. The runtime coercion
// is correct, so at the call site we bridge the schema into the validator slot. The
// package only exposes the async `FormValidateOrFn` (not the sync `FormValidateFn` the
// `validators` slot expects), hence the structural bridge.
export type SettingsFormValidator = (props: { value: typeof defaultSettingsFormValues }) => any;
export const toSettingsFormValidator = (schema: unknown): SettingsFormValidator => schema as SettingsFormValidator;

export type SettingsFormValues = typeof defaultSettingsFormValues;

export const settingsSchema = z.object({
    providers: z.object({
        openaiModel: z.string(),
        customUrl: z.string(),
        fallbackProviderModel: z.string(),
    }),
    memory: z.object({
        enabled: z.boolean(),
        keepTurns: z.number().int().min(1),
        role: z.enum(['system', 'user', 'assistant']),
        prompt: z.string(),
        wrap: z.string(),
        maxTokens: z.number().int().min(1),
    }),
    rendering: z.object({
        frontendFramesEnabled: z.boolean(),
        frontendFramesAutoTurns: z.number().int().min(1),
        frontendFramesDepth: z.number().int().min(0),
        frontendFramesDepthIgnoreHidden: z.boolean(),
        frontendFramesCollapseCodeBlock: z.enum(['all', 'none']),
        frontendFramesSkipHighlight: z.boolean(),
    }),
});
