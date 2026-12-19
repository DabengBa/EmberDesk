// Shell context for legacy-owned dependencies (feature-settings, preset-manager,
// popup, tool-bindings, message-service) until Phases 3C/3D/4 migrate them.
export let feature_settings = {};
export let writeExtensionField = () => {
    throw new Error('Regex shell context not registered: writeExtensionField');
};
export let getPresetManager = () => undefined;
export let saveSettingsStrict = async () => {
    throw new Error('Regex shell context not registered: saveSettingsStrict');
};
export let getToolBindingsBridge = () => undefined;
export let callGenericPopup = async () => {
    throw new Error('Regex shell context not registered: callGenericPopup');
};
export let Popup = null;
export let POPUP_TYPE = {};
export let POPUP_RESULT = {};
export let messageFormatting = (value) => value;
export let substituteParams = (value) => value;
export let substituteParamsExtended = (value) => value;

export function registerRegexShellContext(ctx) {
    if (!ctx || typeof ctx !== 'object') return;
    if ('feature_settings' in ctx) feature_settings = ctx.feature_settings;
    if ('writeExtensionField' in ctx) writeExtensionField = ctx.writeExtensionField;
    if ('getPresetManager' in ctx) getPresetManager = ctx.getPresetManager;
    if ('saveSettingsStrict' in ctx) saveSettingsStrict = ctx.saveSettingsStrict;
    if ('getToolBindingsBridge' in ctx) getToolBindingsBridge = ctx.getToolBindingsBridge;
    if ('callGenericPopup' in ctx) callGenericPopup = ctx.callGenericPopup;
    if ('Popup' in ctx) Popup = ctx.Popup;
    if ('POPUP_TYPE' in ctx) POPUP_TYPE = ctx.POPUP_TYPE;
    if ('POPUP_RESULT' in ctx) POPUP_RESULT = ctx.POPUP_RESULT;
    if ('messageFormatting' in ctx) messageFormatting = ctx.messageFormatting;
    if ('substituteParams' in ctx) substituteParams = ctx.substituteParams;
    if ('substituteParamsExtended' in ctx) substituteParamsExtended = ctx.substituteParamsExtended;
}
