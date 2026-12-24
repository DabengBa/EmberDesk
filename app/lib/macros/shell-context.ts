// Runtime context bindings registered by workspace startup for macro evaluation
// (viewport state, settings, prompt budget, and live workspace context).
export let isMobile = () => false;
export let DEFAULT_CONTEXT = {};
export let INERT_INSTRUCT = {};
export let getMacroShellContext = () => ({});
export let feature_settings = {};
export let getMaxContextTokens = () => 0;
export let getMaxPromptTokens = () => 0;
export let getMaxResponseTokens = () => 0;

export function registerMacrosShellContext(ctx: any) {
    if (!ctx || typeof ctx !== 'object') return;
    if ('isMobile' in ctx) isMobile = ctx.isMobile;
    if ('DEFAULT_CONTEXT' in ctx) DEFAULT_CONTEXT = ctx.DEFAULT_CONTEXT;
    if ('INERT_INSTRUCT' in ctx) INERT_INSTRUCT = ctx.INERT_INSTRUCT;
    if ('getContext' in ctx) getMacroShellContext = ctx.getContext;
    if ('feature_settings' in ctx) feature_settings = ctx.feature_settings;
    if ('getMaxContextTokens' in ctx) getMaxContextTokens = ctx.getMaxContextTokens;
    if ('getMaxPromptTokens' in ctx) getMaxPromptTokens = ctx.getMaxPromptTokens;
    if ('getMaxResponseTokens' in ctx) getMaxResponseTokens = ctx.getMaxResponseTokens;
}
